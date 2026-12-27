<?php

namespace Tests\Feature\Payout;

use App\Domain\Notifications\NotificationCode;
use App\Models\Agency;
use App\Models\Enums\AgencyAdminProfileStatus;
use App\Models\Enums\Capability;
use App\Models\Enums\PayeeRole;
use App\Models\Enums\PayoutStatus;
use App\Models\Enums\UserStatus;
use App\Models\Payout;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\User;
use App\Notifications\CodedNotification;
use App\Services\Payout\GestesDuReversement;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Concerns\BuildsMoneyOut;
use Tests\Concerns\CreatesAgencyMembers;
use Tests\TestCase;

/**
 * P257.11 (TCK-3209, ADR-0139) — les gestes d'un reversement : l'aptitude servie est le verdict du geste,
 * sur chacun des sept statuts et pour chaque sorte de lecteur.
 */
class GestesDuReversementTest extends TestCase
{
    use BuildsMoneyOut;
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private const ROUTES = [
        'approve' => ['approve', []],
        'pay' => ['mark-processed', ['payment_method' => 'check', 'transaction_id' => 'CHQ-0042']],
        'cancel' => ['cancel', ['reason' => 'Préparé par erreur']],
        'mark_failed' => ['mark-failed', ['failed_reason' => 'Virement rejeté']],
    ];

