<?php

namespace Tests\Feature\Maintenance;

use App\Models\AppNotification;
use App\Models\Enums\MaintenanceStatus;
use App\Models\User;
use App\Services\Agency\AgentHandoverService;
use App\Services\Model\MaintenanceRequestService;
use Carbon\CarbonInterface;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\ApiTestCase;
use Tests\Support\MaintenanceActors;

/**
 * TCK-2012 (P184.01) — un passage fixé ou déplacé par le `PATCH` est annoncé à toutes les parties,
 * sauf à l'auteur, par un seul code : `maintenance.schedule_changed`.
 *
 * Avant : `scheduled_at` s'écrivait par `fill()->save()`, et seul un changement d'assigné émettait
 * un événement. Le bloc d'assignation renvoie toujours le même prestataire avec l'heure : changer
 * la seule heure n'annonçait rien, ni au locataire ni au prestataire.
 *
 * TCK-3749 (P321.05) — sans prestataire, le passage prévu tombe : `scheduled_at` est vidé, l'ancienne date reste au
 * journal, et le demandeur l'apprend si elle était à venir (`maintenance.schedule_dropped`).
 */
class MaintenanceScheduleChangedNotificationTest extends ApiTestCase
{
    use MaintenanceActors, RefreshDatabase;

    private const CODE = 'maintenance.schedule_changed';

    private const DROPPED = 'maintenance.schedule_dropped';

    public function test_le_bailleur_qui_fixe_puis_deplace_l_heure_previent_le_locataire_et_le_prestataire(): void
    {
        ['mr' => $mr, 'landlord' => $landlord, 'tenant' => $tenant, 'provider' => $provider] = $this->maintenanceScenario(MaintenanceStatus::Assigned, [
            'accepted_at' => now(),
            'scheduled_at' => null,
        ]);

        Sanctum::actingAs($landlord);
        $this->patchJson("/api/maintenance-requests/{$mr->id}", [
            'assigned_to' => $provider->id,
            'scheduled_at' => now()->addDays(3)->setTime(9, 0)->toIso8601String(),
        ])->assertOk();
        $this->patchJson("/api/maintenance-requests/{$mr->id}", [
            'assigned_to' => $provider->id,
            'scheduled_at' => now()->addDays(5)->setTime(14, 0)->toIso8601String(),
        ])->assertOk();

        $this->assertSame(2, $this->avis($tenant));
        $this->assertSame(2, $this->avis($provider));
        $this->assertSame(0, $this->avis($landlord));

        $dernier = AppNotification::query()->where('user_id', $tenant->id)->where('code', self::CODE)->latest('id')->first();
        $this->assertSame($mr->refresh()->scheduled_at->toIso8601String(), $dernier->params['scheduled_at']);
    }

    public function test_le_prestataire_qui_fixe_l_heure_previent_le_locataire_et_le_bailleur(): void
    {
        ['mr' => $mr, 'landlord' => $landlord, 'tenant' => $tenant, 'provider' => $provider] = $this->maintenanceScenario(MaintenanceStatus::Assigned, [
            'accepted_at' => now(),
            'scheduled_at' => null,
        ]);

        Sanctum::actingAs($provider);
        $this->patchJson("/api/maintenance-requests/{$mr->id}", [
            'scheduled_at' => now()->addDays(7)->setTime(10, 0)->toIso8601String(),
        ])->assertOk();

        $this->assertSame(1, $this->avis($tenant));
        $this->assertSame(1, $this->avis($landlord));
        $this->assertSame(0, $this->avis($provider));
    }

    /** Témoin : la même heure renvoyée, ou un autre champ seul, n'annonce rien. */
    public function test_sans_changement_d_heure_aucun_avis(): void
    {
        $heure = now()->addDays(3)->setTime(9, 0)->startOfMinute();
        ['mr' => $mr, 'landlord' => $landlord, 'tenant' => $tenant, 'provider' => $provider] = $this->maintenanceScenario(MaintenanceStatus::Assigned, [
            'accepted_at' => now(),
            'scheduled_at' => $heure,
        ]);

        Sanctum::actingAs($landlord);
        $this->patchJson("/api/maintenance-requests/{$mr->id}", [
            'assigned_to' => $provider->id,
            'scheduled_at' => $heure->toIso8601String(),
        ])->assertOk();
        $this->patchJson("/api/maintenance-requests/{$mr->id}", ['priority' => 'urgent'])->assertOk();

        $this->assertSame(0, AppNotification::query()->where('code', self::CODE)->count());
    }

    /** Une heure retirée n'est pas un passage prévu : rien n'est annoncé. */
    public function test_une_heure_retiree_n_annonce_rien(): void
    {
        ['mr' => $mr, 'landlord' => $landlord] = $this->maintenanceScenario(MaintenanceStatus::Assigned, [
            'accepted_at' => now(),
            'scheduled_at' => now()->addDays(3),
        ]);

        Sanctum::actingAs($landlord);
        $this->patchJson("/api/maintenance-requests/{$mr->id}", ['scheduled_at' => null])->assertOk();

        $this->assertSame(0, AppNotification::query()->where('code', self::CODE)->count());
    }

