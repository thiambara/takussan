<?php

namespace Tests\Feature\Agency;

use App\Domain\Notifications\NotificationCode;
use App\Jobs\Notifications\PrevenirLesTiersDeLaSuspension;
use App\Models\AppNotification;
use App\Models\Booking;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\MaintenanceStatus;
use App\Models\Enums\PaymentStatus;
use App\Models\Enums\VisitStatus;
use App\Models\MaintenanceRequest;
use App\Models\PropertyVisit;
use App\Models\User;
use App\Services\Admin\PlatformSettingService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Bus;
use Laravel\Sanctum\Sanctum;
use Tests\Support\FabriqueDemandesEtVisites;
use Tests\Support\LeaseDueFixture;
use Tests\Support\SessionsDImpersonation;
use Tests\Support\SuspensionDAgence;
use Tests\TestCase;

/**
 * TCK-3617 (P295.05 ; ADR-0048, amendement du 2026-12-25) — l'agence suspendue, l'API ne rend plus un droit que le verrou
 * refuse, garde ceux qu'il laisse, et dit au tiers ce qui lui reste possible, une seule fois.
 *
 * TCK-3943 (P317.06 ; ADR-0055, amendement du 2026-12-25) — la même règle sous une session d'impersonation, qui ne garde
 * que des lectures : ni le préavis du locataire, ni l'annulation du client, que la suspension laisse.
 */
class DroitsSousSuspensionTest extends TestCase
{
    use FabriqueDemandesEtVisites, LeaseDueFixture, RefreshDatabase, SessionsDImpersonation, SuspensionDAgence;

    public function test_le_bail_ne_garde_au_locataire_que_son_preavis_et_la_lecture(): void
    {
        ['agency' => $agence, 'lease' => $bail, 'tenant' => $locataire, 'agent' => $agent] = $this->bailEnCours();
        Sanctum::actingAs($locataire);
        $avant = $this->getJson("/api/leases/{$bail->id}")->assertOk()->assertJsonPath('data.agency_suspension', null)->json('data.abilities');
        Sanctum::actingAs($agent);
        $this->assertNotSame([], $this->vrais($this->getJson("/api/leases/{$bail->id}")->assertOk()->json('data.abilities')), 'témoin');

        $this->suspendreParLaConsole($agence);

        Sanctum::actingAs($locataire);
        $apres = $this->getJson("/api/leases/{$bail->id}")->assertOk()
            ->assertJsonPath('data.agency_suspension', ['phone' => null, 'email' => null])
            ->assertJsonPath('data.can_sign_as', [])
            ->json('data.abilities');
        $ouverts = ['request_early_termination', 'cancel_early_termination', 'give_notice', 'download_contract'];
        $this->assertTrue($apres['request_early_termination']);
        $this->assertTrue($apres['give_notice']);
        $this->assertEqualsCanonicalizing(array_values(array_intersect($this->vrais($avant), $ouverts)), $this->vrais($apres));

        // Son équipe lit, sans la phrase du tiers : son espace porte le bandeau.
        Sanctum::actingAs($agent);
        $equipe = $this->getJson("/api/leases/{$bail->id}")->assertOk()->assertJsonPath('data.agency_suspension', null)->json('data.abilities');
        $this->assertSame([], array_diff($this->vrais($equipe), ['download_contract']));
    }

    public function test_la_reservation_et_la_visite_ne_gardent_que_l_annulation_du_client(): void
    {
        ['agence' => $agence, 'client' => $client, 'agent' => $agent, 'reservation' => $reservation, 'visite' => $visite] = $this->dossierDuClient();
        Sanctum::actingAs($client);
        $this->assertTrue($this->getJson("/api/property-visits/{$visite->id}")->assertOk()->json('data.abilities.propose'), 'témoin');
        $this->suspendreParLaConsole($agence);

        Sanctum::actingAs($client);
        $this->assertSame(['cancel'], $this->vrais($this->getJson("/api/bookings/{$reservation->id}")->assertOk()
            ->assertJsonPath('data.agency_suspension.phone', null)->json('data.abilities')));
        $this->assertEqualsCanonicalizing(['cancel', 'feedback_customer'], $this->vrais(
            $this->getJson("/api/property-visits/{$visite->id}")->assertOk()->assertJsonStructure(['data' => ['agency_suspension' => ['phone', 'email']]])->json('data.abilities')));

        Sanctum::actingAs($agent);
        $this->assertSame([], $this->vrais($this->getJson("/api/bookings/{$reservation->id}")->assertOk()->json('data.abilities')));
        $this->assertSame([], array_diff($this->vrais($this->getJson("/api/property-visits/{$visite->id}")->assertOk()->json('data.abilities')), ['manage']));
    }