    private Agency $agency;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->agency = $this->moneyAgency();
    }

    /** @return array<string, array{PayoutStatus}> */
    public static function statuts(): array
    {
        return array_combine(
            array_column(PayoutStatus::cases(), 'value'),
            array_map(fn (PayoutStatus $s): array => [$s], PayoutStatus::cases()),
        );
    }

    #[DataProvider('statuts')]
    public function test_l_aptitude_est_le_verdict_du_geste(PayoutStatus $statut): void
    {
        $preparateur = $this->agencyAdmin($this->agency);
        $approbateur = $this->agencyAdmin($this->agency);
        $emetteurSansCapacite = $this->adminWithout($this->agency, Capability::PayoutsCreate);
        $beneficiaireAdmin = $this->agencyAdmin($this->agency);
        $bailleur = $this->landlordOf($this->agency);

        // lecteur => [compte, émetteur, bénéficiaire]
        $lecteurs = [
            'préparateur' => [$preparateur, $preparateur, $bailleur],
            'approbateur' => [$approbateur, $preparateur, $bailleur],
            'autre admin' => [$this->agencyAdmin($this->agency), $preparateur, $bailleur],
            'agent' => [$this->agencyAgent($this->agency), $preparateur, $bailleur],
            'émetteur sans payouts.create' => [$emetteurSansCapacite, $emetteurSansCapacite, $bailleur],
            'approbateur sans payouts.create' => [$this->adminWithout($this->agency, Capability::PayoutsCreate), $preparateur, $bailleur],
            'bailleur' => [$bailleur, $preparateur, $bailleur],
            'bénéficiaire personnel' => [$beneficiaireAdmin, $preparateur, $beneficiaireAdmin],
            'admin d’une autre agence' => [$this->agencyAdmin($this->moneyAgency()), $preparateur, $bailleur],
        ];

        $ecarts = [];
        $possibles = 0;
        foreach ($lecteurs as $nom => [$lecteur, $emetteur, $beneficiaire]) {
            $this->actingWithStepUp($lecteur);
            foreach (self::ROUTES as $geste => [$route, $corps]) {
                $reversement = $this->reversement($statut, $emetteur, $beneficiaire, $approbateur);

                $fiche = $this->getJson("/api/payouts/{$reversement->id}");
                $aptitudes = $fiche->status() === 200
                    ? $fiche->json('data.abilities')
                    : app(GestesDuReversement::class)->pour($lecteur, $reversement);
                $this->assertSame(array_keys(self::ROUTES), array_keys($aptitudes ?? []), "{$nom} : abilities");

                $reponse = $this->postJson("/api/payouts/{$reversement->id}/{$route}", $corps);
                $this->assertContains($reponse->status(), [200, 403, 422], "{$nom} · {$geste} : ".$reponse->getContent());
                if ($aptitudes[$geste] !== ($reponse->status() === 200)) {
                    $ecarts[] = "{$nom} · {$geste} : aptitude ".var_export($aptitudes[$geste], true).", réponse {$reponse->status()}";
                }
                $possibles += $aptitudes[$geste] ? 1 : 0;
            }
        }

        $this->assertSame([], $ecarts);
        $fini = in_array($statut, [PayoutStatus::Completed, PayoutStatus::Cancelled], true);
        $this->assertSame($fini, $possibles === 0, 'le test doit traverser des gestes possibles, sauf sur un reversement fini');
    }

    #[DataProvider('statuts')]
    public function test_l_emetteur_sans_payouts_create_ne_tient_aucun_geste(PayoutStatus $statut): void
    {
        $emetteur = $this->agentWithout($this->agency, Capability::PayoutsCreate);
        $reversement = $this->reversement($statut, $emetteur, $this->landlordOf($this->agency), $this->agencyAdmin($this->agency));
        $this->actingWithStepUp($emetteur);

        // Il lit toujours le reversement qu'il a émis ; il n'y agit plus.
        $this->getJson("/api/payouts/{$reversement->id}")->assertOk()
            ->assertJsonPath('data.abilities', array_fill_keys(GestesDuReversement::GESTES, false))
            ->assertJsonPath('data.held_by_segregation', null);
        foreach (self::ROUTES as [$route, $corps]) {
            $this->postJson("/api/payouts/{$reversement->id}/{$route}", $corps)->assertForbidden();
        }
    }

    /** `payouts.approve` ne suffit pas : approuver est un geste du reversement comme les autres. */
    public function test_approuver_exige_aussi_payouts_create(): void
    {
        $approbateur = $this->adminWithout($this->agency, Capability::PayoutsCreate);
        $this->assertTrue($approbateur->canActAt(Capability::PayoutsApprove, $this->agency));
        $reversement = $this->reversement(PayoutStatus::AwaitingApproval, $this->agencyAdmin($this->agency), $this->landlordOf($this->agency), $approbateur);
        $this->actingWithStepUp($approbateur);

        $this->postJson("/api/payouts/{$reversement->id}/approve")->assertForbidden();
        $this->assertSame(PayoutStatus::AwaitingApproval, $reversement->fresh()->status);
    }

    public function test_les_quatre_yeux_nomment_le_geste_qu_ils_retiennent(): void
    {
        $preparateur = $this->agencyAdmin($this->agency);
        $approbateur = $this->agencyAdmin($this->agency);
        $bailleur = $this->landlordOf($this->agency);
        $enAttente = $this->reversement(PayoutStatus::AwaitingApproval, $preparateur, $bailleur, $approbateur);
        $aPayer = $this->reversement(PayoutStatus::Pending, $preparateur, $bailleur, $approbateur);

        $attendus = [
            [$preparateur, $enAttente, 'approve'],
            [$preparateur, $aPayer, null],
            [$approbateur, $enAttente, null],
            [$approbateur, $aPayer, 'pay'],
            [$bailleur, $aPayer, null],
        ];
        foreach ($attendus as [$lecteur, $reversement, $retenu]) {
            $this->actingWithStepUp($lecteur);
            $this->getJson("/api/payouts/{$reversement->id}")->assertOk()->assertJsonPath('data.held_by_segregation', $retenu);
        }

        // Un agent sans `payouts.approve` n'approuverait pas : rien ne le « retient ».
        $agent = $this->agencyAgent($this->agency);
        $this->actingWithStepUp($agent);
        $sien = $this->reversement(PayoutStatus::AwaitingApproval, $agent, $bailleur, $approbateur);
        $this->getJson("/api/payouts/{$sien->id}")->assertOk()->assertJsonPath('data.held_by_segregation', null);
    }

    public function test_un_reversement_en_echec_s_annule_mais_n_echoue_pas_deux_fois(): void
    {
        $admin = $this->agencyAdmin($this->agency);
        $reversement = $this->reversement(PayoutStatus::Failed, $admin, $this->landlordOf($this->agency), $admin);
        $this->actingWithStepUp($admin);

        $this->postJson("/api/payouts/{$reversement->id}/mark-failed", ['failed_reason' => 'encore'])
            ->assertStatus(422)->assertJsonPath('code', 'payout.cannot_fail');
        $this->postJson("/api/payouts/{$reversement->id}/cancel", ['reason' => 'Préparé par erreur'])->assertOk()
            ->assertJsonPath('data.status', 'cancelled')
            ->assertJsonPath('data.abilities.cancel', false);
    }

    /** ADR-0139 § 5 — une liste ne porte les gestes que demandés, et ce sont ceux de la fiche. */
    public function test_la_liste_ne_sert_les_gestes_que_sur_demande(): void
    {
        $preparateur = $this->agencyAdmin($this->agency);
        $bailleur = $this->landlordOf($this->agency);
        foreach (PayoutStatus::cases() as $statut) {
            $this->reversement($statut, $preparateur, $bailleur, $this->agencyAdmin($this->agency));
        }
        $this->actingWithStepUp($preparateur);

        $nues = $this->getJson('/api/payouts')->assertOk()->json('data');
        $this->assertCount(7, $nues);
        $this->assertArrayNotHasKey('abilities', $nues[0]);
        $this->assertArrayNotHasKey('held_by_segregation', $nues[0]);

        $lignes = $this->getJson('/api/payouts?include=abilities&fields[payouts]=id,reference_number')->assertOk()->json('data');
        $this->assertCount(7, $lignes);
        foreach ($lignes as $ligne) {
            $fiche = $this->getJson("/api/payouts/{$ligne['id']}")->json('data');
            $this->assertSame($fiche['abilities'], $ligne['abilities']);
            $this->assertSame($fiche['held_by_segregation'], $ligne['held_by_segregation']);
        }
    }

    /** Un approbateur privé de `payouts.create` ne reçoit pas l'avis d'un reversement qu'il ne peut ni ouvrir ni approuver. */
    public function test_l_avis_a_approuver_ne_part_qu_a_qui_peut_approuver(): void
    {
        $this->agency->forceFill(['payout_approval_threshold' => 100_000])->save();
        $second = $this->agencyAdmin($this->agency);
        $sansCapacite = $this->adminWithout($this->agency, Capability::PayoutsCreate);
        $bailleur = $this->landlordOf($this->agency);
        $loyer = $this->leasePayment($this->leaseOf($this->agency, $bailleur, 0), 150_000);

        $this->actingWithStepUp($this->agencyAdmin($this->agency));
        $this->postJson('/api/payouts', ['landlord_id' => $bailleur->id, 'lease_payment_ids' => [$loyer->id]])
            ->assertCreated()->assertJsonPath('data.status', 'awaiting_approval');

        $avis = fn (CodedNotification $n): bool => $n->code === NotificationCode::PayoutAwaitingApproval;
        Notification::assertSentTo($second, CodedNotification::class, $avis);
        Notification::assertNotSentTo($sansCapacite, CodedNotification::class, $avis);
    }

    /**
     * P293.02, P293.03 (TCK-3451) — la fiche dit qu'il ne reste personne pour approuver : les approbateurs de
     * l'agence, moins le préparateur et le bénéficiaire.
     */
    public function test_la_fiche_dit_qu_il_ne_reste_personne_pour_approuver(): void
    {
        $preparateur = $this->agencyAdmin($this->agency);
        $second = $this->agencyAdmin($this->agency);
        $bailleur = $this->landlordOf($this->agency);
        $attente = $this->reversement(PayoutStatus::AwaitingApproval, $preparateur, $bailleur, $second);
        $this->actingWithStepUp($preparateur);
        $fiche = fn (Payout $r) => $this->getJson("/api/payouts/{$r->id}")->assertOk();

        $fiche($attente)->assertJsonPath('data.no_approver_left', false)->assertJsonPath('data.other_preparer_available', false);

        AgencyAdminProfile::query()->where('user_id', $second->id)->update(['status' => AgencyAdminProfileStatus::Suspended->value]);
        // Personne d'autre ne prépare : faire refaire le reversement ne débloquerait rien.
        $fiche($attente)->assertJsonPath('data.no_approver_left', true)->assertJsonPath('data.other_preparer_available', false);

        $agent = $this->agencyAgent($this->agency);
        $fiche($attente)->assertJsonPath('data.no_approver_left', true)->assertJsonPath('data.other_preparer_available', true);

        // Une restitution au locataire ne se refait pas ainsi : la sortie n'est dite que pour un bailleur.
        $caution = $this->reversement(PayoutStatus::AwaitingApproval, $preparateur, $bailleur, $second);
        $caution->forceFill(['payee_role' => PayeeRole::Tenant])->save();
        $fiche($caution)->assertJsonPath('data.no_approver_left', true)->assertJsonPath('data.other_preparer_available', false);

        // L'agent lit le constat, pas la sortie réservée à qui approuverait ; préparé par lui, l'admin l'approuve.
        $this->actingWithStepUp($agent);
        $fiche($attente)->assertJsonPath('data.no_approver_left', true)->assertJsonPath('data.other_preparer_available', false);
        $fiche($this->reversement(PayoutStatus::AwaitingApproval, $agent, $bailleur, $second))->assertJsonPath('data.no_approver_left', false);
    }

    /** P293.03 — deux administrateurs dont l'un est le bailleur payé : dit dès la création, jamais au bénéficiaire. */
    public function test_un_second_approbateur_paye_par_le_reversement_ne_compte_pas(): void
    {
        $this->agency->forceFill(['payout_approval_threshold' => 100_000])->save();
        $bailleurAdmin = $this->landlordOf($this->agency);
        AgencyAdminProfile::factory()->create(['user_id' => $bailleurAdmin->id, 'agency_id' => $this->agency->id]);
        $loyer = $this->leasePayment($this->leaseOf($this->agency, $bailleurAdmin, 0), 150_000);

        $this->actingWithStepUp($this->agencyAdmin($this->agency));
        $id = $this->postJson('/api/payouts', ['landlord_id' => $bailleurAdmin->id, 'lease_payment_ids' => [$loyer->id]])
            ->assertCreated()->assertJsonPath('data.status', 'awaiting_approval')
            // Le bailleur prépare aussi, mais pas son propre reversement : aucun autre membre ne le referait.
            ->assertJsonPath('data.no_approver_left', true)->assertJsonPath('data.other_preparer_available', false)
            ->json('data.id');

        $troisieme = $this->agencyAdmin($this->agency);
        $this->getJson("/api/payouts/{$id}")->assertOk()->assertJsonPath('data.no_approver_left', false);
        AgencyAdminProfile::query()->where('user_id', $troisieme->id)->delete();

        $this->actingWithStepUp($bailleurAdmin);
        $this->getJson("/api/payouts/{$id}")->assertOk()
            ->assertJsonMissingPath('data.no_approver_left')->assertJsonMissingPath('data.other_preparer_available');
    }

    /** P293.02 — ni les listes, ni un autre statut, ni un lecteur sans `payouts.create` ne reçoivent le constat. */
    public function test_le_constat_ne_se_rend_que_sur_la_fiche_en_attente_au_personnel_qui_prepare(): void
    {
        $preparateur = $this->agencyAdmin($this->agency);
        $bailleur = $this->landlordOf($this->agency);
        $emetteurSans = $this->agentWithout($this->agency, Capability::PayoutsCreate);
        $attente = $this->reversement(PayoutStatus::AwaitingApproval, $preparateur, $bailleur, $preparateur);
        $aPayer = $this->reversement(PayoutStatus::Pending, $preparateur, $bailleur, $preparateur);
        $sien = $this->reversement(PayoutStatus::AwaitingApproval, $emetteurSans, $bailleur, $preparateur);

        $this->actingWithStepUp($preparateur);
        $this->getJson("/api/payouts/{$attente->id}")->assertOk()->assertJsonPath('data.no_approver_left', true);
        $this->getJson("/api/payouts/{$aPayer->id}")->assertOk()->assertJsonMissingPath('data.no_approver_left');
        foreach ($this->getJson('/api/payouts?include=abilities')->assertOk()->json('data') as $ligne) {
            $this->assertArrayNotHasKey('no_approver_left', $ligne);
        }

        foreach ([[$bailleur, $attente], [$emetteurSans, $sien]] as [$lecteur, $reversement]) {
            $this->actingWithStepUp($lecteur);
            $this->getJson("/api/payouts/{$reversement->id}")->assertOk()->assertJsonMissingPath('data.no_approver_left');
        }
    }

    /** @return array<string, array{string}> */
    public static function departs(): array
    {
        return ['suspendu' => ['suspendu'], 'retiré' => ['retiré'], 'bloqué' => ['bloqué']];
    }

    /** P293.06 (TCK-3581) — le personnel lit qui a approuvé, et que l'un des deux n'est plus membre, sans savoir pourquoi. */
    #[DataProvider('departs')]
    public function test_la_fiche_nomme_l_approbateur_et_dit_qui_n_est_plus_membre(string $depart): void
    {
        $preparateur = $this->agencyAdmin($this->agency);
        $approbateur = $this->agencyAdmin($this->agency);
        $attente = $this->reversement(PayoutStatus::AwaitingApproval, $preparateur, $this->landlordOf($this->agency), $approbateur);
        $personne = fn (User $u, bool $parti): array => ['id' => $u->id, 'name' => $u->nameWithoutContact(), 'no_longer_member' => $parti];

        $this->actingWithStepUp($approbateur);
        $this->getJson("/api/payouts/{$attente->id}")->assertOk()
            ->assertJsonPath('data.issuer', $personne($preparateur, false))->assertJsonPath('data.approver', null);

        $this->partir($preparateur, $depart);
        $this->getJson("/api/payouts/{$attente->id}")->assertOk()->assertJsonPath('data.issuer', $personne($preparateur, true));
        // Aucun geste refusé : le reversement du membre parti s'approuve, puis se paie.
        $this->postJson("/api/payouts/{$attente->id}/approve")->assertOk()
            ->assertJsonPath('data.approver', $personne($approbateur, false));

        $this->partir($approbateur, $depart);
        $this->actingWithStepUp($this->agencyAdmin($this->agency));
        $this->getJson("/api/payouts/{$attente->id}")->assertOk()
            ->assertJsonPath('data.issuer', $personne($preparateur, true))->assertJsonPath('data.approver', $personne($approbateur, true));
        $this->postJson("/api/payouts/{$attente->id}/mark-processed", self::ROUTES['pay'][1])->assertOk();
    }

    /** P293.06 — parti de l'équipe mais resté bailleur de l'agence : il n'est plus du personnel. */
    public function test_un_ancien_du_personnel_reste_bailleur_n_est_plus_membre(): void
    {
        $preparateur = $this->landlordOf($this->agency);
        AgencyAdminProfile::factory()->create(['user_id' => $preparateur->id, 'agency_id' => $this->agency->id]);
        $lecteur = $this->agencyAdmin($this->agency);
        $attente = $this->reversement(PayoutStatus::AwaitingApproval, $preparateur, $this->landlordOf($this->agency), $lecteur);
        $this->partir($preparateur, 'retiré');

        $this->actingWithStepUp($lecteur);
        $this->getJson("/api/payouts/{$attente->id}")->assertOk()->assertJsonPath('data.issuer.no_longer_member', true);

        // Bailleur, il lit encore ce qu'il a préparé (`ReversementsLisibles`), sans ce que lit le personnel.
        $this->actingWithStepUp($preparateur);
        $this->getJson("/api/payouts/{$attente->id}")->assertOk()
            ->assertJsonMissingPath('data.issuer.no_longer_member')->assertJsonMissingPath('data.approver');
    }

    /** P293.06 — qui n'a jamais été du personnel (un opérateur de la console) ne l'a pas quitté. */
    public function test_un_auteur_qui_n_a_jamais_ete_membre_n_est_pas_dit_parti(): void
    {
        $lecteur = $this->agencyAdmin($this->agency);
        $attente = $this->reversement(PayoutStatus::AwaitingApproval, User::factory()->create(), $this->landlordOf($this->agency), $lecteur);

        $this->actingWithStepUp($lecteur);
        $this->getJson("/api/payouts/{$attente->id}")->assertOk()->assertJsonPath('data.issuer.no_longer_member', false);
    }

    /** P293.06 — jamais au bailleur payé, même administrateur de l'agence, ni en liste. */
    public function test_l_approbateur_et_les_departs_ne_se_disent_pas_au_bailleur(): void
    {
        $preparateur = $this->agencyAdmin($this->agency);
        $bailleur = $this->landlordOf($this->agency);
        $bailleurAdmin = $this->landlordOf($this->agency);
        AgencyAdminProfile::factory()->create(['user_id' => $bailleurAdmin->id, 'agency_id' => $this->agency->id]);
        $approbateur = $this->agencyAdmin($this->agency);
        $this->partir($preparateur, 'suspendu');

        foreach ([$bailleur, $bailleurAdmin] as $paye) {
            $reversement = $this->reversement(PayoutStatus::Pending, $preparateur, $paye, $approbateur);
            $this->actingWithStepUp($paye);
            $this->getJson("/api/payouts/{$reversement->id}")->assertOk()
                ->assertJsonPath('data.issuer', ['id' => $preparateur->id, 'name' => $preparateur->nameWithoutContact()])
                ->assertJsonMissingPath('data.approver');
        }

        $this->actingWithStepUp($approbateur);
        foreach ($this->getJson('/api/payouts?include=abilities')->assertOk()->json('data') as $ligne) {
            $this->assertArrayNotHasKey('approver', $ligne);
        }
    }

    private function partir(User $membre, string $depart): void
    {
        $profils = AgencyAdminProfile::query()->where('user_id', $membre->id);
        match ($depart) {
            'suspendu' => $profils->update(['status' => AgencyAdminProfileStatus::Suspended->value]),
            'retiré' => $profils->delete(),
            'bloqué' => $membre->forceFill(['status' => UserStatus::Blocked])->save(),
        };
    }

    private function reversement(PayoutStatus $statut, User $emetteur, User $beneficiaire, User $approbateur): Payout
    {
        $approuve = $statut !== PayoutStatus::AwaitingApproval;

        return Payout::factory()->create([
            'agency_id' => $this->agency->id,
            'landlord_id' => $beneficiaire->id,
            'issued_by_id' => $emetteur->id,
            'status' => $statut,
            'approved_by_id' => $approuve ? $approbateur->id : null,
            'approved_at' => $approuve ? now() : null,
        ])->refresh();
    }
}
