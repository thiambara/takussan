<?php

namespace Tests\Feature\Admin\Platform;

use App\Domain\Notifications\NotificationCode;
use App\Exceptions\ApiError;
use App\Models\Enums\ImpersonationEndReason;
use App\Models\Enums\PlatformProfileLevel;
use App\Models\ImpersonationSession;
use App\Models\User;
use App\Notifications\CodedNotification;
use App\Services\Admin\ImpersonationService;
use App\Services\Auth\SuperAdminCooptationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Spatie\Activitylog\Models\Activity;
use Tests\Support\EnvoisParCode;
use Tests\Support\OperateursPlateforme;
use Tests\TestCase;

/**
 * TCK-3081 (ADR-0047, amendement du 2026-12-03) — « Changer de niveau » d'un opérateur actif, en place.
 * Chaque garde est éprouvée par ablation (rapport du ticket).
 */
class ChangePlatformOperatorLevelTest extends TestCase
{
    use EnvoisParCode;
    use OperateursPlateforme;
    use RefreshDatabase;

    private const MOTIF = 'Ticket 4833 : reprend les décisions de modération.';

    public function test_un_support_devient_super_admin_sur_le_meme_profil_sans_perdre_ses_jetons(): void
    {
        Notification::fake();
        $coopteur = $this->operateur(PlatformProfileLevel::SuperAdmin);
        $support = $this->operateur(PlatformProfileLevel::Support);
        $support->platformProfile->forceFill(['granted_by_id' => $coopteur->id, 'granted_at' => now()->subMonth()])->save();
        $profilAvant = $support->platformProfile->fresh();
        $support->createToken('console');
        $acteur = $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);

        $this->postJson("/api/admin/super-admins/{$support->id}/level", ['level' => 'super_admin', 'reason' => self::MOTIF])
            ->assertOk()
            ->assertJsonPath('data.user_id', $support->id)
            ->assertJsonPath('data.level', 'super_admin');

        $profil = $support->platformProfile()->sole();
        $this->assertSame($profilAvant->id, $profil->id);
        $this->assertSame(PlatformProfileLevel::SuperAdmin, $profil->level);
        $this->assertNull($profil->revoked_at);
        $this->assertSame($coopteur->id, (int) $profil->granted_by_id);
        $this->assertTrue($profilAvant->granted_at->equalTo($profil->granted_at));
        $this->assertSame(1, $support->tokens()->count());

        $activite = Activity::query()->where('event', 'super_admin_operator_level_changed')->sole();
        $this->assertSame($acteur->id, (int) $activite->causer_id);
        $this->assertSame($support->id, (int) $activite->subject_id);
        $this->assertEquals(['from' => 'support', 'to' => 'super_admin', 'reason' => self::MOTIF], $activite->properties->only(['from', 'to', 'reason'])->all());

