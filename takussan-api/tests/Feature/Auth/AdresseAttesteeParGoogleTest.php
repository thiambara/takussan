<?php

namespace Tests\Feature\Auth;

use App\Models\User;
use App\Notifications\RegistrationConfirmationNotification;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\Support\RetourDuFournisseur;
use Tests\TestCase;

/** P296.05 (TCK-3590, ADR-0033) — une adresse n'est vérifiée que si le fournisseur l'atteste. */
class AdresseAttesteeParGoogleTest extends TestCase
{
    use RefreshDatabase;
    use RetourDuFournisseur;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
    }

    public function test_une_adresse_attestee_nait_verifiee_sans_courriel(): void
    {
        $this->retourAvecProfil('google', $this->profilGoogle('g-1', 'awa@example.com', true))->assertOk();

        $compte = User::query()->where('google_id', 'g-1')->sole();
        $this->assertNotNull($compte->email_verified_at);
        Notification::assertNotSentTo($compte, RegistrationConfirmationNotification::class);
    }

    #[TestWith([false])]
    #[TestWith([null])]
    #[TestWith(['true'])]
    #[TestWith([1])]
    public function test_sans_attestation_stricte_l_adresse_reste_a_verifier(mixed $atteste): void
    {
        $this->retourAvecProfil('google', $this->profilGoogle('g-2', 'awa@example.com', $atteste))->assertOk();

        $compte = User::query()->where('google_id', 'g-2')->sole();
        $this->assertSame('awa@example.com', $compte->email);
        $this->assertNull($compte->email_verified_at);
        Notification::assertSentTo($compte, RegistrationConfirmationNotification::class);
    }

    public function test_un_compte_deja_lie_ne_change_pas(): void
    {
        $verifie = User::factory()->create(['google_id' => 'g-3', 'email_verified_at' => now()->subYear()]);
        $avant = $verifie->fresh()->email_verified_at;

        $this->retourAvecProfil('google', $this->profilGoogle('g-3', $verifie->email, false))->assertOk();

        $this->assertEquals($avant, $verifie->fresh()->email_verified_at);
    }
}
