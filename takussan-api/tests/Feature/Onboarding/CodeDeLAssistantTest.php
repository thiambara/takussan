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
