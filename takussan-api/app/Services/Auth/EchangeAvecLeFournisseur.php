<?php

namespace App\Services\Auth;

use GuzzleHttp\Exception\ClientException;
use GuzzleHttp\Exception\GuzzleException;
use Illuminate\Support\Facades\Log;
use Laravel\Socialite\Contracts\User as SocialiteUser;
use Laravel\Socialite\Facades\Socialite;

/**
 * P296.08 (TCK-3588) — l'échange du `code` contre un profil, chez Google ou Facebook. Ses délais sont dans
 * `config/services.php`. Un refus (4xx : code expiré, déjà échangé) rend 422, une panne ou un délai dépassé rend 502 :
 * aucun des deux n'est une erreur de l'API.
 */
final class EchangeAvecLeFournisseur
{
    public function profil(string $fournisseur): SocialiteUser
    {
        try {
            $profil = Socialite::driver($fournisseur)->stateless()->user();
        } catch (ClientException $e) {
            $this->journaliser($fournisseur, $e->getResponse()->getStatusCode());
            abort_code(422, 'auth.oauth_state_invalid');
        } catch (GuzzleException) {
            $this->journaliser($fournisseur, null);
            abort_code(502, 'http.bad_gateway');
        }

        // Une réponse sans identifiant ne désigne personne : cherchée telle quelle (`where(…, null)`), elle trouverait
        // le premier compte qui n'a pas de compte social.
        abort_code_if((string) $profil->getId() === '', 502, 'http.bad_gateway');

        return $profil;
    }

    /** Ni le message ni l'URL de l'exception : ils portent le `code` et le jeton du fournisseur. */
    private function journaliser(string $fournisseur, ?int $statut): void
    {
        Log::warning('oauth_exchange_failed', ['provider' => $fournisseur, 'status' => $statut]);
    }
}
