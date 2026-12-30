<?php

namespace Tests\Feature\Onboarding;

use App\Models\Agency;
use App\Models\AgencyUpgradeRequest;
use App\Models\Enums\AgencyAdminProfileStatus;
use App\Models\Enums\AgencyKind;
use App\Models\Enums\AgencyStatus;
use App\Models\Enums\OwnerProfileStatus;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\Property;
use App\Models\User;
use App\Services\Agency\AgencyKindFlipService;
use App\Services\Onboarding\HostIndividualOnboardingService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Spatie\Activitylog\Models\Activity;
use Tests\Support\ReadsPhoneCodes;
use Tests\TestCase;

/**
 * TCK-255 — host individual onboarding wizard backend.
 *
 * Covers AC3 (agency + profiles created), AC4 (rollback on invalid OTP),
 * AC6 (activity log) plus the spatie role attachment scoped to the
 * freshly-created agency team_id, and the active profile cookie returned
 * to the caller. The first-property step has been removed from the wizard
 * so this test no longer covers a draft property creation.
 */
class HostIndividualOnboardingTest extends TestCase
{
    use ReadsPhoneCodes, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
    }

    private function defaultPayload(): array
    {
        return [
            'agency' => [
                'name' => 'Espace de Amine',
                'primary_city' => 'Dakar',
                'currency' => 'XOF',
            ],
            'phone_otp' => [
                'phone' => '+221770000000',
                'code' => '123456',
            ],
            'preferences' => [
                'primary_property_type' => 'apartment',
            ],
            'payment_setting' => [
                'preferred_provider' => 'wave',
            ],
            'cgu_accepted' => true,
        ];
    }

    /**
     * TCK-496 / AC2 — l'assistant ne demande plus d'opérateur de paiement, et un
     * parcours qui n'en nomme aucun aboutit.
     *
     * On demandait par quel opérateur être payé à quelqu'un qui n'avait pas
     * encore d'annonce, et la réponse n'était lue par rien : le docblock du
     * service reporte lui-même la configuration réelle au premier encaissement.
     */
    public function test_un_parcours_sans_mode_de_paiement_cree_l_espace(): void
    {
        $user = User::factory()->create([
            'phone' => '+221770000000',
            'phone_verified_at' => null,
        ]);
        Sanctum::actingAs($user);

        $code = $this->issuePhoneCode($user);
        $payload = $this->defaultPayload();
        $payload['phone_otp']['code'] = $code;
        unset($payload['payment_setting']);

        $response = $this->postJson('/api/host/individual/onboard', $payload);

        $response->assertStatus(201);
        $agency = Agency::query()->findOrFail($response->json('data.agency.id'));

        // AC5 — la clé n'est pas posée du tout. Surtout PAS posée à `''` : une
        // préférence vide serait indiscernable en aval d'un choix délibéré.
        $this->assertNull(data_get($agency->settings, 'payment'));
        // TCK-966 (P47.07) — la ville saisie n'est plus enregistrée dans `settings` : rien ne la lit.
        $this->assertNull(data_get($agency->settings, 'primary_city'));
    }

    /**
     * TCK-496 / AC3 — l'ancien contrat n'est pas cassé.
     *
     * Un brouillon repris, ou un client tiers resté sur la forme d'avant, poste
     * encore `payment_setting.preferred_provider`. Il reste accepté.
     *
     * TCK-966 (P47.07) — mais il n'est plus enregistré : aucun encaissement ne lit
     * `settings.payment.preferred_provider`.
     */
    public function test_une_charge_utile_qui_porte_encore_l_operateur_est_acceptee_sans_etre_enregistree(): void
    {
        $user = User::factory()->create([
            'phone' => '+221770000000',
            'phone_verified_at' => null,
        ]);
        Sanctum::actingAs($user);

        $code = $this->issuePhoneCode($user);
        $payload = $this->defaultPayload();
        $payload['phone_otp']['code'] = $code;
        $payload['payment_setting']['preferred_provider'] = 'orange_money';

        $response = $this->postJson('/api/host/individual/onboard', $payload);

        $response->assertStatus(201);
        $agency = Agency::query()->findOrFail($response->json('data.agency.id'));
        $this->assertNull(data_get($agency->settings, 'payment'));
    }

    /**
     * TCK-496 — devenu facultatif ne veut pas dire devenu libre. Un opérateur
     * inconnu reste refusé : c'est la garde qui distingue « on ne demande plus »
     * de « on ne valide plus ».
     */
    public function test_un_operateur_inconnu_reste_refuse(): void
    {
        $user = User::factory()->create([
            'phone' => '+221770000000',
            'phone_verified_at' => now(),
        ]);
        Sanctum::actingAs($user);

        $payload = $this->defaultPayload();
        $payload['payment_setting']['preferred_provider'] = 'bitcoin';

        $this->postJson('/api/host/individual/onboard', $payload)
            ->assertStatus(422)
            ->assertJsonValidationErrors('payment_setting.preferred_provider');
    }

    /**
     * TCK-2372 (P249.03) — le « Type de bien principal » a quitté l'assistant : aucun lecteur ne le
     * lit depuis TCK-966 (P47.07). Un parcours qui ne l'envoie pas aboutit.
     */
    public function test_un_parcours_sans_type_de_bien_principal_cree_l_espace(): void
    {
        Sanctum::actingAs(User::factory()->create(['phone' => '+221770000000', 'phone_verified_at' => now()]));
        $payload = $this->defaultPayload();
        unset($payload['preferences'], $payload['payment_setting']);

        $response = $this->postJson('/api/host/individual/onboard', $payload)->assertStatus(201);

        $agency = Agency::query()->findOrFail($response->json('data.agency.id'));
        $this->assertNull(data_get($agency->settings, 'primary_property_type'));
    }

    /**
     * TCK-2372 (P249.03) — un brouillon repris porte encore la clé : il passe, et la valeur reste
     * confrontée à la liste des types, comme l'opérateur de TCK-496.
     */
    public function test_un_brouillon_qui_porte_encore_le_type_passe_et_un_type_inconnu_reste_refuse(): void
    {
        Sanctum::actingAs(User::factory()->create(['phone' => '+221770000000', 'phone_verified_at' => now()]));
        $payload = $this->defaultPayload();
        $payload['preferences']['primary_property_type'] = 'castle';

        $this->postJson('/api/host/individual/onboard', $payload)
            ->assertStatus(422)
            ->assertJsonValidationErrors('preferences.primary_property_type');

        $payload['preferences']['primary_property_type'] = 'house';
        $this->postJson('/api/host/individual/onboard', $payload)->assertStatus(201);
    }

    public function test_nominal_flow_creates_agency_admin_and_owner_profiles_and_attaches_roles(): void
    {
        $user = User::factory()->create([
            'phone' => '+221770000000',
            'phone_verified_at' => null,
        ]);
        Sanctum::actingAs($user);

        // Stash a real OTP via the service so the verify path matches the
        // production hash check, not the dev bypass.
        $code = $this->issuePhoneCode($user);
        $this->assertNotNull($code);

        $payload = $this->defaultPayload();
        $payload['phone_otp']['code'] = $code;

        $response = $this->postJson('/api/host/individual/onboard', $payload);

        $response->assertStatus(201)
            ->assertJsonPath('data.agency.kind', AgencyKind::Individual->value)
            ->assertJsonPath('data.profiles.agency_admin.role', 'agency_admin')
            ->assertJsonPath('data.profiles.agency_admin.status', AgencyAdminProfileStatus::Active->value)
            ->assertJsonMissingPath('data.property_draft');

        // Agency persisted with kind=individual + active.
        $agencyId = $response->json('data.agency.id');
        $agency = Agency::query()->findOrFail($agencyId);
        $this->assertSame(AgencyKind::Individual, $agency->kind);
        $this->assertSame(AgencyStatus::Active, $agency->status);
        $this->assertFalse((bool) $agency->is_verified);
        $this->assertSame($user->id, $agency->primary_admin_id);
        // TCK-966 (P47.07) — aucune des quatre clés de l'assistant n'est enregistrée : rien ne les lit.
        foreach (['primary_city', 'primary_property_type', 'onboarding_source', 'payment'] as $cle) {
            $this->assertNull(data_get($agency->settings, $cle), $cle);
        }

        // OwnerProfile active and linked (TCK-255 baseline).
        $owner = OwnerProfile::query()
            ->where('user_id', $user->id)
            ->where('agency_id', $agency->id)
            ->firstOrFail();
        $this->assertSame(OwnerProfileStatus::Active, $owner->status);

        // TCK-271 — AgencyAdminProfile created in the same transaction
        // and exposed in the response payload.
        $admin = AgencyAdminProfile::query()
            ->where('user_id', $user->id)
            ->where('agency_id', $agency->id)
            ->firstOrFail();
        $this->assertSame(AgencyAdminProfileStatus::Active, $admin->status);
        $this->assertSame($admin->id, (int) $response->json('data.profiles.agency_admin.id'));

        // TCK-278 — Le rôle est matérialisé par les profils polymorphes
        // (AgencyAdminProfile + OwnerProfile sur la même agence individuelle).
        $this->assertTrue($user->isAgencyAdminAt((int) $agency->id));
        $this->assertTrue($user->isOwnerAt((int) $agency->id));

        // Active profile cookie set on the response so the next request
        // resolves the agency context automatically. TCK-271 — the cookie
        // must point to the AgencyAdminProfile (not the OwnerProfile).
        $cookies = $response->headers->getCookies();
        $names = array_map(fn ($c) => $c->getName(), $cookies);
        $this->assertContains('active_profile_id', $names);

        $cookieValue = null;
        foreach ($cookies as $cookie) {
            if ($cookie->getName() === 'active_profile_id') {
                $cookieValue = $cookie->getValue();
                break;
            }
        }
        $this->assertSame("agency_admin:{$admin->id}", $cookieValue);
        $this->assertSame("agency_admin:{$admin->id}", $response->json('data.active_profile_id'));

        // Phone marked as verified by side-effect.
        $this->assertNotNull($user->fresh()->phone_verified_at);
    }

    /**
     * TCK-1368 (P114.04) — décision du porteur (2026-10-22) : le numéro saisi à l'étape téléphone
     * s'écrit sur le compte, puis se vérifie par code ; jamais marqué vérifié sans code. L'assistant
     * l'écrit par l'envoi du code (`POST /auth/phone/send-otp`) : le numéro vérifié à la soumission
     * est celui qui a reçu le code, pas l'ancien numéro du compte.
     */
    public function test_le_numero_saisi_different_de_celui_du_compte_s_ecrit_puis_se_verifie_par_code(): void
    {
        $sms = $this->fakeSms();
        $user = User::factory()->create(['phone' => '+221770000000', 'phone_verified_at' => null]);
        Sanctum::actingAs($user);

        $this->postJson('/api/auth/phone/send-otp', ['phone' => '+221781234567'])->assertSuccessful();
        $this->assertSame('+221781234567', $user->fresh()->phone);
        $this->assertSame([], $sms->sentTo('+221770000000'));

        $payload = $this->defaultPayload();
        $payload['phone_otp'] = ['phone' => '+221781234567', 'code' => $sms->lastCodeFor('+221781234567')];
        $this->postJson('/api/host/individual/onboard', $payload)->assertStatus(201);

        $fresh = $user->fresh();
        $this->assertSame('+221781234567', $fresh->phone);
        $this->assertNotNull($fresh->phone_verified_at);
    }

    public function test_le_numero_saisi_n_est_jamais_marque_verifie_sans_le_bon_code(): void
    {
        $sms = $this->fakeSms();
        $user = User::factory()->create(['phone' => '+221770000000', 'phone_verified_at' => null]);
        Sanctum::actingAs($user);

        $this->postJson('/api/auth/phone/send-otp', ['phone' => '+221781234567'])->assertSuccessful();
        $bon = $sms->lastCodeFor('+221781234567');

        $payload = $this->defaultPayload();
        $payload['phone_otp'] = ['phone' => '+221781234567', 'code' => $bon === '000000' ? '111111' : '000000'];
        $this->postJson('/api/host/individual/onboard', $payload)->assertStatus(422);

        $this->assertNull($user->fresh()->phone_verified_at);
    }

    public function test_invalid_otp_rejects_with_422_and_does_not_persist_anything(): void
    {
        $user = User::factory()->create([
            'phone' => '+221770000000',
            'phone_verified_at' => null,
        ]);
        Sanctum::actingAs($user);

        $agencyCountBefore = Agency::query()->count();
        $ownerCountBefore = OwnerProfile::query()->count();
        $adminCountBefore = AgencyAdminProfile::query()->count();

        $payload = $this->defaultPayload();
        $payload['phone_otp']['code'] = '999999'; // not a cached code, not the dev bypass

        $response = $this->postJson('/api/host/individual/onboard', $payload);

        $response->assertStatus(422)
            ->assertJsonValidationErrors(['phone_otp.code']);

        $this->assertSame($agencyCountBefore, Agency::query()->count());
        $this->assertSame($ownerCountBefore, OwnerProfile::query()->count());
        $this->assertSame($adminCountBefore, AgencyAdminProfile::query()->count());
    }

    public function test_cgu_must_be_accepted_otherwise_422(): void
    {
        $user = User::factory()->create([
            'phone' => '+221770000000',
            'phone_verified_at' => null,
        ]);
        Sanctum::actingAs($user);

        $payload = $this->defaultPayload();
        $payload['cgu_accepted'] = false;

        $this->postJson('/api/host/individual/onboard', $payload)
            ->assertStatus(422)
            ->assertJsonValidationErrors(['cgu_accepted']);

        $this->assertSame(0, Agency::query()->count());
    }

    public function test_activity_log_entry_is_created_on_success(): void
    {
        $user = User::factory()->create([
            'phone' => '+221770000000',
            'phone_verified_at' => null,
        ]);
        Sanctum::actingAs($user);

        $code = $this->issuePhoneCode($user);
        $payload = $this->defaultPayload();
        $payload['phone_otp']['code'] = $code;

        $this->postJson('/api/host/individual/onboard', $payload)->assertStatus(201);

        $activity = Activity::query()
            ->where('event', 'host_individual_onboarded')
            ->where('causer_id', $user->id)
            ->first();

        $this->assertNotNull($activity);
        $this->assertSame($user->id, (int) $activity->properties->get('user_id'));
        $this->assertSame('wizard', $activity->properties->get('source'));
        $this->assertNotNull($activity->properties->get('agency_id'));
    }

    public function test_second_onboarding_attempt_is_rejected_and_does_not_create_duplicate_agency(): void
    {
        $user = User::factory()->create([
            'phone' => '+221770000000',
            'phone_verified_at' => null,
        ]);
        Sanctum::actingAs($user);

        // First onboarding — happy path.
        $code = $this->issuePhoneCode($user);
        $payload = $this->defaultPayload();
        $payload['phone_otp']['code'] = $code;
        $this->postJson('/api/host/individual/onboard', $payload)->assertStatus(201);

        $this->assertSame(1, Agency::query()->count());
        $this->assertSame(1, OwnerProfile::query()->count());
        $this->assertSame(1, AgencyAdminProfile::query()->count());

        // Second attempt with a fresh OTP — must be refused without touching the DB.
        $code2 = $this->issuePhoneCode($user);
        $payload2 = $this->defaultPayload();
        $payload2['phone_otp']['code'] = $code2;
        $this->postJson('/api/host/individual/onboard', $payload2)
            ->assertStatus(409)
            ->assertJsonValidationErrors(['agency']);

        $this->assertSame(1, Agency::query()->count());
        $this->assertSame(1, OwnerProfile::query()->count());
        $this->assertSame(1, AgencyAdminProfile::query()->count());
    }

    /** TCK-990 (P49.03) — après le passage, l'assistant refuse comme pour un hôte déjà installé. */
    public function test_after_the_upgrade_flip_the_wizard_is_rejected_as_already_onboarded(): void
    {
        $user = User::factory()->create(['phone' => '+221770000000', 'phone_verified_at' => null]);
        Sanctum::actingAs($user);

        $payload = $this->defaultPayload();
        $payload['phone_otp']['code'] = $this->issuePhoneCode($user);
        $this->postJson('/api/host/individual/onboard', $payload)->assertStatus(201);
        $id = Agency::query()->sole()->id;

        app(AgencyKindFlipService::class)->flip(
            AgencyUpgradeRequest::factory()->create(['agency_id' => $id, 'submitted_by' => $user->id]),
        );

        $payload2 = $this->defaultPayload();
        $payload2['phone_otp']['code'] = $this->issuePhoneCode($user);
        $this->postJson('/api/host/individual/onboard', $payload2)
            ->assertStatus(409)
            ->assertJsonValidationErrors(['agency']);

        $this->assertSame(1, Agency::query()->count());
    }

    /**
     * TCK-1345 (P125.06) — `phone_otp.phone` est comparé au numéro du compte, qui est celui que le
     * code vérifie : un autre numéro est refusé (422 sur le champ), et rien n'est créé.
     */
    public function test_un_numero_different_de_celui_du_compte_est_refuse(): void
    {
        $user = User::factory()->create(['phone' => '+221770000000', 'phone_verified_at' => null]);
        Sanctum::actingAs($user);

        $payload = $this->defaultPayload();
        $payload['phone_otp']['phone'] = '+221779999999';
        $payload['phone_otp']['code'] = $this->issuePhoneCode($user);

        $this->postJson('/api/host/individual/onboard', $payload)
            ->assertStatus(422)
            ->assertJsonValidationErrors(['phone_otp.phone']);
        $this->assertSame(0, Agency::query()->count());
        $this->assertNull($user->fresh()->phone_verified_at);
    }

    /** TCK-1345 — même refus pour un compte déjà vérifié, qui ne saisit pas de code. */
    public function test_un_compte_deja_verifie_ne_soumet_pas_un_autre_numero(): void
    {
        $user = User::factory()->create(['phone' => '+221770000000', 'phone_verified_at' => now()]);
        Sanctum::actingAs($user);

        $payload = $this->defaultPayload();
        $payload['phone_otp'] = ['phone' => '+221779999999'];

        $this->postJson('/api/host/individual/onboard', $payload)
            ->assertStatus(422)
            ->assertJsonValidationErrors(['phone_otp.phone']);
        $this->assertSame(0, Agency::query()->count());
    }

    /** TCK-1345 — le numéro du compte, espacé ou non, passe (contrôle du refus ci-dessus). */
    public function test_le_numero_du_compte_espace_passe(): void
    {
        $user = User::factory()->create(['phone' => '+221770000000', 'phone_verified_at' => now()]);
        Sanctum::actingAs($user);

        $payload = $this->defaultPayload();
        $payload['phone_otp'] = ['phone' => '+221 77 000 00 00'];

        $this->postJson('/api/host/individual/onboard', $payload)->assertStatus(201);
    }

    /** TCK-3955 — l'hôte des tests est celui que l'espace individuel crée, et son bien est dans SON agence. */
    public function test_l_hote_de_la_fabrique_est_celui_que_l_assistant_cree(): void
    {
        $reel = User::factory()->create();
        app(HostIndividualOnboardingService::class)->autoOnboard($reel);
        $fabrique = User::factory()->hoteIndividuel()->create();

        $portrait = function (User $hote): array {
            $agence = Agency::query()->where('primary_admin_id', $hote->id)->sole();

            return [
                'kind' => $agence->kind,
                'status' => $agence->status,
                'bailleur' => OwnerProfile::query()->where('user_id', $hote->id)->get()
                    ->map(fn (OwnerProfile $p) => [$p->agency_id === $agence->id, $p->status])->all(),
                'administrateur' => AgencyAdminProfile::query()->where('user_id', $hote->id)->get()
                    ->map(fn (AgencyAdminProfile $p) => [$p->agency_id === $agence->id, $p->status])->all(),
            ];
        };

        $this->assertSame([[true, OwnerProfileStatus::Active]], $portrait($reel)['bailleur']);
        $this->assertSame($portrait($reel), $portrait($fabrique));

        $bien = Property::factory()->deLHote($fabrique)->create();
        $this->assertSame($fabrique->id, $bien->user_id);
        $this->assertSame(Agency::query()->where('primary_admin_id', $fabrique->id)->value('id'), $bien->agency_id);
    }
}