    /** La décision : le SMS porte l'heure, dans les trois langues. */
    public function test_le_sms_porte_l_heure(): void
    {
        foreach (['fr', 'en', 'wo'] as $locale) {
            $sms = trans('notifications.codes.maintenance.schedule_changed.sms', [], $locale);
            $this->assertIsString($sms);
            $this->assertStringContainsString(':scheduled_at', $sms, $locale);
            $this->assertStringContainsString(':request', $sms, $locale);
        }
    }

    /** Le prestataire refuse, ou l'agence le retire : le locataire apprend que le passage n'est plus assuré. */
    #[TestWith(['decline'])]
    #[TestWith(['retrait'])]
    public function test_sans_prestataire_le_passage_a_venir_tombe_et_le_demandeur_l_apprend(string $geste): void
    {
        $s = $this->passagePrevu(now()->addDays(2)->startOfMinute());
        $ancienne = $s['mr']->scheduled_at->toIso8601String();

        $this->sansPrestataire($geste, $s);

        $this->assertNull($s['mr']->refresh()->assigned_to);
        $this->assertNull($s['mr']->scheduled_at);
        $avis = AppNotification::query()->where('code', self::DROPPED)->get();
        $this->assertSame([$s['tenant']->id], $avis->pluck('user_id')->all());
        $this->assertSame(['request' => $s['mr']->title, 'scheduled_at' => $ancienne], collect($avis[0]->params)->sortKeys()->all());
        $this->assertStringNotContainsString('MOTIF-SECRET', $avis->toJson());

        // Le journal de la fiche, que lit le personnel, garde la date retirée.
        Sanctum::actingAs($s['agent']);
        $entree = collect($this->getJson("/api/maintenance-requests/{$s['mr']->id}/journal")->assertOk()->json('data'))->last();
        $this->assertSame($ancienne, $entree['previous_scheduled_at']);
    }

    #[TestWith(['decline', true])]
    #[TestWith(['decline', false])]
    #[TestWith(['retrait', true])]
    #[TestWith(['retrait', false])]
    public function test_sans_passage_a_venir_le_demandeur_n_apprend_rien(string $geste, bool $passe): void
    {
        $s = $this->passagePrevu($passe ? now()->subDay() : null);

        $this->sansPrestataire($geste, $s);

        $this->assertNull($s['mr']->refresh()->scheduled_at);
        $this->assertSame(0, AppNotification::query()->where('code', self::DROPPED)->count());
    }

    /** La fin d'une collaboration retire le prestataire sans remplaçant : même règle. */
    public function test_la_fin_de_collaboration_fait_tomber_le_passage(): void
    {
        $s = $this->passagePrevu(now()->addDays(2));

        app(MaintenanceRequestService::class)->unassignProviderFromAgency($s['provider'], $s['agency']->id, $s['agent']);

        $this->assertNull($s['mr']->refresh()->scheduled_at);
        $this->assertSame([$s['tenant']->id], AppNotification::query()->where('code', self::DROPPED)->pluck('user_id')->all());
    }

    public function test_une_reassignation_directe_garde_la_date(): void
    {
        $date = now()->addDays(2)->startOfMinute();
        $s = $this->passagePrevu($date);

        Sanctum::actingAs($s['agent']);
        $this->patchJson("/api/maintenance-requests/{$s['mr']->id}", ['assigned_to' => $this->providerFor($s['agency'])->id])->assertOk();

        $this->assertTrue($date->equalTo($s['mr']->refresh()->scheduled_at));
        $this->assertSame(0, AppNotification::query()->where('code', self::DROPPED)->count());
    }

    /** TCK-4052 (P354.03) — un passage dépassé ne se transmet pas : vidé, gardé au journal, et jamais annoncé au locataire. */
    #[TestWith(['patch'])]
    #[TestWith(['fiche'])]
    #[TestWith(['passation'])]
    public function test_changer_de_prestataire_vide_un_passage_depasse(string $voie): void
    {
        $s = $this->passagePrevu(now()->subDays(4)->startOfMinute());
        $ancienne = $s['mr']->scheduled_at->toIso8601String();
        $suivant = $this->providerFor($s['agency']);

        $this->remplacer($voie, $s, $suivant);

        $this->assertSame($suivant->id, $s['mr']->refresh()->assigned_to);
        $this->assertNull($s['mr']->scheduled_at);
        $this->assertSame(
            ['maintenance.step_assigned'],
            AppNotification::query()->where('user_id', $s['tenant']->id)->pluck('code')->map(fn ($c) => $c instanceof \BackedEnum ? $c->value : $c)->all(),
        );
        Sanctum::actingAs($s['agent']);
        $entree = collect($this->getJson("/api/maintenance-requests/{$s['mr']->id}/journal")->assertOk()->json('data'))->last();
        $this->assertSame($ancienne, $entree['previous_scheduled_at']);
        $this->assertNull($this->getJson("/api/maintenance-requests/{$s['mr']->id}")->assertOk()->json('data.slot_overdue_days'));
    }

