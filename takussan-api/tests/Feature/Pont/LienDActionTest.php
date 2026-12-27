<?php

namespace Tests\Feature\Pont;

use App\Models\ActionLink;
use App\Models\Activity;
use App\Models\Agency;
use App\Models\AppNotification;
use App\Models\Enums\MaintenanceStatus;
use App\Models\Enums\VisitStatus;
use App\Models\MessageRelay;
use App\Services\Pont\LiensDAction;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\ApiTestCase;
use Tests\Support\MaintenanceActors;
use Tests\Support\SceneDuLienDAction;

/**
 * TCK-2982 (ADR-0132 § 5) — le lien d'action : un geste, sur un objet, pour un compte, une fois, 7 jours, par le
 * service et la politique de l'objet rejugée au moment du geste.
 */
class LienDActionTest extends ApiTestCase
{
    use MaintenanceActors;
    use RefreshDatabase;
    use SceneDuLienDAction;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->monterLaSceneDuLien();
    }

    public function test_confirmer_par_lien_produit_le_meme_etat_que_par_la_route(): void
    {
        $parLaRoute = $this->visiteAConfirmer();
        $parLeLien = $this->visiteAConfirmer(['scheduled_at' => $this->creneau(4)]);

        Sanctum::actingAs($this->bailleur);
        $this->postJson("/api/property-visits/{$parLaRoute->id}/confirm")->assertOk();
        $this->app['auth']->forgetGuards();

        [$jeton, $lien] = $this->lien($this->bailleur, 'property_visit.confirm', $parLeLien);
        $this->postJson("/api/a/{$jeton}")
            ->assertOk()
            ->assertJsonPath('data.state', 'done')
            ->assertJsonPath('data.object.status', 'confirmed');

        $this->assertSame(VisitStatus::Confirmed, $parLaRoute->fresh()->status);
        $this->assertSame(VisitStatus::Confirmed, $parLeLien->fresh()->status);
        // Le même journal, au nom du bailleur, pour les deux chemins.
        $journal = Activity::query()->where('event', 'visit.confirmed_by_owner')->where('subject_id', $parLeLien->id)->sole();
        $this->assertSame($this->bailleur->id, (int) $journal->causer_id);
        $this->assertNotNull($lien->fresh()->used_at);
    }

    /** TCK-3177 (P253.12) — la suite offerte après le geste : une voie de connexion que ce compte peut prendre, ou rien. */
    #[DataProvider('suites')]
    public function test_la_suite_offerte_apres_le_geste(?string $courriel, bool $parNumero, ?string $attendue): void
    {
        config()->set('auth.phone_login.enabled', $parNumero);
        $this->bailleur->forceFill(['email' => $courriel])->save();
        [$jeton] = $this->lien($this->bailleur, 'property_visit.confirm', $this->visiteAConfirmer());

        $data = $this->postJson("/api/a/{$jeton}")->assertOk()->json('data');

        $this->assertArrayHasKey('sign_in', $data);
        $this->assertSame($attendue, $data['sign_in']);
    }

    /** @return array<string, array{0: ?string, 1: bool, 2: ?string}> */
    public static function suites(): array
    {
        return [
            'une adresse électronique' => ['awa@exemple.sn', true, 'password'],
            'sans adresse, connexion par numéro ouverte' => [null, true, 'phone'],
            'sans adresse, connexion par numéro fermée' => [null, false, null],
        ];
    }

    public function test_ac1_le_droit_retire_apres_l_emission_refuse_le_geste_sans_consommer_le_lien(): void
    {
        $visite = $this->visiteAConfirmer();
        [$jeton, $lien] = $this->lien($this->bailleur, 'property_visit.confirm', $visite);
        $this->confier(false);

        $this->postJson("/api/a/{$jeton}")->assertForbidden()->assertJsonPath('code', 'visit.staff_only');

        $this->assertSame(VisitStatus::Scheduled, $visite->fresh()->status);
        $this->assertNull($lien->fresh()->used_at);
        // Le droit rendu, le même lien sert encore.
        $this->confier();
        $this->postJson("/api/a/{$jeton}")->assertOk();
    }

    public function test_ac3_un_lien_ne_fait_qu_un_geste(): void
    {
        $visite = $this->visiteAConfirmer();
        [$jeton] = $this->lien($this->bailleur, 'property_visit.confirm', $visite);

        $this->postJson("/api/a/{$jeton}")->assertOk();
        $this->postJson("/api/a/{$jeton}")->assertStatus(410)->assertJsonPath('code', 'action_link.used');
        $this->getJson("/api/a/{$jeton}")->assertStatus(410)->assertJsonPath('code', 'action_link.used');
    }

    public function test_ac3_un_geste_refuse_par_la_machine_d_etat_ne_consomme_pas_le_lien(): void
    {
        $visite = $this->visiteAConfirmer(['status' => VisitStatus::Cancelled]);
        [$jeton, $lien] = $this->lien($this->bailleur, 'property_visit.confirm', $visite);

        $reponse = $this->postJson("/api/a/{$jeton}");

        $this->assertContains($reponse->status(), [409, 422], (string) $reponse->getContent());
        $this->assertNull($lien->fresh()->used_at);
        $this->assertSame(VisitStatus::Cancelled, $visite->fresh()->status);
    }

    public function test_ac3_un_geste_refuse_par_la_validation_ne_consomme_pas_le_lien(): void
    {
        $visite = $this->visiteAConfirmer();
        [$jeton, $lien] = $this->lien($this->bailleur, 'property_visit.confirm', $visite);

        $this->postJson("/api/a/{$jeton}", ['scheduled_at' => '2001-01-01T10:00:00Z'])->assertUnprocessable();

        $this->assertNull($lien->fresh()->used_at);
    }

    public function test_le_lien_expire_au_bout_de_7_jours(): void
    {
        $visite = $this->visiteAConfirmer(['scheduled_at' => $this->creneau(20)]);
        [$jeton] = $this->lien($this->bailleur, 'property_visit.confirm', $visite);

        $this->travel(7 * 24 * 60 - 1)->minutes();
        $this->getJson("/api/a/{$jeton}")->assertOk();

        $this->travel(2)->minutes();
        $this->getJson("/api/a/{$jeton}")->assertStatus(410)->assertJsonPath('code', 'action_link.expired');
        $this->postJson("/api/a/{$jeton}")->assertStatus(410)->assertJsonPath('code', 'action_link.expired');
        $this->assertSame(VisitStatus::Scheduled, $visite->fresh()->status);
    }

    /** TCK-3175 — la révocation vient de l'envoi accepté, pas de l'émission. */
    public function test_un_nouveau_lien_accepte_par_le_canal_revoque_le_precedent(): void
    {
        $visite = $this->visiteAConfirmer();
        [$ancien] = $this->lien($this->bailleur, 'property_visit.confirm', $visite);
        [$nouveau, $lien] = $this->lien($this->bailleur, 'property_visit.confirm', $visite);
        $this->getJson("/api/a/{$ancien}")->assertOk();

        $relais = MessageRelay::query()->create(['purpose' => MessageRelay::PURPOSE_ACTION_LINK, 'direction' => MessageRelay::DIRECTION_OUT, 'user_id' => $this->bailleur->id, 'status' => MessageRelay::STATUS_ENVOYE]);
        $lien->forceFill(['message_relay_id' => $relais->id])->save();
        LiensDAction::remplacerLesPrecedents($relais);

        $this->getJson("/api/a/{$ancien}")->assertStatus(410)->assertJsonPath('code', 'action_link.revoked');
        $this->postJson("/api/a/{$nouveau}")->assertOk();
    }

    public function test_la_premiere_lecture_pose_opened_at_sans_consommer(): void
    {
        $visite = $this->visiteAConfirmer();
        [$jeton, $lien] = $this->lien($this->bailleur, 'property_visit.confirm', $visite);

        $this->getJson("/api/a/{$jeton}")->assertOk()
            ->assertJsonPath('data.gesture', 'property_visit.confirm')
            ->assertJsonPath('data.state', 'open');
        $ouvert = $lien->fresh()->opened_at;
        $this->assertNotNull($ouvert);
        $this->travel(5)->minutes();
        $this->getJson("/api/a/{$jeton}")->assertOk();
        $this->assertEquals($ouvert, $lien->fresh()->opened_at);
        $this->assertNull($lien->fresh()->used_at);
    }

    public function test_ac4_la_base_ne_contient_que_l_empreinte_du_jeton(): void
    {
        $visite = $this->visiteAConfirmer();
        [$jeton, $lien] = $this->lien($this->bailleur, 'property_visit.confirm', $visite);
        $this->getJson("/api/a/{$jeton}")->assertOk();
        $this->postJson("/api/a/{$jeton}")->assertOk();

        $this->assertSame(43, strlen($jeton), 'au moins 32 octets aléatoires');
        $this->assertSame(hash('sha256', $jeton), DB::table('action_links')->where('id', $lien->id)->value('token_hash'));
        $lignes = json_encode(DB::table('action_links')->get()->all());
        $this->assertStringNotContainsString($jeton, (string) $lignes);
        $journal = json_encode(DB::table('activity_log')->get()->all());
        $this->assertStringNotContainsString($jeton, (string) $journal);
        $this->assertStringNotContainsString(hash('sha256', $jeton), (string) $journal);
    }

    public function test_un_jeton_inconnu_rend_404(): void
    {
        $inconnu = str_repeat('A', 43);

        $this->getJson("/api/a/{$inconnu}")->assertNotFound();
        $this->postJson("/api/a/{$inconnu}")->assertNotFound();
    }

    public function test_accepter_une_intervention_par_lien_produit_le_meme_etat_que_par_la_route(): void
    {
        ['mr' => $parLaRoute, 'provider' => $prestataire] = $this->maintenanceScenario(MaintenanceStatus::Assigned);
        ['mr' => $parLeLien, 'provider' => $autre] = $this->maintenanceScenario(MaintenanceStatus::Assigned);
        $parLeLien->property->address()->create(['street' => '7 avenue Peytavin', 'neighborhood' => 'Medina', 'city' => 'Dakar', 'country' => 'SN']);
        $creneau = now()->addDays(3)->setTime(9, 0)->utc()->format('Y-m-d\TH:i:s\Z');

        Sanctum::actingAs($prestataire);
        $this->postJson("/api/maintenance-requests/{$parLaRoute->id}/accept", ['scheduled_at' => $creneau])->assertOk();
        $this->app['auth']->forgetGuards();

        [$jeton, $lien] = $this->lien($autre, 'maintenance_request.accept', $parLeLien);
        $reponse = $this->postJson("/api/a/{$jeton}", ['scheduled_at' => $creneau])->assertOk();

        $this->assertNotNull($parLaRoute->fresh()->accepted_at);
        $this->assertNotNull($parLeLien->fresh()->accepted_at);
        $this->assertEquals($parLaRoute->fresh()->scheduled_at, $parLeLien->fresh()->scheduled_at);
        $this->assertNotNull($lien->fresh()->used_at);
        // Après le geste, et une seule fois : ce que le prestataire lit de l'intervention acceptée.
        $this->assertSame($parLeLien->id, $reponse->json('data.object.id'));
    }

    /** Après l'acceptation par lien, la réponse donne au prestataire l'adresse et le contact sur place (ADR-0122), comme le détail. */
    public function test_apres_l_acceptation_par_lien_le_prestataire_recoit_l_adresse_et_le_contact_sur_place(): void
    {
        ['mr' => $mr, 'provider' => $prestataire] = $this->maintenanceScenario(MaintenanceStatus::Assigned);
        $mr->property->address()->create(['street' => '7 avenue Peytavin', 'neighborhood' => 'Medina', 'city' => 'Dakar', 'country' => 'SN']);
        $mr->forceFill(['access_instructions' => 'Code portail 4521'])->save();
        $mr->requester->forceFill(['phone' => '+221770004455'])->save();
        [$jeton] = $this->lien($prestataire, 'maintenance_request.accept', $mr);

        $avant = $this->getJson("/api/a/{$jeton}")->assertOk();
        $this->assertNull($avant->json('data.object.access'));

        $reponse = $this->postJson("/api/a/{$jeton}", ['scheduled_at' => now()->addDays(3)->setTime(9, 0)->utc()->format('Y-m-d\TH:i:s\Z')])->assertOk();

        $reponse->assertJsonPath('data.object.access.street', '7 avenue Peytavin')
            ->assertJsonPath('data.object.access.quarter', 'Medina')
            ->assertJsonPath('data.object.access.city', 'Dakar')
            ->assertJsonPath('data.object.access.requester_phone', '+221770004455')
            ->assertJsonPath('data.object.access.instructions', 'Code portail 4521');
        $this->assertNotNull($reponse->json('data.object.property'));
    }

    /** TCK-3113 (ADR-0132 § 5) — « une intervention et son créneau » : le prestataire lit l'heure qu'il accepte. */
    public function test_le_lien_d_une_intervention_montre_son_creneau_et_l_accepte(): void
    {
        ['mr' => $mr, 'provider' => $prestataire] = $this->maintenanceScenario(MaintenanceStatus::Assigned);
        $creneau = now()->addDays(3)->setTime(9, 0)->utc();
        $mr->forceFill(['scheduled_at' => $creneau])->save();
        [$jeton] = $this->lien($prestataire, 'maintenance_request.accept', $mr);

        $lu = $this->getJson("/api/a/{$jeton}")->assertOk()->json('data.object.scheduled_at');
        $this->assertTrue($creneau->equalTo(Carbon::parse($lu)));

        $this->postJson("/api/a/{$jeton}", ['scheduled_at' => $lu])->assertOk();
        $this->assertNotNull($mr->fresh()->accepted_at);
        $this->assertTrue($creneau->equalTo($mr->fresh()->scheduled_at));
    }

    /**
     * TCK-4044 (P354.02) — l'agence déplace, retire ou pose le passage entre la lecture et l'acceptation : 409, rien n'est
     * écrit, le lien n'est pas consommé, puis l'acceptation passe avec la date relue.
     */
    #[DataProvider('passagesChangesDepuisLaLecture')]
    public function test_un_passage_change_depuis_la_lecture_refuse_l_acceptation(?int $luDans, ?int $changeDans): void
    {
        $this->freezeSecond();
        ['mr' => $mr, 'provider' => $prestataire, 'agency' => $agence, 'tenant' => $locataire] = $this->maintenanceScenario(MaintenanceStatus::Assigned, ['scheduled_at' => self::dansJours($luDans)]);
        [$jeton, $lien] = $this->lien($prestataire, 'maintenance_request.accept', $mr);
        $lu = $this->getJson("/api/a/{$jeton}")->assertOk()->json('data.object.scheduled_at');

        Sanctum::actingAs($this->agentOf($agence));
        $this->patchJson("/api/maintenance-requests/{$mr->id}", ['scheduled_at' => self::dansJours($changeDans)?->toIso8601String()])->assertOk();
        $this->app['auth']->forgetGuards();
        $avis = fn (): int => AppNotification::query()->where('user_id', $locataire->id)->where('code', 'maintenance.schedule_changed')->count();
        $avant = $avis();
        $this->assertSame($changeDans === null ? 0 : 1, $avant);

        $this->postJson("/api/a/{$jeton}", ['expected_scheduled_at' => $lu])
            ->assertStatus(409)
            ->assertJsonPath('code', 'maintenance.schedule_changed_since_read');
        $this->assertNull($mr->refresh()->accepted_at);
        $this->assertEquals(self::dansJours($changeDans), $mr->scheduled_at);
        $this->assertNull($lien->fresh()->used_at);

        $relu = $this->getJson("/api/a/{$jeton}")->assertOk()->assertJsonPath('data.state', 'open')->json('data.object.scheduled_at');
        $this->postJson("/api/a/{$jeton}", ['expected_scheduled_at' => $relu])->assertOk();
        $this->assertNotNull($mr->refresh()->accepted_at);
        $this->assertEquals(self::dansJours($changeDans), $mr->scheduled_at);
        $this->assertSame($avant, $avis());
    }

    /** @return array<string, array{0: ?int, 1: ?int}> le jour lu, puis celui de l'agence */
    public static function passagesChangesDepuisLaLecture(): array
    {
        return ['déplacé' => [2, 5], 'retiré' => [2, null], 'posé' => [null, 5]];
    }

    /** TCK-4044 — la date lue est toujours la bonne, même du jour ou absente (un jour passé : TCK-4059), et quelle que soit son écriture : elle reste, sans avis. */
    #[DataProvider('passagesInchanges')]
    public function test_un_passage_inchange_s_accepte_sans_avis(?int $dans, ?string $fuseau): void
    {
        $this->freezeSecond();
        ['mr' => $mr, 'provider' => $prestataire] = $this->maintenanceScenario(MaintenanceStatus::Assigned, ['scheduled_at' => self::dansJours($dans)]);
        [$jeton] = $this->lien($prestataire, 'maintenance_request.accept', $mr);
        $lu = $this->getJson("/api/a/{$jeton}")->assertOk()->json('data.object.scheduled_at');
        $envoye = $fuseau === null ? $lu : Carbon::parse($lu)->setTimezone($fuseau)->toIso8601String();

        $this->postJson("/api/a/{$jeton}", ['expected_scheduled_at' => $envoye])->assertOk();

        $this->assertNotNull($mr->refresh()->accepted_at);
        $this->assertEquals(self::dansJours($dans), $mr->scheduled_at);
        $this->assertSame(0, AppNotification::query()->where('code', 'maintenance.schedule_changed')->count());
    }

    /** @return array<string, array{0: ?int, 1: ?string}> */
    public static function passagesInchanges(): array
    {
        return [
            'à venir' => [2, null],
            'à venir, écrit dans un autre fuseau' => [2, '+05:00'],
            'du jour même' => [0, null],
            'absent' => [null, null],
        ];
    }

    private static function dansJours(?int $jours): ?Carbon
    {
        return $jours === null ? null : Carbon::now()->addDays($jours)->setTime(9, 0);
    }

    public function test_un_prestataire_qui_n_est_plus_assigne_est_refuse_sans_consommer(): void
    {
        ['mr' => $mr, 'provider' => $prestataire, 'agency' => $agence] = $this->maintenanceScenario(MaintenanceStatus::Assigned);
        [$jeton, $lien] = $this->lien($prestataire, 'maintenance_request.accept', $mr);
        $mr->forceFill(['assigned_to' => $this->providerFor($agence)->id])->save();

        $this->postJson("/api/a/{$jeton}")->assertForbidden();

        $this->assertNull($mr->fresh()->accepted_at);
        $this->assertNull($lien->fresh()->used_at);
    }

    public function test_ac6_la_projection_ne_porte_ni_adresse_exacte_ni_telephone_ni_montant(): void
    {
        ['mr' => $mr, 'provider' => $prestataire, 'tenant' => $locataire] = $this->maintenanceScenario(MaintenanceStatus::Assigned);
        $mr->property->address()->create(['street' => '7 avenue Peytavin', 'neighborhood' => 'Medina', 'city' => 'Dakar', 'country' => 'SN']);
        $mr->forceFill(['access_instructions' => 'Code portail 4521'])->save();
        $locataire->forceFill(['phone' => '+221770004455'])->save();
        [$jeton] = $this->lien($prestataire, 'maintenance_request.accept', $mr);

        $reponse = $this->getJson("/api/a/{$jeton}")->assertOk();

        $this->assertSame(['scheduled_at', 'title', 'category', 'priority', 'quarter', 'city'], array_keys($reponse->json('data.object')));
        $this->assertNull($reponse->json('data.object.scheduled_at'));
        $this->assertSame('Medina', $reponse->json('data.object.quarter'));
        $corps = (string) $reponse->getContent();
        foreach (['Peytavin', '4521', '+221770004455', '770004455', 'amount', 'phone', 'street'] as $interdit) {
            $this->assertStringNotContainsString($interdit, $corps, "la projection porte « {$interdit} »");
        }

        [$jetonVisite] = $this->lien($this->bailleur, 'property_visit.confirm', $this->visiteAConfirmer());
        $visite = (string) $this->getJson("/api/a/{$jetonVisite}")->assertOk()->getContent();
        foreach (['Carnot', '+221770001122', '770001122', 'phone', 'street'] as $interdit) {
            $this->assertStringNotContainsString($interdit, $visite, "la projection porte « {$interdit} »");
        }
    }

    /**
     * TCK-3289 (P271.02, ADR-0132, second amendement du 2026-12-23) — la lecture juge si le geste est encore attendu, pour
     * un compte qui garde son droit : fait ailleurs ou annulé, `not_expected`. Le lien n'est pas consommé, et se rouvre.
     */
    #[DataProvider('visitesQuiNAttendentPlus')]
    public function test_une_visite_qui_n_attend_plus_de_confirmation_le_dit_a_la_lecture(VisitStatus $statut): void
    {
        $visite = $this->visiteAConfirmer();
        [$jeton, $lien] = $this->lien($this->bailleur, 'property_visit.confirm', $visite);
        $this->getJson("/api/a/{$jeton}")->assertOk()->assertJsonPath('data.state', 'open');

        $visite->forceFill(['status' => $statut])->save();
        $this->getJson("/api/a/{$jeton}")->assertOk()
            ->assertJsonPath('data.gesture', 'property_visit.confirm')
            ->assertJsonPath('data.state', 'not_expected');
        $this->assertNull($lien->fresh()->used_at);

        $visite->forceFill(['status' => VisitStatus::Scheduled])->save();
        $this->getJson("/api/a/{$jeton}")->assertOk()->assertJsonPath('data.state', 'open');
        $this->postJson("/api/a/{$jeton}")->assertOk();
    }

    /** @return array<string, array{0: VisitStatus}> */
    public static function visitesQuiNAttendentPlus(): array
    {
        return [
            'annulée' => [VisitStatus::Cancelled],
            'déjà confirmée ailleurs' => [VisitStatus::Confirmed],
            'faite' => [VisitStatus::Completed],
        ];
    }

    /**
     * P325.05 (TCK-3763, décision du porteur) — l'heure de la visite est passée : le lien le dit et ne confirme plus, sans
     * être consommé ; une heure neuve le rouvre.
     */
    public function test_une_visite_dont_l_heure_est_passee_ne_se_confirme_plus_par_le_lien(): void
    {
        $visite = $this->visiteAConfirmer();
        [$jeton, $lien] = $this->lien($this->bailleur, 'property_visit.confirm', $visite);
        $visite->forceFill(['scheduled_at' => now()->subDay()])->save();

        $this->getJson("/api/a/{$jeton}")->assertOk()->assertJsonPath('data.state', 'time_passed');
        $this->postJson("/api/a/{$jeton}")->assertStatus(422)->assertJsonPath('code', 'visit.time_passed');
        $this->assertSame(VisitStatus::Scheduled, $visite->fresh()->status);
        $this->assertNull($lien->fresh()->used_at);
        Notification::assertNothingSent();

        $visite->forceFill(['scheduled_at' => $this->creneau()])->save();
        $this->getJson("/api/a/{$jeton}")->assertOk()->assertJsonPath('data.state', 'open');
        $this->postJson("/api/a/{$jeton}")->assertOk();
    }

    #[DataProvider('interventionsQuiNAttendentPlus')]
    public function test_une_intervention_qui_n_attend_plus_d_acceptation_le_dit_a_la_lecture(MaintenanceStatus $statut, bool $acceptee): void
    {
        ['mr' => $mr, 'provider' => $prestataire] = $this->maintenanceScenario(MaintenanceStatus::Assigned);
        [$jeton, $lien] = $this->lien($prestataire, 'maintenance_request.accept', $mr);
        $this->getJson("/api/a/{$jeton}")->assertOk()->assertJsonPath('data.state', 'open');

        $mr->forceFill(['status' => $statut, 'accepted_at' => $acceptee ? now() : null])->save();

        $this->getJson("/api/a/{$jeton}")->assertOk()->assertJsonPath('data.state', 'not_expected');
        $this->assertNull($lien->fresh()->used_at);
    }

    /** @return array<string, array{0: MaintenanceStatus, 1: bool}> */
    public static function interventionsQuiNAttendentPlus(): array
    {
        return [
            'annulée' => [MaintenanceStatus::Cancelled, false],
            'déjà acceptée ailleurs' => [MaintenanceStatus::Assigned, true],
            'rendue' => [MaintenanceStatus::Completed, false],
        ];
    }

    /**
     * TCK-3311 (P271.02, ADR-0132 § 5, amendement du 2026-12-23) — un compte qui a PERDU le droit sur l'objet ne lit plus
     * rien de lui, que le geste soit encore attendu ou non ; le lien n'est ni consommé, ni révoqué, ni marqué ouvert.
     */
    #[DataProvider('droitsPerdusSurUneVisite')]
    public function test_le_bailleur_qui_a_perdu_le_droit_ne_lit_plus_rien_de_la_visite(string $perte, VisitStatus $statut): void
    {
        $visite = $this->visiteAConfirmer(['status' => $statut]);
        [$jeton, $lien] = $this->lien($this->bailleur, 'property_visit.confirm', $visite);

        match ($perte) {
            'transféré' => $this->bien->forceFill(['user_id' => $this->bailleur($this->agence)->id])->save(),
            'supprimé' => $this->bien->delete(),
            'réglage retiré' => $this->confier(false),
        };
        $this->assertLienSansProjection($jeton, $lien);

        match ($perte) {
            'transféré' => $this->bien->forceFill(['user_id' => $this->bailleur->id])->save(),
            'supprimé' => $this->bien->restore(),
            'réglage retiré' => $this->confier(),
        };
        $visite->forceFill(['status' => VisitStatus::Scheduled])->save();
        $this->getJson("/api/a/{$jeton}")->assertOk()->assertJsonPath('data.state', 'open');
        $this->postJson("/api/a/{$jeton}")->assertOk();
    }

    /** @return array<string, array{0: string, 1: VisitStatus}> */
    public static function droitsPerdusSurUneVisite(): array
    {
        return [
            'bien transféré à un autre bailleur' => ['transféré', VisitStatus::Scheduled],
            'bien transféré, visite annulée' => ['transféré', VisitStatus::Cancelled],
            'bien supprimé' => ['supprimé', VisitStatus::Scheduled],
            'bien supprimé, visite déjà faite' => ['supprimé', VisitStatus::Completed],
            'l\'agence ne confie plus les visites' => ['réglage retiré', VisitStatus::Scheduled],
        ];
    }

    #[DataProvider('droitsPerdusSurUneIntervention')]
    public function test_le_prestataire_qui_a_perdu_le_droit_ne_lit_plus_rien_de_l_intervention(string $perte, MaintenanceStatus $statut): void
    {
        ['mr' => $mr, 'provider' => $prestataire, 'agency' => $agence] = $this->maintenanceScenario(MaintenanceStatus::Assigned);
        $bien = $mr->property;
        $mr->forceFill(['status' => $statut, 'title' => 'Fuite sous l\'évier', 'scheduled_at' => now()->addDays(3)])->save();
        [$jeton, $lien] = $this->lien($prestataire, 'maintenance_request.accept', $mr);

        match ($perte) {
            'réassignée' => $mr->forceFill(['assigned_to' => $this->providerFor($agence)->id])->save(),
            'transféré' => $bien->forceFill(['agency_id' => Agency::factory()->create()->id])->save(),
            'supprimé' => $bien->delete(),
        };
        $this->assertLienSansProjection($jeton, $lien);

        match ($perte) {
            'réassignée' => $mr->forceFill(['assigned_to' => $prestataire->id])->save(),
            'transféré' => $bien->forceFill(['agency_id' => $agence->id])->save(),
            'supprimé' => $bien->restore(),
        };
        $mr->fresh()->forceFill(['status' => MaintenanceStatus::Assigned])->save();
        $this->getJson("/api/a/{$jeton}")->assertOk()->assertJsonPath('data.state', 'open')->assertJsonPath('data.object.title', 'Fuite sous l\'évier');
    }

    /** @return array<string, array{0: string, 1: MaintenanceStatus}> */
    public static function droitsPerdusSurUneIntervention(): array
    {
        return [
            'réassignée' => ['réassignée', MaintenanceStatus::Assigned],
            'réassignée, puis annulée' => ['réassignée', MaintenanceStatus::Cancelled],
            'bien passé à une autre agence' => ['transféré', MaintenanceStatus::Assigned],
            'bien supprimé' => ['supprimé', MaintenanceStatus::Assigned],
            'bien supprimé, travail rendu' => ['supprimé', MaintenanceStatus::Completed],
        ];
    }

    public function test_un_lien_ne_s_emet_que_pour_un_geste_et_un_objet_du_registre(): void
    {
        $this->expectException(\LogicException::class);
        ['mr' => $mr, 'provider' => $prestataire] = $this->maintenanceScenario(MaintenanceStatus::Assigned);

        app(LiensDAction::class)->emettre($prestataire, 'property_visit.confirm', $mr);
    }

    public function test_le_numero_du_lien_s_efface_90_jours_apres_l_expiration(): void
    {
        [, $ancien] = $this->lien($this->bailleur, 'property_visit.confirm', $this->visiteAConfirmer(), '+221770000001');
        [, $recent] = $this->lien($this->bailleur, 'property_visit.confirm', $this->visiteAConfirmer(['scheduled_at' => $this->creneau(5)]), '+221770000002');
        $ancien->forceFill(['expires_at' => now()->subDays(91)])->save();
        $recent->forceFill(['expires_at' => now()->subDays(89)])->save();

        $this->artisan('pont:effacer-numeros')->assertSuccessful();

        $this->assertNull(DB::table('action_links')->where('id', $ancien->id)->value('phone'));
        $this->assertSame('+221770000002', DB::table('action_links')->where('id', $recent->id)->value('phone'));
    }

    public function test_un_objet_supprime_rend_le_lien_mort_sans_rien_dire(): void
    {
        $visite = $this->visiteAConfirmer();
        [$jeton] = $this->lien($this->bailleur, 'property_visit.confirm', $visite);
        $visite->delete();

        $this->getJson("/api/a/{$jeton}")->assertStatus(410)->assertExactJson([
            'code' => 'action_link.revoked',
            'message' => __('errors.action_link.revoked'),
        ]);
        $this->assertSame(1, ActionLink::query()->count());
    }

    /** TCK-4059 (P359.01) — un passage déjà passé : la page le dit, et le geste refusé garde le lien. */
    public function test_le_lien_d_une_intervention_dont_le_passage_est_passe_le_dit(): void
    {
        ['mr' => $mr, 'provider' => $prestataire] = $this->maintenanceScenario(MaintenanceStatus::Assigned, ['scheduled_at' => self::dansJours(1)]);
        [$jeton] = $this->lien($prestataire, 'maintenance_request.accept', $mr);
        $this->travel(3)->days();

        $this->getJson("/api/a/{$jeton}")->assertOk()->assertJsonPath('data.state', 'time_passed');
        $this->postJson("/api/a/{$jeton}")->assertStatus(422)->assertJsonPath('code', 'maintenance.slot_passed');

        // L'agence repousse le passage : le même lien ressert.
        $mr->forceFill(['scheduled_at' => now()->addDays(2)])->save();
        $this->postJson("/api/a/{$jeton}")->assertOk();
    }

    /** P367.05 — confirmer engage l'heure LUE : déplacée entre-temps, le lien et la fiche refusent, puis l'heure relue passe. */
    public function test_une_visite_deplacee_depuis_la_lecture_ne_se_confirme_pas(): void
    {
        $visite = $this->visiteAConfirmer();
        [$jeton, $lien] = $this->lien($this->bailleur, 'property_visit.confirm', $visite);
        $lue = $this->getJson("/api/a/{$jeton}")->assertOk()->json('data.object.scheduled_at');
        $visite->forceFill(['scheduled_at' => $this->creneau(5)])->save();

        $this->postJson("/api/a/{$jeton}", ['expected_scheduled_at' => $lue])
            ->assertStatus(409)->assertJsonPath('code', 'visit.schedule_changed_since_read');
        $this->assertNull($lien->fresh()->used_at);

        Sanctum::actingAs($this->bailleur);
        $this->postJson("/api/property-visits/{$visite->id}/confirm", ['expected_scheduled_at' => $lue])->assertStatus(409);
        $this->assertSame(VisitStatus::Scheduled, $visite->fresh()->status);

        $this->postJson("/api/property-visits/{$visite->id}/confirm", ['expected_scheduled_at' => $visite->fresh()->scheduled_at->toIso8601String()])->assertOk();
    }

    /** P367.06 — « J'accepte » dans l'application refuse aussi une date changée, sans rien écrire. */
    public function test_accepter_dans_l_application_une_date_changee_est_refuse(): void
    {
        ['mr' => $mr, 'provider' => $prestataire] = $this->maintenanceScenario(MaintenanceStatus::Assigned, ['scheduled_at' => self::dansJours(5)]);
        Sanctum::actingAs($prestataire);

        foreach ([null, self::dansJours(2)?->toIso8601String()] as $lue) {
            $this->postJson("/api/maintenance-requests/{$mr->id}/accept", ['expected_scheduled_at' => $lue])
                ->assertStatus(409)->assertJsonPath('code', 'maintenance.schedule_changed_since_read');
        }
        $this->assertNull($mr->fresh()->accepted_at);
        $this->postJson("/api/maintenance-requests/{$mr->id}/accept", ['expected_scheduled_at' => self::dansJours(5)?->toIso8601String()])->assertOk();
    }
}