    public function test_l_intervention_ne_se_conteste_plus_et_une_panne_ne_se_signale_plus(): void
    {
        ['agency' => $agence, 'lease' => $bail, 'tenant' => $locataire] = $this->bailEnCours();
        $demande = MaintenanceRequest::factory()->create([
            'property_id' => $bail->property_id, 'requester_id' => $locataire->id,
            'status' => MaintenanceStatus::Completed, 'completed_at' => now()->subDay(),
        ]);
        Sanctum::actingAs($locataire);
        $this->assertTrue($this->getJson("/api/maintenance-requests/{$demande->id}")->assertOk()->json('data.abilities.can_contest_resolution'), 'témoin');
        $this->getJson('/api/maintenance-requests')->assertOk()->assertJsonPath('meta.abilities.can_create', true)->assertJsonPath('meta.agency_suspension', null);
        $this->suspendreParLaConsole($agence);
        app(PlatformSettingService::class)->bulkUpdate(['support.phone' => '+221 33 800 00 00', 'support.email' => 'aide@example.test'], $locataire);

        Sanctum::actingAs($locataire);
        $contact = ['phone' => '+221 33 800 00 00', 'email' => 'aide@example.test'];
        $droits = $this->getJson("/api/maintenance-requests/{$demande->id}")->assertOk()
            ->assertJsonPath('data.agency_suspension', $contact)->json('data.abilities');
        $this->assertSame([], array_diff($this->vrais($droits), ['can_view_quote_pdf', 'can_view_journal']));
        $this->assertSame([], $droits['transitions']);
        $this->getJson('/api/maintenance-requests')->assertOk()
            ->assertJsonPath('meta.abilities.can_create', false)->assertJsonPath('meta.agency_suspension', $contact);
    }

    /** TCK-3943 (P317.06) — chaque fiche, lue par un compte puis par la session ouverte sur lui. */
    public function test_sous_impersonation_aucun_droit_d_ecriture_n_est_vrai_et_les_lectures_restent(): void
    {
        ['agency' => $agence, 'lease' => $bail, 'tenant' => $locataire] = $this->bailEnCours();
        $admin = $this->personnel($agence, 'agency_admin');
        $dossier = $this->dossierDuClient();
        $demande = MaintenanceRequest::factory()->create([
            'property_id' => $bail->property_id, 'requester_id' => $locataire->id, 'status' => MaintenanceStatus::Open,
            'quote_submitted_at' => now()->subDay(),
        ]);

        // [lecteur, adresse, un geste vrai hors session, les lectures qui restent vraies pendant]
        foreach ([
            [$admin, "/api/leases/{$bail->id}", 'record_payment', ['download_contract']],
            [$locataire, "/api/leases/{$bail->id}", 'give_notice', ['download_contract']],
            [$admin, "/api/properties/{$bail->property_id}", 'update', []],
            [$admin, "/api/maintenance-requests/{$demande->id}", 'can_assign', ['can_view_quote_pdf', 'can_view_journal']],
            [$dossier['agent'], "/api/bookings/{$dossier['reservation']->id}", 'reject', []],
            [$dossier['client'], "/api/bookings/{$dossier['reservation']->id}", 'cancel', []],
            [$dossier['agent'], "/api/property-visits/{$dossier['visite']->id}", 'cancel', ['manage']],
            [$dossier['client'], "/api/property-visits/{$dossier['visite']->id}", 'cancel', ['feedback_customer']],
        ] as [$lecteur, $adresse, $geste, $lectures]) {
            $propre = $lecteur->createToken('mobile')->plainTextToken;
            $avant = $this->avecLeJeton($propre)->getJson($adresse)->assertOk()->json('data.abilities');
            $this->assertTrue($avant[$geste], "témoin : {$geste} sur {$adresse}");

            ['jeton' => $jeton] = $this->ouvrirUneSession(cible: $lecteur);
            $pendant = $this->avecLeJeton($jeton)->getJson($adresse)->assertOk()->json('data.abilities');
            $this->assertSame(array_keys($avant), array_keys($pendant), 'aucune clé ne disparaît');
            $this->assertEqualsCanonicalizing($lectures, $this->vrais($pendant), $adresse);
            $this->assertSame([], array_filter($pendant, fn (mixed $d): bool => is_array($d) && $d !== []), $adresse);

            // La session ne change rien à ce que le compte lit lui-même.
            $this->assertSame($avant, $this->avecLeJeton($propre)->getJson($adresse)->assertOk()->json('data.abilities'), $adresse);
        }
    }