    #[TestWith(['patch'])]
    #[TestWith(['fiche'])]
    #[TestWith(['passation'])]
    public function test_changer_de_prestataire_garde_et_date_un_passage_a_venir(string $voie): void
    {
        $date = now()->addDays(2)->startOfMinute();
        $s = $this->passagePrevu($date);

        $this->remplacer($voie, $s, $this->providerFor($s['agency']));

        $this->assertTrue($date->equalTo($s['mr']->refresh()->scheduled_at));
        $avis = AppNotification::query()->where('user_id', $s['tenant']->id)->where('code', 'maintenance.step_assigned_scheduled')->sole();
        $this->assertSame($date->toIso8601String(), $avis->params['scheduled_at']);
    }

    public function test_le_meme_prestataire_garde_son_passage_depasse(): void
    {
        $date = now()->subDays(4)->startOfMinute();
        $s = $this->passagePrevu($date);

        Sanctum::actingAs($s['agent']);
        $this->patchJson("/api/maintenance-requests/{$s['mr']->id}", ['assigned_to' => $s['provider']->id])->assertOk();

        $this->assertTrue($date->equalTo($s['mr']->refresh()->scheduled_at));
    }

    /** L'avis d'étape au locataire ne date qu'un passage à venir : les travaux qui commencent après l'heure prévue. */
    public function test_l_avis_d_etape_ne_date_pas_un_passage_depasse(): void
    {
        $s = $this->passagePrevu(now()->subHour());

        app(MaintenanceRequestService::class)->transition($s['mr'], MaintenanceStatus::InProgress, $s['provider']);

        $this->assertSame(1, AppNotification::query()->where('user_id', $s['tenant']->id)->where('code', 'maintenance.step_in_progress')->count());
    }

    /** Le retrait qui fixe une AUTRE date dans le même envoi garde celle-ci ; l'ancienne renvoyée telle quelle, non. */
    public function test_le_retrait_garde_la_date_neuve_du_meme_envoi(): void
    {
        $s = $this->passagePrevu(now()->addDays(2)->startOfMinute());
        $neuve = now()->addDays(4)->startOfMinute();

        Sanctum::actingAs($s['agent']);
        $this->patchJson("/api/maintenance-requests/{$s['mr']->id}", ['assigned_to' => null, 'scheduled_at' => $neuve->toIso8601String()])->assertOk();

        $this->assertTrue($neuve->equalTo($s['mr']->refresh()->scheduled_at));
        $this->assertSame(0, AppNotification::query()->where('code', self::DROPPED)->count());
    }

    /** @return array<string, mixed> le scénario, une demande assignée non acceptée, et un agent de l'agence */
    private function passagePrevu(?CarbonInterface $date): array
    {
        $s = $this->maintenanceScenario(MaintenanceStatus::Assigned, ['scheduled_at' => $date]);

        return [...$s, 'agent' => $this->agentOf($s['agency'])];
    }

    /** @param array<string, mixed> $s */
    private function remplacer(string $voie, array $s, User $suivant): void
    {
        if ($voie === 'passation') {
            app(AgentHandoverService::class)->transfer($s['agency'], $s['provider'], ['maintenance' => $suivant], $s['agent']);

            return;
        }
        Sanctum::actingAs($s['agent']);
        // Le bloc d'assignation peut renvoyer l'heure lue avec le remplaçant : ce n'est pas une date neuve.
        $heure = $voie === 'fiche' ? ['scheduled_at' => $s['mr']->scheduled_at->toIso8601String()] : [];
        $this->patchJson("/api/maintenance-requests/{$s['mr']->id}", ['assigned_to' => $suivant->id, ...$heure])->assertOk();
    }

    /** @param array<string, mixed> $s */
    private function sansPrestataire(string $geste, array $s): void
    {
        if ($geste === 'decline') {
            Sanctum::actingAs($s['provider']);
            $this->postJson("/api/maintenance-requests/{$s['mr']->id}/decline", ['reason' => 'MOTIF-SECRET'])->assertOk();

            return;
        }
        Sanctum::actingAs($s['agent']);
        // Le bloc d'assignation renvoie l'heure avec le prestataire : la même heure n'est pas une date neuve.
        $this->patchJson("/api/maintenance-requests/{$s['mr']->id}", ['assigned_to' => null, 'scheduled_at' => $s['mr']->scheduled_at?->toIso8601String()])->assertOk();
    }

    private function avis(User $user): int
    {
        return AppNotification::query()->where('user_id', $user->id)->where('code', self::CODE)->count();
    }
}
