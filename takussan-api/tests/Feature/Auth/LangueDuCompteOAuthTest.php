<?php

namespace Tests\Feature\Auth;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Notification;
use Laravel\Socialite\Contracts\User as SocialiteUser;
use Laravel\Socialite\Facades\Socialite;
use Mockery;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\TestCase;

/** P296.03 (TCK-3490) — un compte ouvert par Google ou Facebook porte la langue du visiteur, comme les autres inscriptions. */
class LangueDuCompteOAuthTest extends TestCase
{
    use RefreshDatabase;

    #[TestWith(['google', 'en'])]
    #[TestWith(['google', 'fr'])]
    #[TestWith(['facebook', 'en'])]
    public function test_le_compte_neuf_porte_la_langue_de_la_requete(string $fournisseur, string $langue): void
    {
        $this->retourDe($fournisseur, 'neuf-1', 'neuf@example.com', $langue);

        $compte = User::query()->where($fournisseur.'_id', 'neuf-1')->sole();
        $this->assertSame($langue, $compte->preferred_language);
        $this->assertSame($langue, $compte->preferredLocale());
    }

    public function test_un_compte_deja_lie_garde_sa_langue(): void
    {
        $compte = User::factory()->create(['google_id' => 'connu-1', 'preferred_language' => 'fr']);

        $this->retourDe('google', 'connu-1', $compte->email, 'en');

        $this->assertSame('fr', $compte->fresh()->preferred_language);
    }

    private function retourDe(string $fournisseur, string $id, string $email, string $langue): void
    {
        Notification::fake();
        config([
            "services.{$fournisseur}.client_id" => 'test-client-id',
            "services.{$fournisseur}.client_secret" => 'test-secret',
            "services.{$fournisseur}.redirect" => "http://localhost/api/auth/oauth/{$fournisseur}/callback",
        ]);
        Cache::put('oauth_state:valid', ['provider' => $fournisseur], now()->addMinutes(5));

        $social = Mockery::mock(SocialiteUser::class);
        $social->shouldReceive('getId')->andReturn($id);
        $social->shouldReceive('getEmail')->andReturn($email);
        $social->shouldReceive('getName')->andReturn('Awa Ndiaye');
        $pilote = Mockery::mock();
        $pilote->shouldReceive('stateless', 'fields', 'scopes')->andReturnSelf();
        $pilote->shouldReceive('user')->andReturn($social);
        Socialite::shouldReceive('driver')->andReturn($pilote);

        $this->withHeader('Accept-Language', $langue)
            ->getJson("/api/auth/oauth/{$fournisseur}/callback?code=abc&state=valid")
            ->assertOk();
    }
}
