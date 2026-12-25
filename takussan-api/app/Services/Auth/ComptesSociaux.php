<?php

namespace App\Services\Auth;

use App\Domain\Notifications\NotificationCode;
use App\Models\User;
use App\Services\Model\NotificationService;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;

/** P296.06 (TCK-3602, ADR-0033) — les comptes Google et Facebook rattachés à un compte Takussan. */
class ComptesSociaux
{
    public function __construct(
        private readonly NotificationService $notifications,
        private readonly OAuthProviderConfiguration $configuration,
    ) {}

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

    /** Reste-t-il une façon d'entrer sans ce fournisseur ? Celles que la porte accepte aujourd'hui, et elles seules. */
    public function detachable(User $user, string $fournisseur): bool
    {
        $autres = array_filter(
            $this->lies($user),
            fn (string $f): bool => $f !== $fournisseur && $this->configuration->isConfigured($f),
        );

        return $autres !== []
            || ($user->hasUsablePassword() && $user->email !== null)
            || ($user->phone !== null && $user->phone_verified_at !== null && (bool) config('auth.phone_login.enabled'));
    }

    /**
     * @param  callable(): void  $avantDEcrire  la consommation de la preuve : rien ne la brûle si le geste est refusé.
     */
    public function detacherSurDemande(User $user, string $fournisseur, callable $avantDEcrire): void
    {
        // Sous verrou : deux détachements en même temps se verraient chacun une autre voie.
        DB::transaction(function () use ($user, $fournisseur, $avantDEcrire): void {
            $compte = User::query()->lockForUpdate()->findOrFail($user->getKey());
            abort_code_unless($this->detachable($compte, $fournisseur), 409, 'linked_accounts.last_way_in');
            $avantDEcrire();
            if ($compte->getAttribute($fournisseur.'_id') !== null) {
                $this->detacher($compte, [$fournisseur], 'profile');
            }
        });
    }

    /** Hors d'ici, aucun compte social ne se rattache à un compte existant, et jamais par l'adresse. */
    public function lier(User $user, string $fournisseur, string $identifiant): void
    {
        try {
            DB::transaction(function () use ($user, $fournisseur, $identifiant): void {
                $compte = User::query()->lockForUpdate()->findOrFail($user->getKey());
                abort_code_unless($compte->getAttribute($fournisseur.'_id') === null, 409, 'linked_accounts.already_linked');
                $compte->forceFill([$fournisseur.'_id' => $identifiant])->save();
                $this->journaliser($compte, 'social_linked', [$fournisseur], 'profile');
            });
        } catch (UniqueConstraintViolationException) {
            abort_code(409, 'linked_accounts.taken');
        }
    }

    /**
     * Journalisé par le nom du fournisseur, jamais par l'identifiant.
     *
     * @param  list<string>  $fournisseurs
     */
    private function detacher(User $user, array $fournisseurs, string $source): void
    {
        $user->forceFill(array_fill_keys(array_map(fn (string $f): string => $f.'_id', $fournisseurs), null))->save();
        $this->journaliser($user, 'social_unlinked', $fournisseurs, $source);
    }

    /** @param  list<string>  $fournisseurs */
    private function journaliser(User $user, string $geste, array $fournisseurs, string $source): void
    {
        activity('User')
            ->performedOn($user)
            ->withProperties(['providers' => $fournisseurs, 'source' => $source])
            ->event($geste)
            ->log($geste);
    }
}
