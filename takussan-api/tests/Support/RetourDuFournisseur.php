<?php

namespace Tests\Support;

use GuzzleHttp\Handler\MockHandler;
use GuzzleHttp\HandlerStack;
use GuzzleHttp\Middleware;
use GuzzleHttp\Psr7\Response;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Laravel\Socialite\Facades\Socialite;

/**
 * Angle 296 — le retour de Google ou de Facebook par le VRAI pilote Socialite ; seul le réseau du fournisseur est doublé.
 * Un double de `SocialiteUser` ne porte ni la réponse brute (`email_verified`) ni les délais du client HTTP.
 */
trait RetourDuFournisseur
{
    /** @var list<array{options: array<string, mixed>}> les appels partis chez le fournisseur. */
    protected array $appelsAuFournisseur = [];

    protected function configurerLeFournisseur(string $fournisseur): void
    {
        config([
            "services.{$fournisseur}.client_id" => 'test-client-id',
            "services.{$fournisseur}.client_secret" => 'test-secret',
            "services.{$fournisseur}.redirect" => "http://localhost/api/auth/oauth/{$fournisseur}/callback",
        ]);
    }

    /** @param  array<string, mixed>  $profil  la réponse du fournisseur au profil. */
    protected function retourAvecProfil(string $fournisseur, array $profil): TestResponse
    {
        return $this->retourAvecReponses($fournisseur, [
            new Response(200, [], (string) json_encode(['access_token' => 'jeton-du-fournisseur', 'expires_in' => 3600])),
            new Response(200, [], (string) json_encode($profil)),
        ]);
    }

    /** @param  list<mixed>  $reponses */
    protected function retourAvecReponses(string $fournisseur, array $reponses): TestResponse
    {
        $this->doublerLeReseau($fournisseur, $reponses);
        $state = Str::random(40);
        Cache::put('oauth_state:'.$state, ['provider' => $fournisseur], now()->addMinutes(5));

        return $this->getJson("/api/auth/oauth/{$fournisseur}/callback?code=abc&state={$state}");
    }

    /** @param  list<mixed>  $reponses */
    protected function doublerLeReseau(string $fournisseur, array $reponses): void
    {
        $this->configurerLeFournisseur($fournisseur);
        $pile = HandlerStack::create(new MockHandler($reponses));
        $pile->push(Middleware::history($this->appelsAuFournisseur));
        config(["services.{$fournisseur}.guzzle.handler" => $pile]);
        // Le gestionnaire garde le pilote construit avec la configuration d'avant.
        Socialite::forgetDrivers();
    }

    /** @return array<string, mixed> */
    protected function profilGoogle(string $id, ?string $email, mixed $atteste = true): array
    {
        return array_filter(
            ['sub' => $id, 'name' => 'Awa Ndiaye', 'email' => $email, 'email_verified' => $atteste],
            fn (mixed $valeur): bool => $valeur !== null,
        );
    }
}
