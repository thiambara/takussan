<?php

namespace Tests\Feature\Admin\Platform;

use App\Domain\Notifications\NotificationCode;
use App\Models\AccountDeletionRequest;
use App\Models\Agency;
use App\Models\Booking;
use App\Models\Enums\AccountDeletionOrigin;
use App\Models\Enums\AgencyKind;
use App\Models\Enums\AgencyStatus;
use App\Models\Enums\InvoiceStatus;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\PaymentStatus;
use App\Models\Enums\PlatformProfileLevel;
use App\Models\Enums\PrivacyRequestStatus;
use App\Models\Enums\PrivacyRequestType;
use App\Models\Enums\UserStatus;
use App\Models\Invoice;
use App\Models\Lease;
use App\Models\PrivacyRequest;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\PlatformProfile;
use App\Models\User;
use App\Notifications\AccountDeletionReminderNotification;
use App\Notifications\AccountDeletionRequestedNotification;
use App\Notifications\CodedNotification;
use App\Services\Account\AccountDeletionService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Spatie\Activitylog\Models\Activity;
use Tests\Concerns\BuildsMoneyOut;
use Tests\Support\EnvoisParCode;
use Tests\Support\OperateursPlateforme;
use Tests\TestCase;

/**
 * TCK-600 — AC6 et AC7 : bloquer, réactiver et effacer un compte depuis la console.
 */
class AdminUserLifecycleTest extends TestCase
{
    use BuildsMoneyOut;
    use EnvoisParCode;
    use OperateursPlateforme;
    use RefreshDatabase;

    private const MOTIF = 'Fraude signalée par trois agences, dossier 2026-114.';

    /** AC6. */
    public function test_un_compte_bloque_par_la_console_ne_s_authentifie_plus_puis_revient_apres_reactivation(): void
    {
        Notification::fake();
        $compte = User::factory()->create(['email' => 'fatou@example.com']);
        $avant = $compte->createToken('mobile')->plainTextToken;
        $operateur = $this->agirEnOperateur(PlatformProfileLevel::Support);

        $this->postJson("/api/admin/users/{$compte->id}/block", ['reason' => self::MOTIF])
            ->assertOk()
            ->assertJsonPath('data.status', 'blocked');

        $activite = Activity::query()->where('event', 'super_admin_user_blocked')->sole();
        $this->assertSame($operateur->id, (int) $activite->causer_id);
        $this->assertSame(self::MOTIF, $activite->properties['reason']);
        Notification::assertSentTo($compte, CodedNotification::class, self::deCode(NotificationCode::AccountBlocked));

        $apres = $compte->fresh()->createToken('nouveau')->plainTextToken;
        foreach ([$avant, $apres] as $jeton) {
            $this->app['auth']->forgetGuards();
            $this->withToken($jeton)->getJson('/api/auth/me')->assertUnauthorized();
        }

        $this->app['auth']->forgetGuards();
        $this->agirEnOperateur(PlatformProfileLevel::Support);
        $this->postJson("/api/admin/users/{$compte->id}/reactivate", ['reason' => 'Levée après enquête.'])
            ->assertOk()
            ->assertJsonPath('data.status', 'active');
        Notification::assertSentTo($compte, CodedNotification::class, self::deCode(NotificationCode::AccountReactivated));

        $this->app['auth']->forgetGuards();
        $jeton = $this->postJson('/api/auth/login', ['email' => 'fatou@example.com', 'password' => 'password'])
            ->assertOk()
            ->json('token');
        $this->app['auth']->forgetGuards();
        $this->withToken($jeton)->getJson('/api/auth/me')->assertOk();
    }

    public function test_le_motif_est_requis_et_un_viewer_ne_bloque_pas(): void
    {
        $compte = User::factory()->create();
        $this->agirEnOperateur(PlatformProfileLevel::Support);
        $this->postJson("/api/admin/users/{$compte->id}/block")->assertStatus(422);

        $this->agirEnOperateur(PlatformProfileLevel::Viewer);
        $this->postJson("/api/admin/users/{$compte->id}/block", ['reason' => self::MOTIF])->assertForbidden();

        $this->assertSame(UserStatus::Active, $compte->fresh()->status);
    }

    /** Bloquer un opérateur contournerait la garde du retrait (dernier `super_admin`). */
    public function test_on_ne_bloque_ni_soi_ni_un_operateur_et_on_ne_reactive_qu_un_compte_bloque(): void
    {
        $pair = $this->operateur(PlatformProfileLevel::SuperAdmin);
        $acteur = $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);

        $this->postJson("/api/admin/users/{$acteur->id}/block", ['reason' => self::MOTIF])
            ->assertStatus(422)->assertJsonPath('code', 'user.cannot_block_self');
        $this->postJson("/api/admin/users/{$pair->id}/block", ['reason' => self::MOTIF])
            ->assertStatus(422)->assertJsonPath('code', 'platform.revoke_operator_first');
        $this->assertSame(UserStatus::Active, $pair->fresh()->status);

