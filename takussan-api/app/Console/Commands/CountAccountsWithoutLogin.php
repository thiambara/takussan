<?php

namespace App\Console\Commands;

use App\Models\Enums\InvitationStatus;
use App\Models\Enums\UserStatus;
use App\Models\Invitation;
use App\Models\User;
use App\Services\Auth\PhoneVerificationService;
use Illuminate\Console\Command;

/**
 * TCK-3859 (P329.02, ADR-0033, amendement du 2026-12-26) — compte les comptes nés sans voie d'entrée : ni adresse
 * e-mail, ni fournisseur social, et un numéro que la connexion par code ne sert pas (non vérifié, indicatif hors de
 * `sms.otp_allowed_country_codes`, ou connexion par numéro éteinte). Lecture seule : rien n'est modifié, et seuls des
 * comptes sortent, jamais un numéro ni un identifiant.
 */
class CountAccountsWithoutLogin extends Command
{
    protected $signature = 'account:count-without-login';

    protected $description = 'Count live accounts that have no way to sign in (read-only).';

    public function handle(): int
    {
        $total = 0;
        $nesDUneInvitation = 0;

        User::query()
            ->select(['id', 'phone', 'phone_verified_at'])
            ->where('status', '!=', UserStatus::Deleted)
            ->whereNull(['email', 'google_id', 'facebook_id', 'apple_id'])
            ->chunkById(500, function ($comptes) use (&$total, &$nesDUneInvitation): void {
                $sansVoie = $comptes->reject(fn (User $compte): bool => $this->entreParSonNumero($compte))->modelKeys();
                $total += count($sansVoie);
                $nesDUneInvitation += Invitation::query()
                    ->where('status', InvitationStatus::Accepted)
                    ->whereIn('invited_user_id', $sansVoie)
                    ->distinct()
                    ->count('invited_user_id');
            });

        $this->info("account:count-without-login — sans_voie={$total} dont_invitation_acceptee={$nesDUneInvitation}");

        return self::SUCCESS;
    }

    private function entreParSonNumero(User $compte): bool
    {
        return (bool) config('auth.phone_login.enabled')
            && $compte->phone !== null
            && $compte->phone_verified_at !== null
            && PhoneVerificationService::countryAllowed((string) $compte->phone);
    }
}