    /** TCK-3943 — les droits rendus seuls suivent la même règle ; l'avis au tiers reste celui de la suspension. */
    public function test_sous_impersonation_un_droit_rendu_seul_est_faux_et_l_avis_de_suspension_ne_change_pas(): void
    {
        ['agency' => $agence, 'lease' => $bail, 'tenant' => $locataire] = $this->bailEnCours();
        $admin = $this->personnel($agence, 'agency_admin');
        foreach ([
            [$admin, '/api/settings/lease', 'data.can_edit'],
            [$admin, "/api/leases/defaults?property_id={$bail->property_id}", 'data.can_edit_agency_settings'],
            [$locataire, '/api/maintenance-requests', 'meta.abilities.can_create'],
        ] as [$lecteur, $adresse, $cle]) {
            $this->avecLeJeton($lecteur->createToken('mobile')->plainTextToken)->getJson($adresse)->assertOk()->assertJsonPath($cle, true);
            ['jeton' => $jeton] = $this->ouvrirUneSession(cible: $lecteur);
            $this->avecLeJeton($jeton)->getJson($adresse)->assertOk()->assertJsonPath($cle, false);
        }
        $this->getJson('/api/maintenance-requests')->assertOk()->assertJsonPath('meta.agency_suspension', null);
        $this->getJson("/api/leases/{$bail->id}")->assertOk()->assertJsonPath('data.agency_suspension', null);

        $this->suspendreParLaConsole($agence);
        ['jeton' => $jeton] = $this->ouvrirUneSession(cible: $locataire);
        $contact = ['phone' => null, 'email' => null];
        $this->avecLeJeton($jeton)->getJson('/api/maintenance-requests')->assertOk()
            ->assertJsonPath('meta.abilities.can_create', false)->assertJsonPath('meta.agency_suspension', $contact);
        // Les deux règles se cumulent : le préavis, que la suspension laisse au locataire, reste refusé à l'opérateur.
        $droits = $this->getJson("/api/leases/{$bail->id}")->assertOk()
            ->assertJsonPath('data.agency_suspension', $contact)->json('data.abilities');
        $this->assertSame(['download_contract'], $this->vrais($droits));
    }

    public function test_le_refus_dit_au_tiers_ce_qui_reste_possible_et_garde_le_texte_de_l_equipe(): void
    {
        ['agency' => $agence, 'lease' => $bail, 'tenant' => $locataire, 'agent' => $agent] = $this->bailEnCours();
        $this->suspendreParLaConsole($agence);

        foreach ([[$locataire, 'suspended_tiers'], [$agent, 'suspended']] as [$qui, $cle]) {
            Sanctum::actingAs($qui);
            $this->patchJson("/api/leases/{$bail->id}", [])->assertStatus(423)
                ->assertJsonPath('code', 'agency.suspended')
                ->assertJsonPath('message', __("errors.agency.{$cle}"));
        }
        $this->assertNotSame(__('errors.agency.suspended'), __('errors.agency.suspended_tiers'));
    }