        $this->postJson('/api/admin/users/'.User::factory()->create()->id.'/reactivate', ['reason' => 'Rien.'])
            ->assertStatus(422)->assertJsonPath('code', 'user.not_blocked');
    }

    /** AC7 — un bailleur d'un bail actif : 422 qui liste le bail, rien n'est planifié. */
    public function test_effacer_un_bailleur_sous_bail_actif_est_refuse_avec_le_bail(): void
    {
        $bail = Lease::factory()->create(['status' => LeaseStatus::Active]);
        $bailleur = User::query()->findOrFail($bail->landlord_id);
        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);

        $reponse = $this->postJson("/api/admin/users/{$bailleur->id}/erase", ['reason' => self::MOTIF])
            ->assertStatus(422)
            ->assertJsonPath('code', 'account_deletion.has_obligations');

        $this->assertContains($bail->id, collect($reponse->json('obligations'))->where('type', 'lease')->pluck('id')->all());
        $this->assertSame(0, AccountDeletionRequest::query()->count());
    }

    /** AC7 — sans obligation : demande planifiée au délai de grâce, causée par l'opérateur, puis exécutée. */
    public function test_effacer_planifie_au_delai_de_grace_puis_l_execution_efface(): void
    {
        Notification::fake();
        $compte = User::factory()->create(['username' => 'moussa-sarr', 'two_factor_secret' => self::TEST_TWO_FACTOR_SECRET]);
        $compte->createToken('mobile');
        $operateur = $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);

        $this->postJson("/api/admin/users/{$compte->id}/erase", ['reason' => self::MOTIF])
            ->assertStatus(202)
            ->assertJsonPath('data.user_id', $compte->id);

        $demande = AccountDeletionRequest::query()->where('user_id', $compte->id)->sole();
        $grace = app(AccountDeletionService::class)->graceDays();
        $this->assertSame($grace, (int) round($demande->requested_at->diffInDays($demande->scheduled_for)));
        $this->assertSame(self::MOTIF, $demande->reason);
        $this->assertSame(0, $compte->tokens()->count());

        $demandee = Activity::query()->where('event', 'account.deletion.requested')->sole();
        $this->assertSame($operateur->id, (int) $demandee->causer_id);
        $this->assertSame('operator', $demandee->properties['step_up']);
        $this->assertSame(self::MOTIF, Activity::query()->where('event', 'super_admin_user_erasure_requested')->sole()->properties['reason']);
        Notification::assertSentTo($compte, AccountDeletionRequestedNotification::class);

        app(AccountDeletionService::class)->executeDeletion($demande->fresh());

        $efface = User::withTrashed()->findOrFail($compte->id);
        $this->assertSame(UserStatus::Deleted, $efface->status);
        $this->assertNull($efface->username);
        $this->assertNull($efface->two_factor_secret);
    }

    /**
     * P313.02 (TCK-3725 ; ADR-0048, amendement du 2026-12-25, point 1) — bloqué, il ne pourrait pas nommer de successeur :
     * la plateforme l'efface sans cette obligation, et l'agence ferme avec lui.
     */
    public function test_effacer_le_seul_administrateur_bloque_ferme_son_agence(): void
    {
        Notification::fake();
        $agence = Agency::factory()->create(['kind' => AgencyKind::Standard, 'status' => AgencyStatus::Active]);
        $admin = User::factory()->create();
        AgencyAdminProfile::factory()->create(['user_id' => $admin->id, 'agency_id' => $agence->id]);
        User::factory()->withAgentProfile($agence)->create();
        $agence->forceFill(['primary_admin_id' => $admin->id])->save();
        $suppressions = app(AccountDeletionService::class);

        // Qui efface son propre compte garde l'obligation.
        $this->assertSame(['agency_admin_succession'], array_column($suppressions->collectOpenObligations($admin), 'type'));

        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);
        $this->postJson("/api/admin/users/{$admin->id}/block", ['reason' => self::MOTIF])->assertOk();
        $this->postJson("/api/admin/users/{$admin->id}/erase", ['reason' => self::MOTIF])->assertStatus(202);

        $this->assertSame(['open_leases' => 0, 'payments_due' => 0, 'payouts_due' => 0, 'open_bookings' => 0], $suppressions->obligationCounts($admin->fresh()), 'le registre de la console suit le refus');
        $this->assertSame(AgencyStatus::Active, $agence->fresh()->status);

        $suppressions->executeDeletion(AccountDeletionRequest::query()->where('user_id', $admin->id)->sole());

        $this->assertSame(UserStatus::Deleted, User::withTrashed()->findOrFail($admin->id)->status);
        $this->assertSame(AgencyStatus::Inactive, $agence->fresh()->status);
    }

    /**
     * TCK-3908 (P334.04) — l'effacement décidé par la plateforme le dit, n'entre pas au registre des droits, et sa
     * contestation prévient l'opérateur qui l'a décidé ; le journal garde l'origine et le motif.
     */
    public function test_un_effacement_decide_par_la_plateforme_le_dit_et_sa_contestation_previent_l_operateur(): void
    {
        Notification::fake();
        $compte = User::factory()->create(['first_name' => 'Moussa', 'last_name' => 'Sarr']);
        $autre = $this->operateur(PlatformProfileLevel::SuperAdmin);
        $operateur = $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);
        $this->postJson("/api/admin/users/{$compte->id}/erase", ['reason' => self::MOTIF])->assertStatus(202);

        $demande = AccountDeletionRequest::query()->where('user_id', $compte->id)->sole();
        $this->assertSame(AccountDeletionOrigin::Platform, $demande->origin);
        $this->assertSame($operateur->id, (int) $demande->decided_by_id);
        $this->assertSame(0, PrivacyRequest::query()->count());

        app()->setLocale('fr');
        $courriel = null;
        Notification::assertSentTo($compte, AccountDeletionRequestedNotification::class, function ($avis) use (&$courriel, $compte): bool {
            $courriel = $avis->toMail($compte);

            return true;
        });
        $texte = implode(' ', [$courriel->subject, ...$courriel->introLines, ...$courriel->outroLines]);
        $this->assertStringContainsString('Takussan a décidé de supprimer votre compte', $texte);
        $this->assertStringContainsString('Pour contester cette décision', $texte);
        $this->assertStringNotContainsString('votre demande', $texte);
        $this->assertStringNotContainsString('mot de passe', $texte);
        $rappel = (new AccountDeletionReminderNotification($demande))->toMail($compte);
        $this->assertStringNotContainsString("changez d'avis", implode(' ', $rappel->introLines));

        $this->app['auth']->forgetGuards();
        Sanctum::actingAs($compte);
        $this->getJson('/api/auth/me/deletion-request')->assertOk()->assertJsonPath('data.origin', 'platform');
        $this->deleteJson('/api/auth/me/deletion-request')->assertNoContent();

        $this->assertSame(0, AccountDeletionRequest::query()->count());
        Notification::assertSentTo($operateur, CodedNotification::class, self::deCode(NotificationCode::AccountDeletionContested));
        Notification::assertNotSentTo($autre, CodedNotification::class);
        $annulee = Activity::query()->where('event', 'account.deletion.cancelled')->sole();
        $this->assertSame('platform', $annulee->properties['origin']);
        $this->assertSame(self::MOTIF, $annulee->properties['reason']);
        $this->assertSame($operateur->id, $annulee->properties['decided_by_id']);
    }

    /** TCK-3908 — un opérateur retiré depuis ne reçoit plus le nom d'un compte : le journal garde la contestation. */
    public function test_un_operateur_retire_ne_recoit_pas_la_contestation(): void
    {
        Notification::fake();
        $compte = User::factory()->create();
        $operateur = $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);
        $this->postJson("/api/admin/users/{$compte->id}/erase", ['reason' => self::MOTIF])->assertStatus(202);
        PlatformProfile::query()->where('user_id', $operateur->id)->update(['revoked_at' => now()]);

        $this->app['auth']->forgetGuards();
        Sanctum::actingAs($compte);
        $this->deleteJson('/api/auth/me/deletion-request')->assertNoContent();

        Notification::assertNotSentTo($operateur->fresh(), CodedNotification::class);
        $this->assertSame(1, Activity::query()->where('event', 'account.deletion.cancelled')->count());
    }

    /**
     * TCK-3910 (P334.05) — la personne redemande l'effacement que la plateforme a fixé : même ligne, même échéance, même
     * motif, aucun courriel de plus ; sa demande s'inscrit une fois au registre, avec cette échéance.
     */
    public function test_la_demande_de_la_personne_ne_reecrit_pas_l_effacement_de_la_plateforme(): void
    {
        Notification::fake();
        $compte = User::factory()->create();
        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);
        $this->postJson("/api/admin/users/{$compte->id}/erase", ['reason' => self::MOTIF])->assertStatus(202);
        $demande = AccountDeletionRequest::query()->where('user_id', $compte->id)->sole();

        $this->travel(20)->days();
        $this->app['auth']->forgetGuards();
        Sanctum::actingAs($compte);
        foreach ([1, 2] as $_) {
            $this->postJson('/api/auth/me/deletion-request', ['password' => 'password', 'reason' => 'Je pars.'])
                ->assertStatus(202)
                ->assertJsonPath('data.id', $demande->id);
        }

        $this->assertEquals($demande->getAttributes(), AccountDeletionRequest::query()->sole()->getAttributes());
        Notification::assertSentToTimes($compte, AccountDeletionRequestedNotification::class, 1);
        $entree = PrivacyRequest::query()->sole();
        $this->assertSame(PrivacyRequestType::Erasure, $entree->type);
        $this->assertTrue($entree->received_at->isToday());
        $this->assertSame($demande->scheduled_for->timestamp, $entree->due_at->timestamp);

        $this->deleteJson('/api/auth/me/deletion-request')->assertNoContent();
        $this->assertSame(PrivacyRequestStatus::Withdrawn, $entree->fresh()->status);
    }

    public function test_seul_le_super_admin_efface_et_jamais_un_operateur(): void
    {
        $compte = User::factory()->create();
        $this->agirEnOperateur(PlatformProfileLevel::Support);
        $this->postJson("/api/admin/users/{$compte->id}/erase", ['reason' => self::MOTIF])->assertForbidden();

        $support = $this->operateur(PlatformProfileLevel::Support);
        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);
        $this->postJson("/api/admin/users/{$support->id}/erase", ['reason' => self::MOTIF])
            ->assertStatus(422)->assertJsonPath('code', 'platform.revoke_operator_first');

        $this->assertSame(0, AccountDeletionRequest::query()->count());
    }

    /**
     * P345.05 (TCK-3987) — chaque obligation d'un effacement refusé dit l'agence, le rôle du compte et le geste attendu. Le
     * seul administrateur bloqué : l'agence n'en a plus de joignable, la console peut en nommer un.
     */
    public function test_un_effacement_refuse_dit_l_agence_le_role_et_le_geste(): void
    {
        Notification::fake();
        $agence = Agency::factory()->create(['kind' => AgencyKind::Standard, 'status' => AgencyStatus::Active, 'name' => 'Teranga Immo']);
        $admin = User::factory()->create();
        AgencyAdminProfile::factory()->create(['user_id' => $admin->id, 'agency_id' => $agence->id]);
        $bail = $this->leaseOf($agence, $this->landlordOf($agence));
        $loyer = $this->leasePayment($bail, 150_000);
        $du = $this->leasePayment($bail, 150_000, status: PaymentStatus::Late);
        $locataire = User::factory()->create();
        $bail->tenant->forceFill(['user_id' => $locataire->id])->save();
        $du->forceFill(['payer_id' => $bail->tenant_id])->save();
        $facture = Invoice::factory()->create(['customer_id' => $bail->tenant_id, 'agency_id' => $agence->id, 'invoiceable_type' => null, 'invoiceable_id' => null, 'status' => InvoiceStatus::Sent]);
        $sejour = Booking::factory()->confirmed()->create(['property_id' => $bail->property_id, 'agency_id' => $agence->id, 'customer_id' => $bail->tenant_id]);
        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);
        $refus = fn (User $compte): array => array_map(
            fn (array $o): array => [$o['type'], $o['id'], $o['role'], $o['gesture'], $o['agency']],
            $this->postJson("/api/admin/users/{$compte->id}/erase", ['reason' => self::MOTIF])->assertStatus(422)->json('obligations'),
        );
        $fiche = ['id' => $agence->id, 'name' => 'Teranga Immo', 'needs_administrator' => false];

        $this->assertSame([
            ['lease', $bail->id, 'tenant', 'end_lease', $fiche],
            ['lease_payment', $du->id, 'tenant', 'settle_payment', $fiche],
            ['invoice', $facture->id, 'customer', 'settle_invoice', $fiche],
            ['booking', $sejour->id, 'customer', 'close_booking', $fiche],
        ], $refus($locataire));
        $bailleur = User::query()->findOrFail($bail->landlord_id);
        $this->assertSame([
            ['lease', $bail->id, 'landlord', 'end_lease', $fiche],
            ['payout_due', $agence->id, 'landlord', 'make_payout', $fiche],
        ], $refus($bailleur));

        // Bloqué, le seul administrateur ne prépare plus rien.
        $this->postJson("/api/admin/users/{$admin->id}/block", ['reason' => self::MOTIF])->assertOk();
        $this->assertSame([
            ['third_party_payout_due', $bailleur->id, 'agency_admin', 'make_payout', array_replace($fiche, ['needs_administrator' => true])],
        ], $refus($admin));

        // La personne qui demande elle-même garde ses libellés, sans rien de plus.
        $this->assertSame(['type', 'id', 'reference', 'label'], array_keys(app(AccountDeletionService::class)->collectOpenObligations($locataire->fresh())[0]));
        $this->assertSame(PaymentStatus::Paid->value, $loyer->fresh()->status->value);
        $this->assertStringContainsString('reversements', __('errors.account_deletion.has_obligations', [], 'fr'));
    }
}
