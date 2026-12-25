<?php

namespace App\Services\Auth;

use App\Domain\Notifications\NotificationCode;
use App\Models\User;
use App\Services\Model\NotificationService;

/** P296.06 (TCK-3602, ADR-0033) — les comptes Google et Facebook rattachés à un compte Takussan. */
class ComptesSociaux
{
    public function __construct(private readonly NotificationService $notifications) {}

    /** @return list<string> */
    public function lies(User $user): array
    {
        return array_values(array_filter(
            OAuthProvisioningService::SUPPORTED_PROVIDERS,
            fn (string $fournisseur): bool => $user->getAttribute($fournisseur.'_id') !== null,
        ));
    }

    /**
     * Après une réinitialisation du mot de passe : qui a reçu le lien a prouvé la boîte. Un compte social posé sur une
     * adresse que personne n'avait vérifiée n'avait rien prouvé, et ne garde pas l'entrée du compte repris.
     */
    public function detacherApresReinitialisation(User $user): void
    {
        $lies = $this->lies($user);
        if ($user->hasVerifiedEmail() || $lies === []) {
            return;
        }

        $this->detacher($user, $lies, 'password_reset');
        $this->notifications->send($user, NotificationCode::AccountSocialUnlinked, []);
    }

    /**
     * Journalisé par le nom du fournisseur, jamais par l'identifiant.
     *
     * @param  list<string>  $fournisseurs
     */
    private function detacher(User $user, array $fournisseurs, string $source): void
    {
        $user->forceFill(array_fill_keys(array_map(fn (string $f): string => $f.'_id', $fournisseurs), null))->save();
        activity('User')
            ->performedOn($user)
            ->withProperties(['providers' => $fournisseurs, 'source' => $source])
            ->event('social_unlinked')
            ->log('social_unlinked');
    }
}