    public function test_un_seul_avis_par_personne_meme_suspendue_deux_fois_le_meme_jour_et_sans_le_motif(): void
    {
        ['agence' => $agence, 'client' => $client, 'agent' => $agent, 'visite' => $visite] = $this->dossierDuClient();
        $ancien = $this->client();
        PropertyVisit::factory()->create([
            'property_id' => $visite->property_id, 'agent_id' => $agent->id, 'visitor_id' => $ancien->id,
            'status' => VisitStatus::Completed, 'scheduled_at' => now()->subDays(3),
        ]);
        ['agency' => $autreAgence, 'tenant' => $locataire] = $this->bailEnCours();

        $this->suspendreParLaConsole($agence);
        $this->suspendreParLaConsole($agence);
        $this->leverParLaConsole($agence);
        $this->suspendreParLaConsole($agence);

        $avis = $this->avis($client);
        $this->assertCount(1, $avis, 'une réservation et une visite : un seul avis');
        $this->assertSame(['agency' => $agence->name], $avis->first()->params);
        $this->assertStringNotContainsString('Motif interne', $avis->first()->title.$avis->first()->body);
        foreach ([$ancien, $agent, $locataire] as $autre) {
            $this->assertCount(0, $this->avis($autre));
        }

        $this->suspendreParLaConsole($autreAgence);
        $this->assertCount(1, $this->avis($locataire), 'le locataire d\'un bail en cours');

        $this->leverParLaConsole($agence);
        $this->travel(2)->days();
        $this->suspendreParLaConsole($agence);
        $this->assertCount(2, $this->avis($client), 'une autre suspension, un autre jour');
    }

    public function test_l_avis_part_en_file(): void
    {
        $agence = $this->agence();
        Bus::fake([PrevenirLesTiersDeLaSuspension::class]);
        $this->suspendreParLaConsole($agence);
        Bus::assertDispatched(PrevenirLesTiersDeLaSuspension::class, fn ($job): bool => $job->agencyId === $agence->id);
    }

    /** @return array<string, mixed> */
    private function dossierDuClient(): array
    {
        $agence = $this->agence();
        $agent = $this->personnel($agence);
        $client = $this->client();
        $fiche = $this->ficheClient($agence, $client);
        $bien = $this->bienDe($agence);

        return [
            'agence' => $agence, 'agent' => $agent, 'client' => $client,
            'reservation' => Booking::factory()->create([
                'property_id' => $bien->id, 'agency_id' => $agence->id, 'customer_id' => $fiche->id, 'status' => BookingStatus::Pending,
                'start_date' => now()->addDays(10)->toDateString(), 'end_date' => now()->addDays(12)->toDateString(),
            ]),
            'visite' => PropertyVisit::factory()->create([
                'property_id' => $bien->id, 'agent_id' => $agent->id, 'visitor_id' => $client->id,
                'status' => VisitStatus::Confirmed, 'scheduled_at' => now()->addDays(3),
            ]),
        ];
    }

    /** @return array<string, mixed> */
    private function bailEnCours(): array
    {
        $ctx = $this->leaseDue(payment: ['status' => PaymentStatus::Paid, 'late_fee_amount' => 0, 'late_fee_applied_at' => null]);
        $ctx['lease']->forceFill([
            'property_id' => $this->bienDe($ctx['agency'])->id, 'notice_period_days' => 30,
            'start_date' => now()->subMonths(6)->toDateString(), 'end_date' => now()->addMonths(18)->toDateString(),
        ])->save();

        return $ctx;
    }

    private function avis(User $qui)
    {
        return AppNotification::query()->where('user_id', $qui->id)->where('code', NotificationCode::AgencySuspendedForClient->value)->get();
    }

    /** @return list<string> */
    private function vrais(array $droits): array
    {
        return array_keys(array_filter($droits, fn (mixed $d): bool => $d === true));
    }
}