        Notification::assertSentTo($coopteur, CodedNotification::class, self::deCode(NotificationCode::PlatformOperatorLevelChanged));
        Notification::assertNotSentTo($acteur, CodedNotification::class, self::deCode(NotificationCode::PlatformOperatorLevelChanged));
    }

    public function test_sans_step_up_recent_rien_ne_s_ecrit(): void
    {
        $support = $this->operateur(PlatformProfileLevel::Support);
        $this->operateur(PlatformProfileLevel::SuperAdmin);
        $acteur = $this->operateur(PlatformProfileLevel::SuperAdmin);
        // Jeton passé par le second facteur à l'ouverture (la console l'admet), mais il y a une heure : pas de
        // step-up récent.
        $jeton = $acteur->createToken('console')->accessToken;
        $jeton->forceFill(['two_factor_verified_at' => now()->subHour()])->save();
        $this->actingAs($acteur->withAccessToken($jeton), 'sanctum');

        $this->postJson("/api/admin/super-admins/{$support->id}/level", ['level' => 'super_admin', 'reason' => self::MOTIF])
            ->assertForbidden()
            ->assertJsonPath('code', 'two_factor_step_up_required');

        $this->assertSame(PlatformProfileLevel::Support, $support->platformProfile()->sole()->level);
        $this->assertFalse(Activity::query()->where('event', 'super_admin_operator_level_changed')->exists());
    }

    public function test_changer_son_propre_niveau_est_refuse(): void
    {
        $this->operateur(PlatformProfileLevel::SuperAdmin);
        $acteur = $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);

        $this->postJson("/api/admin/super-admins/{$acteur->id}/level", ['level' => 'support', 'reason' => self::MOTIF])
            ->assertStatus(422)
            ->assertJsonPath('code', 'platform.operator_self_level');
        $this->assertSame(PlatformProfileLevel::SuperAdmin, $acteur->platformProfile()->sole()->level);
    }

    public function test_le_meme_niveau_est_refuse(): void
    {
        $support = $this->operateur(PlatformProfileLevel::Support);
        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);

        $this->postJson("/api/admin/super-admins/{$support->id}/level", ['level' => 'support', 'reason' => self::MOTIF])
            ->assertStatus(422)
            ->assertJsonPath('code', 'platform.operator_level_unchanged');
        $this->assertFalse(Activity::query()->where('event', 'super_admin_operator_level_changed')->exists());
    }

    /**
     * AC5 — deux descentes concurrentes des deux derniers `super_admin` : A descend B, B (déjà passé par le
     * middleware) tente de descendre A. Le verrou les range ; la seconde relit et ne trouve plus qu'une ligne.
     */
    public function test_le_dernier_super_admin_actif_ne_descend_pas(): void
    {
        $b = $this->operateur(PlatformProfileLevel::SuperAdmin);
        $a = $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);

        $this->postJson("/api/admin/super-admins/{$b->id}/level", ['level' => 'support', 'reason' => self::MOTIF])->assertOk();

        try {
            app(SuperAdminCooptationService::class)->changeLevel($b, $a, PlatformProfileLevel::Support, self::MOTIF);
            $this->fail('Le dernier super_admin actif a été descendu.');
        } catch (ApiError $refus) {
            $this->assertSame(422, $refus->getStatusCode());
            $this->assertSame('platform.last_super_admin', $refus->errorCode);
        }
        $this->assertSame(PlatformProfileLevel::SuperAdmin, $a->platformProfile()->sole()->level);
    }

    /** Un acteur retiré entre le middleware et le verrou ne change plus aucun niveau, même celui d'un `support`. */
    public function test_un_acteur_retire_entre_temps_ne_change_rien(): void
    {
        $this->operateur(PlatformProfileLevel::SuperAdmin);
        $support = $this->operateur(PlatformProfileLevel::Support);
        $acteur = $this->operateur(PlatformProfileLevel::SuperAdmin);
        $acteur->platformProfile->forceFill(['revoked_at' => now()])->save();

        try {
            app(SuperAdminCooptationService::class)->changeLevel($acteur, $support, PlatformProfileLevel::SuperAdmin, self::MOTIF);
            $this->fail('Un acteur retiré a changé un niveau.');
        } catch (ApiError $refus) {
            $this->assertSame(403, $refus->getStatusCode());
            $this->assertSame('platform.ability_missing', $refus->errorCode);
        }
        $this->assertSame(PlatformProfileLevel::Support, $support->platformProfile()->sole()->level);
    }

    public function test_un_support_n_appelle_pas_la_route(): void
    {
        $cible = $this->operateur(PlatformProfileLevel::Viewer);
        $this->operateur(PlatformProfileLevel::SuperAdmin);
        $this->agirEnOperateur(PlatformProfileLevel::Support);

        // Refusé à l'entrée : la route ne déclare aucun geste (ADR-0047 § 2), donc `super_admin` seul.
        $this->postJson("/api/admin/super-admins/{$cible->id}/level", ['level' => 'support', 'reason' => self::MOTIF])
            ->assertForbidden()
            ->assertJsonPath('code', 'auth.super_admin_required');
        $this->assertSame(PlatformProfileLevel::Viewer, $cible->platformProfile()->sole()->level);
    }

    public function test_une_cible_non_operatrice_ou_retiree_rend_404(): void
    {
        $client = User::factory()->create();
        $retire = $this->operateur(PlatformProfileLevel::Support);
        $retire->platformProfile->forceFill(['revoked_at' => now()])->save();
        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);

        foreach ([$client, $retire] as $cible) {
            $this->postJson("/api/admin/super-admins/{$cible->id}/level", ['level' => 'super_admin', 'reason' => self::MOTIF])
                ->assertNotFound()
                ->assertJsonPath('code', 'platform.operator_not_found');
        }
        $this->assertFalse($client->fresh()->hasActivePlatformProfile());
        $this->assertFalse($retire->fresh()->hasActivePlatformProfile());
    }

    public function test_le_motif_est_exige(): void
    {
        $support = $this->operateur(PlatformProfileLevel::Support);
        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);

        $this->postJson("/api/admin/super-admins/{$support->id}/level", ['level' => 'super_admin', 'reason' => 'ok'])
            ->assertStatus(422);
        $this->postJson("/api/admin/super-admins/{$support->id}/level", ['level' => 'roi', 'reason' => self::MOTIF])
            ->assertStatus(422);
    }

    /** AC6 — descendu, ses impersonations se ferment, la cible est prévenue, et l'effacement lui est refusé. */
    public function test_un_super_admin_descendu_perd_ses_impersonations_et_ses_gestes(): void
    {
        Notification::fake();
        $descendu = $this->operateur(PlatformProfileLevel::SuperAdmin);
        $cible = User::factory()->create();
        $ouverte = app(ImpersonationService::class)->start($descendu, $cible, 'Ticket 4833, vérifier son tableau de bord.');
        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);

        $this->postJson("/api/admin/super-admins/{$descendu->id}/level", ['level' => 'support', 'reason' => self::MOTIF])->assertOk();

        $session = ImpersonationSession::query()->findOrFail($ouverte['session']->id);
        $this->assertNotNull($session->ended_at);
        $this->assertSame(ImpersonationEndReason::OperatorLevelChanged, $session->end_reason);
        Notification::assertSentTo($cible, CodedNotification::class, self::deCode(NotificationCode::ImpersonationEnded));

        $this->app['auth']->forgetGuards();
        $this->actingAsWithStepUp($descendu->fresh());
        $this->postJson("/api/admin/users/{$cible->id}/erase", ['reason' => self::MOTIF])->assertForbidden();
    }

    public function test_l_index_sert_le_coopteur_l_instant_et_la_ligne_de_l_appelant(): void
    {
        $coopteur = $this->operateur(PlatformProfileLevel::SuperAdmin, ['first_name' => 'Awa', 'last_name' => 'Sarr']);
        $support = $this->operateur(PlatformProfileLevel::Support);
        $support->platformProfile->forceFill(['granted_by_id' => $coopteur->id])->save();
        $acteur = $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);

        $lignes = collect($this->getJson('/api/admin/super-admins')->assertOk()->json('data.super_admins'))->keyBy('id');

        $this->assertSame(['id' => $coopteur->id, 'name' => 'Awa Sarr'], $lignes[$support->id]['granted_by']);
        $this->assertNotNull($lignes[$support->id]['granted_at']);
        $this->assertFalse($lignes[$support->id]['is_self']);
        $this->assertTrue($lignes[$acteur->id]['is_self']);
        $this->assertNull($lignes[$coopteur->id]['granted_by']);
    }
}
