<?php

namespace App\Services\Auth;

use App\Models\User;
use App\Support\CaseInsensitive;
use Illuminate\Auth\Events\Registered;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Laravel\Socialite\AbstractUser as ProfilSocialite;
use Laravel\Socialite\Contracts\User as SocialiteUser;

/**
 * Provider-agnostic OAuth user provisioning. Resolves an existing User by
 * {provider}_id, refuses to auto-link when only the email collides, and
 * otherwise creates a new User with an appropriate email-verified state.
 *
 * Used by Google (TCK-060) and Facebook (TCK-081). Apple was withdrawn (TCK-3365): `users.apple_id`
 * stays, no longer read or written here.
 */
class OAuthProvisioningService
{
    /**
     * Supported providers. The column `{provider}_id` MUST exist on
     * `users` for each entry.
     *
     * @var list<string>
     */
    public const SUPPORTED_PROVIDERS = ['google', 'facebook'];

    /**
     * @param  string  $provider  One of {@see self::SUPPORTED_PROVIDERS}.
     */
    public function provision(string $provider, SocialiteUser $socialUser): User
    {
        if (! in_array($provider, self::SUPPORTED_PROVIDERS, true)) {
            throw new \InvalidArgumentException("Unsupported OAuth provider: {$provider}");
        }

        $providerIdColumn = $provider.'_id';
        $providerId = (string) $socialUser->getId();

        // 1. Trusted path: returning user already linked to this provider id.
        $user = User::where($providerIdColumn, $providerId)->first();
        if ($user !== null) {
            return $user;
        }

        // P296.10 (TCK-3592) — un retour simultané a pu créer le compte entre-temps : l'index unique refuse le second,
        // qui entre dans le compte du premier. Sans ce compte, c'est l'adresse qu'un autre vient de prendre.
        try {
            $user = DB::transaction(fn (): User => $this->creer($providerIdColumn, $providerId, $socialUser));
        } catch (UniqueConstraintViolationException) {
            return User::where($providerIdColumn, $providerId)->first() ?? abort_code(409, 'auth.oauth_email_taken');
        }

        if (! $user->wasRecentlyCreated) {
            return $user;
        }

        if ($this->adresseAttestee($provider, $socialUser)) {
            $user->forceFill(['email_verified_at' => now()])->save();
        } else {
            // L'adresse reste à prouver : `Registered` envoie le courriel de vérification.
            event(new Registered($user));
        }

        return $user;
    }

    private function creer(string $providerIdColumn, string $providerId, SocialiteUser $socialUser): User
    {
        // 2. Email collision: an account with the same email exists but was
        //    never linked to this provider. We refuse to auto-link to prevent
        //    account takeover when a provider returns an unverified or
        //    attacker-controlled email.
        //    TCK-1288 (P92.06) — comparé replié, comme `User::setEmailAttribute` l'écrit : une
        //    casse mixte passait le contrôle puis heurtait l'index unique (500).
        $email = $socialUser->getEmail();
        $porteur = $email === null ? null : User::query()
            ->whereRaw(CaseInsensitive::sql('email').' = ?', [CaseInsensitive::fold(trim($email))])
            ->first();
        if ($porteur !== null) {
            // Déjà le sien : l'autre retour l'a créé après la recherche par identifiant.
            if ($porteur->{$providerIdColumn} === $providerId) {
                return $porteur;
            }
            abort_code(409, 'auth.oauth_email_taken');
        }

        // 3. Truly new user: create and (optionally) mark email as verified.
        [$firstName, $lastName] = $this->resolveName($socialUser);

        // DB schema requires NOT-NULL first_name/last_name. When the
        // provider tells us nothing (Facebook without public_profile scope),
        // we store empty strings and let the onboarding flow prompt the user to complete them.
        return User::create([
            'first_name' => $firstName ?? '',
            'last_name' => $lastName ?? '',
            'email' => $email,
            'type' => 'individual',
            $providerIdColumn => $providerId,
            'password' => bcrypt(Str::random(32)),
            // P296.03 (TCK-3490) — la langue du visiteur, comme les autres inscriptions (TCK-689).
            'preferred_language' => app()->getLocale(),
        ]);
    }

    /**
     * P296.05 (TCK-3590, ADR-0033) — le fournisseur atteste-t-il l'adresse ? Google le dit par `email_verified`, et seul un
     * `true` strict vaut ; ce que rend Facebook n'est pas fiable (TCK-081), il n'atteste jamais.
     */
    private function adresseAttestee(string $provider, SocialiteUser $socialUser): bool
    {
        return $provider === 'google'
            && $socialUser instanceof ProfilSocialite
            && ($socialUser->getRaw()['email_verified'] ?? null) === true;
    }

    /**
     * @return array{0: ?string, 1: ?string}
     */
    private function resolveName(SocialiteUser $socialUser): array
    {
        $fullName = trim((string) $socialUser->getName());
        if ($fullName === '') {
            return [null, null];
        }

        $firstName = Str::beforeLast($fullName, ' ') ?: $fullName;
        $lastName = Str::contains($fullName, ' ') ? Str::afterLast($fullName, ' ') : null;

        return [$firstName, $lastName];
    }
}
