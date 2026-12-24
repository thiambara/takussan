<?php

namespace App\Services\Auth;

use App\Models\User;
use App\Support\CaseInsensitive;
use Illuminate\Auth\Events\Registered;
use Illuminate\Support\Str;
use Laravel\Socialite\Contracts\User as SocialiteUser;

/**
 * Provider-agnostic OAuth user provisioning. Resolves an existing User by
 * {provider}_id, refuses to auto-link when only the email collides, and
 * otherwise creates a new User with an appropriate email-verified state.
 *
 * Used by Google (TCK-060) and Facebook (TCK-081). Extended per provider via
 * the $markEmailVerified flag. Apple was withdrawn (TCK-3365): `users.apple_id`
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
     * @param  bool  $markEmailVerified  When false, a freshly-created user
     *                                   is left unverified and the `Registered` event is dispatched to
     *                                   trigger the standard verification email (Facebook flow).
     */
    public function provision(
        string $provider,
        SocialiteUser $socialUser,
        bool $markEmailVerified = true,
    ): User {
        if (! in_array($provider, self::SUPPORTED_PROVIDERS, true)) {
            throw new \InvalidArgumentException("Unsupported OAuth provider: {$provider}");
        }

        $providerIdColumn = $provider.'_id';
        $providerId = $socialUser->getId();

        // 1. Trusted path: returning user already linked to this provider id.
        $user = User::where($providerIdColumn, $providerId)->first();
        if ($user !== null) {
            return $user;
        }

        // 2. Email collision: an account with the same email exists but was
        //    never linked to this provider. We refuse to auto-link to prevent
        //    account takeover when a provider returns an unverified or
        //    attacker-controlled email.
        //    TCK-1288 (P92.06) — comparé replié, comme `User::setEmailAttribute` l'écrit : une
        //    casse mixte passait le contrôle puis heurtait l'index unique (500).
        $email = $socialUser->getEmail();
        if ($email !== null && User::query()
            ->whereRaw(CaseInsensitive::sql('email').' = ?', [CaseInsensitive::fold(trim($email))])
            ->exists()) {
            abort_code(409, 'auth.oauth_email_taken');
        }

        // 3. Truly new user: create and (optionally) mark email as verified.
        [$firstName, $lastName] = $this->resolveName($socialUser);

        // DB schema requires NOT-NULL first_name/last_name. When the
        // provider tells us nothing (Facebook without public_profile scope),
        // we store empty strings and let the onboarding flow prompt the user to complete them.
        $attributes = [
            'first_name' => $firstName ?? '',
            'last_name' => $lastName ?? '',
            'email' => $email,
            'type' => 'individual',
            $providerIdColumn => $providerId,
            'password' => bcrypt(Str::random(32)),
            // P296.03 (TCK-3490) — la langue du visiteur, comme les autres inscriptions (TCK-689).
            'preferred_language' => app()->getLocale(),
        ];

        $user = User::create($attributes);

        if ($markEmailVerified) {
            $user->forceFill(['email_verified_at' => now()])->save();
        } else {
            // Unverified flow (e.g. Facebook): dispatch Registered so the
            // existing verification listener sends the email.
            event(new Registered($user));
        }

        return $user;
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
