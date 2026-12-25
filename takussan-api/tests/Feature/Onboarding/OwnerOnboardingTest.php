<?php

namespace Tests\Feature\Onboarding;

use App\Models\Agency;
use App\Models\Document;
use App\Models\Enums\DocumentType;
use App\Models\Enums\InvitationStatus;
use App\Models\Enums\OwnerProfileStatus;
use App\Models\Invitation;
use App\Models\Profiles\OwnerProfile;
use App\Models\Property;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use Spatie\Activitylog\Models\Activity;
use Tests\Support\ReadsPhoneCodes;
use Tests\TestCase;

/**
 * TCK-257 — covers the post-acceptance Owner wizard:
 *  1. Acceptance hook attaches User on the draft Owner profile + flips status.
 *  2. POST kyc/upload accepts CNI + RIB + NINEA + creates Document rows.
 *  3. POST kyc/submit marks the dossier as submitted.
 *  4. complete() OTP gate, status flip, cookie set, properties_count returned.
 *  5. GET /api/me/owner-profiles/{id}/properties returns pre-attached props.
 *  6. Activity log entries (owner_kyc_submitted, owner_phone_verified,
 *     owner_onboarding_completed).
 *  7. Authorization (401 unauth, 403 wrong owner).
 */
class OwnerOnboardingTest extends TestCase
{
    use ReadsPhoneCodes, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake(config('media-library.disk_name'));
    }

    /**
     * @return array{Agency, OwnerProfile, Invitation}
     */
    private function draftOwnerInvitedByAgency(): array
    {
        $agency = Agency::factory()->create();
        $owner = OwnerProfile::factory()->draft()->create([
            'agency_id' => $agency->id,
        ]);
        $invitation = Invitation::factory()->create([
            'email' => $owner->draft_email ?? 'owner@example.com',
            'role' => 'owner',
            'invitable_type' => OwnerProfile::class,
            'invitable_id' => $owner->id,
            'agency_id' => $agency->id,
            'status' => InvitationStatus::Sent->value,
        ]);

        return [$agency, $owner, $invitation];
    }

    public function test_invitation_acceptance_attaches_user_and_activates_owner_profile(): void
    {
        [, $owner, $invitation] = $this->draftOwnerInvitedByAgency();

        $response = $this->postJson("/api/invitations/{$invitation->token}/accept", [
            'first_name' => 'Aminata',
            'last_name' => 'Diop',
            'password' => 'Secret123!',
        ]);

        $response->assertOk();

        $owner->refresh();
        $this->assertNotNull($owner->user_id);
        $this->assertSame(OwnerProfileStatus::Active, $owner->status);

        $invitation->refresh();
        $this->assertSame(InvitationStatus::Accepted, $invitation->status);
        $this->assertSame($owner->user_id, $invitation->invited_user_id);
    }

    public function test_kyc_upload_accepts_cni_rib_and_ninea(): void
    {
        $user = User::factory()->create();
        $owner = OwnerProfile::factory()->create(['user_id' => $user->id]);
        Sanctum::actingAs($user);

        $cni = UploadedFile::fake()->image('cni.jpg')->size(200); // TCK-601 — `min:1` (Ko) : une image factice de 10×10 pèse moins d'1 Ko.
        $this->postJson("/api/me/owner-profiles/{$owner->id}/kyc/upload", [
            'file' => $cni,
            'kind' => 'cni',
        ])->assertCreated()
            ->assertJsonPath('data.kind', 'cni')
            ->assertJsonPath('data.type', DocumentType::IdCard->value);

        $rib = UploadedFile::fake()->create('rib.pdf', 200, 'application/pdf');
        $this->postJson("/api/me/owner-profiles/{$owner->id}/kyc/upload", [
            'file' => $rib,
            'kind' => 'rib',
        ])->assertCreated()
            ->assertJsonPath('data.type', DocumentType::Rib->value);

        $ninea = UploadedFile::fake()->create('ninea.pdf', 200, 'application/pdf');
        $this->postJson("/api/me/owner-profiles/{$owner->id}/kyc/upload", [
            'file' => $ninea,
            'kind' => 'ninea',
        ])->assertCreated()
            ->assertJsonPath('data.type', DocumentType::Ninea->value);

        $this->assertSame(3, Document::query()
            ->where('documentable_type', OwnerProfile::class)
            ->where('documentable_id', $owner->id)
            ->count());

        // TCK-1026 (P64.05) — plus de miroir `metadata.kyc.docs` : `submitKyc` lit les pièces.
        $docs = (array) $this->postJson("/api/me/owner-profiles/{$owner->id}/kyc/submit")->assertOk()->json('data.kyc.docs');
        sort($docs);
        $this->assertSame(['cni', 'ninea', 'rib'], $docs);

        $this->assertTrue(Activity::query()
            ->where('event', 'owner_kyc_submitted')
            ->where('causer_id', $user->id)
            ->exists());
    }

    public function test_kyc_submit_marks_dossier_as_submitted_without_a_review_status(): void
    {
        $user = User::factory()->create();
        $owner = OwnerProfile::factory()->create(['user_id' => $user->id]);
        Sanctum::actingAs($user);

        $response = $this->postJson("/api/me/owner-profiles/{$owner->id}/kyc/submit");

        $response->assertOk()
            ->assertJsonMissingPath('data.kyc.status')
            ->assertJsonPath('data.id', $owner->id);

        $owner->refresh();
        // TCK-685 (P15.02) : aucune file ne relit ce dossier ; aucun statut « en revue » n'est posé.
        $this->assertNull(data_get($owner->metadata, 'kyc.status'));
        $this->assertNotEmpty(data_get($owner->metadata, 'kyc.submitted_at'));
    }

    public function test_complete_rejects_invalid_otp_and_does_not_persist_anything(): void
    {
        $user = User::factory()->create([
            'phone' => '+221770000000',
            'phone_verified_at' => null,
        ]);
        $owner = OwnerProfile::factory()->create([
            'user_id' => $user->id,
            'status' => OwnerProfileStatus::Draft->value,
        ]);
        Sanctum::actingAs($user);

        $response = $this->postJson('/api/owner/onboard/complete', [
            'owner_profile_id' => $owner->id,
            'phone_otp' => ['code' => '999999'],
        ]);

        $response->assertStatus(422)
            ->assertJsonValidationErrors(['phone_otp.code']);

        $owner->refresh();
        $this->assertSame(OwnerProfileStatus::Draft, $owner->status);
        $this->assertNull($user->fresh()->phone_verified_at);
    }

    public function test_complete_flips_status_pins_cookie_and_returns_properties_count(): void
    {
        $user = User::factory()->create([
            'phone' => '+221770000000',
            'phone_verified_at' => null,
        ]);
        $agency = Agency::factory()->create();
        $owner = OwnerProfile::factory()->create([
            'user_id' => $user->id,
            'agency_id' => $agency->id,
            'status' => OwnerProfileStatus::Draft->value,
        ]);
        // Pre-attached properties (created by the agency before invite).
        Property::factory()->count(2)->create([
            'user_id' => $user->id,
            'agency_id' => $agency->id,
        ]);
        // Stray property NOT in this agency — must NOT be counted.
        Property::factory()->create([
            'user_id' => $user->id,
            'agency_id' => Agency::factory()->create()->id,
        ]);

        Sanctum::actingAs($user);

        $code = $this->issuePhoneCode($user);
        $this->assertNotNull($code);

        $response = $this->postJson('/api/owner/onboard/complete', [
            'owner_profile_id' => $owner->id,
            'phone_otp' => ['code' => $code],
        ]);

        $response->assertOk()
            ->assertJsonPath('data.owner_profile.status', OwnerProfileStatus::Active->value)
            ->assertJsonPath('data.properties_count', 2)
            ->assertJsonPath('data.active_profile_id', "owner:{$owner->id}");

        $cookieNames = array_map(fn ($c) => $c->getName(), $response->headers->getCookies());
        $this->assertContains('active_profile_id', $cookieNames);

        $this->assertNotNull($user->fresh()->phone_verified_at);

        $this->assertTrue(Activity::query()->where('event', 'owner_onboarding_completed')->exists());
        $this->assertTrue(Activity::query()->where('event', 'owner_phone_verified')->exists());
    }

    public function test_properties_endpoint_returns_only_pre_attached_properties(): void
    {
        $user = User::factory()->create();
        $agency = Agency::factory()->create();
        $owner = OwnerProfile::factory()->create([
            'user_id' => $user->id,
            'agency_id' => $agency->id,
        ]);

        Property::factory()->count(3)->create([
            'user_id' => $user->id,
            'agency_id' => $agency->id,
        ]);
        // Other-agency property — must NOT appear.
        Property::factory()->create([
            'user_id' => $user->id,
            'agency_id' => Agency::factory()->create()->id,
        ]);
        // Other-user property in same agency — must NOT appear.
        Property::factory()->create([
            'user_id' => User::factory()->create()->id,
            'agency_id' => $agency->id,
        ]);

        Sanctum::actingAs($user);

        $response = $this->getJson("/api/me/owner-profiles/{$owner->id}/properties?fields[properties]=id,title");

        $response->assertOk()
            ->assertJsonPath('meta.total', 3);
    }

    /**
     * TCK-1048 (piste P61.03) — sans `fields[properties]`, la liste rendait la ligne `properties`
     * entière (`select *`, seul `$hidden` filtrait) : gel plateforme et son auteur, suivi admin,
     * bien de test. Elle passe par `PropertyResource`, qui n'émet aucune de ces colonnes.
     */
    public function test_la_liste_sans_fields_ne_rend_pas_les_colonnes_de_moderation(): void
    {
        $user = User::factory()->create();
        $agency = Agency::factory()->create();
        $owner = OwnerProfile::factory()->create(['user_id' => $user->id, 'agency_id' => $agency->id]);
        $bien = Property::factory()->create(['user_id' => $user->id, 'agency_id' => $agency->id, 'title' => 'Villa Ngor']);
        $bien->forceFill([
            'platform_hold_at' => now(), 'platform_hold_by_id' => User::factory()->create()->id,
            'platform_hold_reason' => 'contrôle', 'admin_monitored' => true, 'is_test' => true,
        ])->save();

        Sanctum::actingAs($user);
        $ligne = $this->getJson("/api/me/owner-profiles/{$owner->id}/properties")->assertOk()->json('data.0');

        $this->assertSame('Villa Ngor', $ligne['title']);
        foreach (['platform_hold_at', 'platform_hold_by_id', 'platform_hold_reason', 'admin_monitored', 'is_test', 'metadata', 'deleted_at'] as $colonne) {
            $this->assertArrayNotHasKey($colonne, $ligne);
        }
    }

    /**
     * TCK-1049 (piste P61.02) — `include=agency` rendait au bailleur la ligne `agencies` entière,
     * seuil des reversements et `bank_csv_mapping` compris. L'agence sort par la projection de
     * `PropertyResource` (TCK-1048).
     */
    public function test_l_agence_incluse_ne_rend_au_bailleur_ni_le_seuil_ni_le_mapping_bancaire(): void
    {
        $user = User::factory()->create();
        $agency = Agency::factory()->create();
        $agency->forceFill(['payout_approval_threshold' => 750000, 'bank_csv_mapping' => ['date' => 0]])->save();
        $owner = OwnerProfile::factory()->create(['user_id' => $user->id, 'agency_id' => $agency->id]);
        Property::factory()->create(['user_id' => $user->id, 'agency_id' => $agency->id]);

        Sanctum::actingAs($user);
        $reponse = $this->getJson("/api/me/owner-profiles/{$owner->id}/properties?include=agency")->assertOk();

        $reponse->assertJsonPath('data.0.agency.id', $agency->id);
        $agenceRendue = $reponse->json('data.0.agency');
        foreach (['payout_approval_threshold', 'pending_payout_threshold', 'bank_csv_mapping', 'settings', 'metadata'] as $cle) {
            $this->assertArrayNotHasKey($cle, $agenceRendue);
        }
    }

    /** @return array<string, array{string}> */
    public static function statutsFermes(): array
    {
        return ['bloqué' => ['blocked'], 'parti' => ['inactive']];
    }

    /**
     * P305.01 (TCK-3585) — la fin d'assistant est rejouable : elle relevait elle-même le profil que l'agence avait
     * fermé. Refusée avant toute écriture, code compris : un code juste n'est pas consommé.
     */
    #[DataProvider('statutsFermes')]
    public function test_la_fin_de_l_assistant_ne_releve_pas_un_profil_ferme(string $statut): void
    {
        $user = User::factory()->create(['phone' => '+221770000000', 'phone_verified_at' => null]);
        $owner = OwnerProfile::factory()->create(['user_id' => $user->id, 'status' => $statut]);
        Sanctum::actingAs($user);

        $this->postJson('/api/owner/onboard/complete', [
            'owner_profile_id' => $owner->id,
            'phone_otp' => ['code' => $this->issuePhoneCode($user)],
        ])->assertStatus(409)
            ->assertJsonPath('code', 'invitation.profile_unavailable')
            ->assertCookieMissing('active_profile_id');

        $this->assertSame($statut, $owner->fresh()->status->value);
        $this->assertNull($user->fresh()->phone_verified_at);
        $this->assertFalse(Activity::query()->where('event', 'owner_onboarding_completed')->exists());
    }

    public function test_endpoints_require_authentication(): void
    {
        $owner = OwnerProfile::factory()->create();

        $this->postJson("/api/me/owner-profiles/{$owner->id}/kyc/upload", [])->assertStatus(401);
        $this->postJson("/api/me/owner-profiles/{$owner->id}/kyc/submit")->assertStatus(401);
        $this->getJson("/api/me/owner-profiles/{$owner->id}/properties")->assertStatus(401);
        $this->postJson('/api/owner/onboard/complete', [
            'owner_profile_id' => $owner->id,
        ])->assertStatus(401);
    }

    public function test_other_user_cannot_write_to_someone_else_owner_profile(): void
    {
        $owner = OwnerProfile::factory()->create();
        $intruder = User::factory()->create();
        Sanctum::actingAs($intruder);

        $this->postJson("/api/me/owner-profiles/{$owner->id}/kyc/submit")->assertStatus(403);
        $this->postJson('/api/owner/onboard/complete', [
            'owner_profile_id' => $owner->id,
        ])->assertStatus(403);
    }
}
