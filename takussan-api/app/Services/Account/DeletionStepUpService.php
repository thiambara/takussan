<?php

namespace App\Services\Account;

use App\Http\Requests\Auth\RequestAccountDeletionRequest;
use App\Models\User;
use App\Notifications\AccountDeletionStepUpCodeNotification;
use App\Services\Auth\PhoneVerificationService;
use Illuminate\Notifications\Notification;

/**
 * TCK-272 — step-up par code e-mail, pour les comptes dont le mot de passe
 * en base est une valeur machine ({@see User::hasUsablePassword()}).
 *
 * Le mécanisme est **calqué sur {@see PhoneVerificationService}**,
 * délibérément et à l'identique : code à 6 chiffres, stocké en cache sous
 * une clé par utilisateur, TTL 5 minutes, renvoi limité à 1 / 60 s par une
 * seconde clé, vérification par `hash_equals` puis `forget()` — donc usage
 * unique. Le produit sait déjà faire exactement cela ; on n'invente pas un
 * second patron d'OTP.
 *
 * Deux écarts assumés par rapport au modèle :
 *  1. Le canal est l'e-mail, pas le SMS. `PhoneVerificationService::sendSms()`
 *     n'est branché sur AUCUN driver (il journalise le code), et le
 *     provisioning OAuth ne renseigne jamais `phone` : un step-up SMS serait
 *     ici un mécanisme sans transport ET sans destinataire. `users.email`,
 *     lui, est NOT NULL pour tout le monde.
 *     ⚠ Périmé depuis TCK-589 : un compte créé par téléphone n'a pas d'e-mail,
 *     et son code part par SMS — derrière la porte commune des codes
 *     ({@see PhoneVerificationService::reserveCodeDelivery()} : indicatif servi,
 *     plafond global du jour).
 *  2. La vérification est scindée en {@see verifyCode()} (lit, ne consomme
 *     pas) et {@see consumeCode()} (efface). Voir
 *     `RequestAccountDeletionRequest` : le code
 *     ne doit pas être brûlé par un échec 2FA ou par le pré-contrôle des
 *     obligations, sans quoi l'utilisateur perd son code sans rien avoir
 *     supprimé et réémet en boucle. La consommation reste dans la MÊME
 *     requête que la suppression, donc sans fenêtre de rejeu utile.
 */
class DeletionStepUpService extends CodeDeConfirmation
{
    protected function geste(): string
    {
        return 'deletion-step-up';
    }

    protected function texteSms(): string
    {
        return 'auth.phone.deletion_code';
    }

    protected function evenementSms(): string
    {
        return 'account_deletion_step_up';
    }

    protected function courriel(string $code, int $minutes): Notification
    {
        return new AccountDeletionStepUpCodeNotification($code, $minutes);
    }
}
