<?php

namespace Tests\Feature\Onboarding;

use App\Models\Activity;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\Profiles\ServiceProviderProfile;
use App\Models\User;
use App\Services\Auth\PhoneVerificationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Routing\Middleware\ThrottleRequests;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use RuntimeException;
use Tests\Support\ReadsPhoneCodes;
use Tests\TestCase;

/**
 * Le code du téléphone à la fin d'un assistant d'accueil ({@see PhoneVerificationService::withAccountCode()}) :
 * consommé avec la transaction réussie, rendu si elle échoue (ADR-0033, amendement du 2026-12-25 ; P308.07, TCK-3642).
 */
class CodeDeLAssistantTest extends TestCase
{
    use ReadsPhoneCodes, RefreshDatabase;

    /** @param  class-string|null  $profil */
    #[DataProvider('assistants')]
    public function test_une_panne_laisse_le_meme_code_servir_une_seule_fois(string $route, ?string $profil, string $dernierEvenement): void
    {
        $this->withoutMiddleware(ThrottleRequests::class);
        $user = User::factory()->create(['phone' => '+221770000000', 'phone_verified_at' => null]);
        Sanctum::actingAs($user);
        $code = $this->issuePhoneCode($user);
        $corps = $this->corps($user, $profil, $code);

        // La dernière écriture de la transaction échoue, une fois.
        $panne = true;
        Activity::creating(function (Activity $activite) use (&$panne, $dernierEvenement): void {
            if ($panne && $activite->event === $dernierEvenement) {
                $panne = false;
                throw new RuntimeException('Panne provoquée (test).');
            }
        });

        $this->postJson($route, $corps)->assertStatus(500);
        $this->assertFalse($panne);
        $this->assertNull($user->fresh()->phone_verified_at);

        Sanctum::actingAs($user->fresh());
        $this->assertTrue($this->postJson($route, $corps)->isSuccessful());
        $this->assertNotNull($user->fresh()->phone_verified_at);
        $this->assertFalse(app(PhoneVerificationService::class)->verifyOtp($user->fresh(), $code));
    }

    /**
     * P366.01 (TCK-4066) — aucun code ne part vers cet indicatif : l'invité qui a une adresse termine son accueil sans code,
     * et son numéro reste non vérifié.
     *
     * @param  class-string|null  $profil
     */
    #[DataProvider('assistants')]
    public function test_un_invite_a_l_etranger_termine_son_accueil_sans_code(string $route, ?string $profil, string $dernierEvenement): void
    {
        $user = User::factory()->create(['phone' => '+33612345678', 'phone_verified_at' => null]);
        Sanctum::actingAs($user);
        $corps = $this->corps($user, $profil, '');
        unset($corps['phone_otp']);
        $etat = $profil === null ? null : $profil::query()->where('user_id', $user->id)->first();
        $etat?->forceFill(['status' => 'draft'])->save();

        $reponse = $this->postJson($route, $corps);

        if ($profil === null) {
            // L'hôte publie sous son numéro : le code reste exigé.
            $reponse->assertStatus(422);

            return;
        }
        $this->assertTrue($reponse->isSuccessful(), (string) $reponse->getContent());
        $this->assertSame('active', $etat->fresh()->status->value);
        $this->assertNull($user->fresh()->phone_verified_at);
    }

    /** P366.01 — un numéro servi, ou un compte sans adresse, garde le code obligatoire. */
    public function test_le_code_reste_exige_quand_il_peut_partir_ou_sans_adresse(): void
    {
        foreach ([['phone' => '+221770000000'], ['phone' => '+33612345678', 'email' => null]] as $compte) {
            $user = User::factory()->create($compte + ['phone_verified_at' => null]);
            Sanctum::actingAs($user);
            $corps = $this->corps($user, OwnerProfile::class, '');
            unset($corps['phone_otp']);

            $this->postJson('/api/owner/onboard/complete', $corps)->assertStatus(422);
        }
    }

    /** @return array<string, array{string, class-string|null, string}> */
    public static function assistants(): array
    {
        return [
            'bailleur' => ['/api/owner/onboard/complete', OwnerProfile::class, 'owner_onboarding_completed'],
            'agent' => ['/api/agent/onboard/complete', AgentProfile::class, 'agent_onboarding_completed'],
            'prestataire' => ['/api/service-provider/onboard/complete', ServiceProviderProfile::class, 'sp_onboarding_completed'],
            'hôte particulier' => ['/api/host/individual/onboard', null, 'host_individual_onboarded'],
        ];
    }

    /**
     * @param  class-string|null  $profil
     * @return array<string, mixed>
     */
    private function corps(User $user, ?string $profil, string $code): array
    {
        $otp = ['phone_otp' => ['phone' => $user->phone, 'code' => $code]];

        return $profil === null
            ? $otp + ['agency' => ['name' => 'Espace de Awa', 'primary_city' => 'Dakar', 'currency' => 'XOF'], 'preferences' => ['primary_property_type' => 'apartment'], 'cgu_accepted' => true]
            : $otp + [($profil === ServiceProviderProfile::class ? 'sp_profile' : Str::snake(class_basename($profil))).'_id' => $profil::factory()->create(['user_id' => $user->id])->id];
    }
}
