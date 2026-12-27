<?php

namespace Tests\Feature\Kyc;

use App\Domain\Notifications\NotificationCode;
use App\Models\Activity;
use App\Models\Agency;
use App\Models\AppNotification;
use App\Models\Enums\AgencyStatus;
use App\Models\Enums\KycDossierStatus;
use App\Models\Enums\UserStatus;
use App\Models\KycDossier;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\User;
use App\Services\Kyc\KycExpiryService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Log\Events\MessageLogged;
use Illuminate\Support\Facades\Context;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use RuntimeException;
use Tests\ApiTestCase;

/**
 * TCK-601 (AC7, AC8, ADR-0044 §5) — la pièce du dirigeant porte une échéance, le dossier vérifié
 * prend la plus proche des pièces les plus récentes, et `kyc:expire-dossiers` relance à J-30 et J-7
 * puis remet le dossier à `pending` le jour venu, sans toucher au statut de l'agence.
 */
class KycDossierExpiryTest extends ApiTestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake();
        Notification::fake();
    }

    private function upload(Agency $agency, string $type, ?string $expiresAt = null): TestResponse
    {
        return $this->post("/api/agencies/{$agency->id}/kyc/documents", array_filter([
            'document_type' => $type,
            'document' => UploadedFile::fake()->create("{$type}.pdf", 20, 'application/pdf'),
            'expires_at' => $expiresAt,
        ]), ['Accept' => 'application/json']);
    }

    /** AC7 — sans échéance ou avec une date passée : 422 ; après vérification, l'échéance la plus récente. */
    public function test_l_echeance_de_la_piece_du_dirigeant(): void
    {
        $this->freezeSecond();
        $agency = Agency::factory()->create();
        $this->apiActingAsRole('agency_admin', ['agency' => $agency]);

        $this->upload($agency, 'director_id')->assertStatus(422)->assertJsonValidationErrors('expires_at');
        $this->upload($agency, 'director_id', now()->subDay()->toDateString())->assertStatus(422)->assertJsonValidationErrors('expires_at');
        $this->upload($agency, 'director_id', now()->toDateString())->assertStatus(422)->assertJsonValidationErrors('expires_at');

        $this->upload($agency, 'rccm')->assertCreated();
        $this->upload($agency, 'ninea')->assertCreated();
        // Une première pièce qui expire bientôt, remplacée par une plus récente : seule la seconde compte.
        $this->upload($agency, 'director_id', now()->addDays(10)->toDateString())->assertCreated();
        $this->travel(1)->seconds();
        $response = $this->upload($agency, 'director_id', now()->addYears(2)->toDateString())->assertCreated();
        $this->assertContains(now()->addYears(2)->toDateString(), array_column($response->json('data.documents'), 'document_expires_at'));

        $this->apiPost("/api/agencies/{$agency->id}/kyc/submit")->assertOk();
        $dossier = KycDossier::query()->where('subject_id', $agency->id)->sole();

        $this->apiActingAsRole('super_admin');
        $this->apiPost("/api/admin/kyc/{$dossier->id}/verify")->assertOk()
            ->assertJsonPath('data.expires_at', now()->addYears(2)->startOfDay()->utc()->format(DATE_ATOM));
        $this->assertTrue($dossier->fresh()->expires_at->equalTo(now()->addYears(2)->startOfDay()));
    }

    private function verifiedDossier(Agency $agency, string $expiresAt): KycDossier
    {
        return KycDossier::query()->create([
            'subject_type' => Agency::class,
            'subject_id' => $agency->id,
            'status' => KycDossierStatus::Verified,
            'reviewed_at' => now(),
            'expires_at' => $expiresAt,
            'metadata' => [],
        ]);
    }

    private function remindersFor(User $user): int
    {
        return AppNotification::query()->where('user_id', $user->id)->where('code', NotificationCode::KycExpiringSoon->value)->count();
    }

    /** AC8 — J-30 puis J-7, une notification par admin actif, jamais deux fois ; l'échéance expire. */
    public function test_relances_puis_expiration(): void
    {
        $this->travelTo(now()->setDate(2026, 10, 1)->setTime(6, 0));
        $agency = Agency::factory()->create(['status' => AgencyStatus::Active, 'is_verified' => true]);
        [$admin1, $admin2, $suspended] = [User::factory()->create(), User::factory()->create(), User::factory()->create()];
        AgencyAdminProfile::factory()->create(['user_id' => $admin1->id, 'agency_id' => $agency->id]);
        AgencyAdminProfile::factory()->create(['user_id' => $admin2->id, 'agency_id' => $agency->id]);
        AgencyAdminProfile::factory()->suspended()->create(['user_id' => $suspended->id, 'agency_id' => $agency->id]);
        // TCK-1318 (P126.05) — admin actif au compte bloqué : jamais relancé.
        $blocked = User::factory()->create(['status' => UserStatus::Blocked]);
        AgencyAdminProfile::factory()->create(['user_id' => $blocked->id, 'agency_id' => $agency->id]);
        $dossier = $this->verifiedDossier($agency, '2026-11-15 00:00:00');

        // J-45 : rien.
        $this->artisan('kyc:expire-dossiers')->assertSuccessful();
        $this->assertSame(0, $this->remindersFor($admin1));

        // J-30 : une relance par admin actif, et pas deux le lendemain.
        $this->travelTo(now()->setDate(2026, 10, 16));
        $this->artisan('kyc:expire-dossiers')->assertSuccessful();
        $this->travelTo(now()->setDate(2026, 10, 17));
        $this->artisan('kyc:expire-dossiers')->assertSuccessful();
        $this->assertSame(1, $this->remindersFor($admin1));
        $this->assertSame(1, $this->remindersFor($admin2));
        $this->assertSame(0, $this->remindersFor($suspended));
        $this->assertSame(0, $this->remindersFor($blocked));

        // J-7 : la seconde, une seule fois.
        $this->travelTo(now()->setDate(2026, 11, 8));
        $this->artisan('kyc:expire-dossiers')->assertSuccessful();
        $this->artisan('kyc:expire-dossiers')->assertSuccessful();
        $this->assertSame(2, $this->remindersFor($admin1));

        // Le jour d'échéance.
        $this->travelTo(now()->setDate(2026, 11, 15)->setTime(6, 0));
        $this->artisan('kyc:expire-dossiers')->assertSuccessful();

        $dossier->refresh();
        $agency->refresh();
        $this->assertSame(KycDossierStatus::Pending, $dossier->status);
        $this->assertNotNull($dossier->metadata['expired_at'] ?? null);
        $this->assertFalse($agency->is_verified);
        $this->assertSame(AgencyStatus::Active, $agency->status);
        $activity = Activity::query()->where('event', 'kyc_expired')->sole();
        $this->assertSame($agency->id, $activity->agency_id);

        // Repasser la commande ne relance plus rien.
        $this->artisan('kyc:expire-dossiers')->assertSuccessful();
        $this->assertSame(2, $this->remindersFor($admin1));
    }

    /**
     * TCK-3080 (AC7) — « Prévenir l'agence » : avertit les admins actifs à la main, n'écrit pas les jalons automatiques
     * (le rappel J-7 part toujours au passage suivant), et refuse un second envoi sous 24 h. `filter[expiring_within]`
     * rend un dossier qui expire dans 12 jours et pas un dossier à 45 jours ; les comptes des onglets suivent.
     */
    public function test_prevenir_l_agence_a_la_main(): void
    {
        $this->travelTo(now()->setDate(2026, 10, 28)->setTime(9, 0));
        $agency = Agency::factory()->create(['status' => AgencyStatus::Active, 'is_verified' => true]);
        $admin = User::factory()->create();
        AgencyAdminProfile::factory()->create(['user_id' => $admin->id, 'agency_id' => $agency->id]);
        $proche = $this->verifiedDossier($agency, now()->addDays(12)->startOfDay()->toDateTimeString());
        $lointain = $this->verifiedDossier(Agency::factory()->create(), now()->addDays(45)->toDateTimeString());
        $operateur = $this->apiActingAsRole('super_admin');

        $file = $this->apiGet('/api/admin/kyc?filter[expiring_within]=30')->assertOk();
        $this->assertSame([$proche->id], array_column($file->json('data'), 'id'));
        $file->assertJsonPath('meta.counts.expiring_30', 1)->assertJsonPath('meta.counts.decided', 2)
            ->assertJsonPath('data.0.waiting_since', null)
            ->assertJsonPath('data.0.documents_required', 3);
        $this->apiGet('/api/admin/kyc?filter[expiring_within]=500')->assertStatus(422);
        $this->assertNotContains($lointain->id, array_column($file->json('data'), 'id'));

        $this->apiPost("/api/admin/kyc/{$proche->id}/remind")->assertOk()->assertJsonPath('data.last_reminded_at', now()->utc()->format(DATE_ATOM));
        $this->assertSame(1, $this->remindersFor($admin));
        $this->assertArrayNotHasKey('expiry_reminders', $proche->fresh()->metadata);
        $this->assertCount(1, $proche->fresh()->metadata['manual_reminders']);
        $this->assertSame($operateur->id, Activity::query()->where('event', 'super_admin_kyc_reminded')->sole()->causer_id);

        $this->travel(50)->minutes();
        $this->apiPost("/api/admin/kyc/{$proche->id}/remind")->assertStatus(422)->assertJsonPath('code', 'kyc.remind_too_soon');
        $this->assertSame(1, $this->remindersFor($admin));

        // Le jalon automatique (J-30 franchi, J-7 non encore) part toujours au passage suivant.
        $this->artisan('kyc:expire-dossiers')->assertSuccessful();
        $this->assertSame(2, $this->remindersFor($admin));
        $this->travelTo(now()->addDays(6));
        $this->artisan('kyc:expire-dossiers')->assertSuccessful();
        $this->assertSame(3, $this->remindersFor($admin));

        // Un dossier sans échéance de vérification n'a rien à rappeler.
        $pendant = KycDossier::query()->create(['subject_type' => Agency::class, 'subject_id' => Agency::factory()->create()->id, 'status' => KycDossierStatus::Pending]);
        $this->apiPost("/api/admin/kyc/{$pendant->id}/remind")->assertStatus(422)->assertJsonPath('code', 'kyc.remind_without_expiry');
    }

    /**
     * P207.04 (TCK-2073) — le jalon ne se consomme qu'une fois l'avis reçu par au moins un
     * administrateur : sans destinataire joignable, ni jalon posé ni rappel compté, et le rappel
     * part au passage suivant quand un administrateur arrive.
     */
    public function test_sans_administrateur_joignable_le_jalon_n_est_pas_consomme(): void
    {
        $this->travelTo(now()->setDate(2026, 10, 16)->setTime(6, 0));
        $agency = Agency::factory()->create(['status' => AgencyStatus::Active, 'is_verified' => true]);
        $blocked = User::factory()->create(['status' => UserStatus::Blocked]);
        AgencyAdminProfile::factory()->create(['user_id' => $blocked->id, 'agency_id' => $agency->id]);
        $dossier = $this->verifiedDossier($agency, '2026-11-15 00:00:00');

        $this->assertSame(['reminded' => 0, 'expired' => 0, 'failed' => 0], app(KycExpiryService::class)->run());
        $this->assertArrayNotHasKey('expiry_reminders', $dossier->fresh()->metadata ?? []);

        $admin = User::factory()->create();
        AgencyAdminProfile::factory()->create(['user_id' => $admin->id, 'agency_id' => $agency->id]);
        $this->travelTo(now()->setDate(2026, 10, 17));

        $this->assertSame(['reminded' => 1, 'expired' => 0, 'failed' => 0], app(KycExpiryService::class)->run());
        $this->assertSame(1, $this->remindersFor($admin));
        $this->assertSame([30], $dossier->fresh()->metadata['expiry_reminders']);
    }

    /**
     * TCK-3348 (P282.06) — un administrateur en échec ne coûte que son avis : l'autre n'est pas resservi
     * au passage suivant, et la vérification échue d'une autre agence tombe quand même.
     */
    public function test_un_administrateur_en_echec_ne_repete_pas_l_avis_de_l_autre(): void
    {
        $this->travelTo(now()->setDate(2026, 10, 16)->setTime(6, 0));
        [$dossier, $servi, $enPanne] = $this->dossierADeuxAdmins('2026-11-15 00:00:00');
        [$echu] = $this->dossierADeuxAdmins('2026-10-15 00:00:00');
        $this->lesAvisLeventPour($enPanne);
        $signales = [];
        Event::listen(MessageLogged::class, function () use (&$signales): void {
            $signales[] = Context::get('kyc_dossier_id');
        });

        $this->artisan('kyc:expire-dossiers')->assertFailed();
        $this->artisan('kyc:expire-dossiers')->assertSuccessful();

        $this->assertSame(1, $this->remindersFor($servi));
        $this->assertSame([30], $dossier->fresh()->metadata['expiry_reminders']);
        $this->assertContains($dossier->id, $signales);
        $this->assertSame(KycDossierStatus::Pending, $echu->fresh()->status);
        $this->assertFalse(Agency::query()->findOrFail($echu->subject_id)->is_verified);
    }

    /** TCK-3348 (P282.06) — tous les administrateurs en échec : le jalon reste libre, et le dossier suivant est servi. */
    public function test_tous_les_administrateurs_en_echec_laissent_le_jalon_libre(): void
    {
        $this->travelTo(now()->setDate(2026, 10, 16)->setTime(6, 0));
        [$dossier, $premier, $second] = $this->dossierADeuxAdmins('2026-11-15 00:00:00');
        [, $autre] = $this->dossierADeuxAdmins('2026-11-15 00:00:00');
        $this->lesAvisLeventPour($premier, $second);

        $this->assertSame(['reminded' => 1, 'expired' => 0, 'failed' => 2], app(KycExpiryService::class)->run());

        $this->assertArrayNotHasKey('expiry_reminders', $dossier->fresh()->metadata);
        $this->assertSame(1, $this->remindersFor($autre));
    }

    /** TCK-3348 (P282.06) — un dossier dont le jalon ne s'écrit pas n'arrête pas la relance du suivant. */
    public function test_un_jalon_qui_ne_s_ecrit_pas_n_arrete_pas_le_dossier_suivant(): void
    {
        $this->travelTo(now()->setDate(2026, 10, 16)->setTime(6, 0));
        [$enPanne] = $this->dossierADeuxAdmins('2026-11-15 00:00:00');
        [$suivant, $admin] = $this->dossierADeuxAdmins('2026-11-15 00:00:00');
        KycDossier::updating(function (KycDossier $ecrit) use ($enPanne): void {
            if ($ecrit->id === $enPanne->id) {
                throw new RuntimeException('écriture en panne');
            }
        });

        $this->assertSame(['reminded' => 1, 'expired' => 0, 'failed' => 1], app(KycExpiryService::class)->run());

        $this->assertSame(1, $this->remindersFor($admin));
        $this->assertSame([30], $suivant->fresh()->metadata['expiry_reminders']);
    }

    /** TCK-3348 (P282.06) — les échéances passent avant les rappels, et chacune est isolée des autres. */
    public function test_les_echeances_passent_avant_les_rappels_et_s_isolent(): void
    {
        $this->travelTo(now()->setDate(2026, 10, 16)->setTime(6, 0));
        $this->dossierADeuxAdmins('2026-11-15 00:00:00');
        [$enPanne] = $this->dossierADeuxAdmins('2026-10-15 00:00:00');
        [$echu] = $this->dossierADeuxAdmins('2026-10-15 00:00:00');
        [$renouvele] = $this->dossierADeuxAdmins('2026-10-15 00:00:00');
        $renouvele->update(['status' => KycDossierStatus::Submitted]);
        KycDossier::updating(function (KycDossier $ecrit) use ($enPanne): void {
            if ($ecrit->id === $enPanne->id) {
                throw new RuntimeException('écriture en panne');
            }
        });
        $verifieesAuPremierRappel = null;
        AppNotification::creating(function () use (&$verifieesAuPremierRappel, $echu, $renouvele): void {
            $verifieesAuPremierRappel ??= Agency::query()->whereKey([$echu->subject_id, $renouvele->subject_id])->where('is_verified', true)->count();
        });

        $this->assertSame(['reminded' => 1, 'expired' => 2, 'failed' => 1], app(KycExpiryService::class)->run());

        $this->assertSame(0, $verifieesAuPremierRappel);
        $this->assertSame(KycDossierStatus::Verified, $enPanne->fresh()->status);
    }

    /** @return array{0: KycDossier, 1: User, 2: User} */
    private function dossierADeuxAdmins(string $expiresAt): array
    {
        $agency = Agency::factory()->create(['status' => AgencyStatus::Active, 'is_verified' => true]);
        $admins = User::factory()->count(2)->create();
        foreach ($admins as $admin) {
            AgencyAdminProfile::factory()->create(['user_id' => $admin->id, 'agency_id' => $agency->id]);
        }

        return [$this->verifiedDossier($agency, $expiresAt), $admins[0], $admins[1]];
    }

    private function lesAvisLeventPour(User ...$comptes): void
    {
        $ids = array_map(fn (User $u): int => $u->id, $comptes);
        AppNotification::creating(function (AppNotification $avis) use ($ids): void {
            if (in_array((int) $avis->user_id, $ids, true)) {
                throw new RuntimeException('avis en panne');
            }
        });
    }

    /** Un passage manqué à J-30 rattrape au jalon atteint, sans envoyer deux relances d'un coup. */
    public function test_un_passage_manque_ne_double_pas(): void
    {
        $this->travelTo(now()->setDate(2026, 11, 10));
        $agency = Agency::factory()->create(['is_verified' => true]);
        $admin = User::factory()->create();
        AgencyAdminProfile::factory()->create(['user_id' => $admin->id, 'agency_id' => $agency->id]);
        $this->verifiedDossier($agency, '2026-11-15 00:00:00');

        $this->artisan('kyc:expire-dossiers')->assertSuccessful();
        $this->artisan('kyc:expire-dossiers')->assertSuccessful();

        $this->assertSame(1, $this->remindersFor($admin));
    }
}
