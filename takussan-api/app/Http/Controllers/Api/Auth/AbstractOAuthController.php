<?php

namespace App\Http\Controllers\Api\Auth;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\Auth\OAuthCallbackRequest;
use App\Services\Auth\EchangeAvecLeFournisseur;
use App\Services\Auth\OAuthProviderConfiguration;
use App\Services\Auth\OAuthProvisioningService;
use App\Services\Auth\OAuthSessionOpener;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Str;
use Laravel\Socialite\Facades\Socialite;

/**
 * OAuth redirect/callback plumbing for the providers that have their own
 * controller (TCK-081) — Facebook only since Apple was withdrawn (TCK-3365).
 * Each subclass declares its provider string and its email-verified flag.
 */
abstract class AbstractOAuthController extends Controller
{
    public function __construct(
        protected readonly OAuthProvisioningService $provisioning,
        protected readonly OAuthProviderConfiguration $configuration,
        protected readonly EchangeAvecLeFournisseur $echange,
    ) {}

    /**
     * Socialite driver name (e.g. "facebook"). MUST be one of
     * OAuthProvisioningService::SUPPORTED_PROVIDERS.
     */
    abstract protected function provider(): string;

    /**
     * Whether freshly-created users should be flagged as email-verified.
     * Facebook → false.
     */
    abstract protected function markEmailVerified(): bool;

    public function redirect(): JsonResponse
    {
        abort_code_unless($this->configuration->isConfigured($this->provider()), 422, 'auth.oauth_not_configured');

        $state = Str::random(40);
        Cache::put(
            'oauth_state:'.$state,
            ['provider' => $this->provider()],
            now()->addMinutes(10),
        );

        $url = Socialite::driver($this->provider())
            ->stateless()
            ->with(['state' => $state])
            ->redirect()
            ->getTargetUrl();

        return $this->json(['data' => ['redirect_url' => $url]]);
    }

    public function callback(OAuthCallbackRequest $request): JsonResponse
    {
        abort_code_unless($this->configuration->isConfigured($this->provider()), 422, 'auth.oauth_not_configured');

        $cached = Cache::pull('oauth_state:'.$request->input('state'));
        abort_code_unless(
            $cached && ($cached['provider'] ?? null) === $this->provider(),
            422,
            'auth.oauth_state_invalid',
        );

        $socialUser = $this->echange->profil($this->provider());

        $user = $this->provisioning->provision(
            $this->provider(),
            $socialUser,
            markEmailVerified: $this->markEmailVerified(),
        );

        // TCK-589 — B2 : un compte à 2FA reçoit un défi, pas un jeton.
        return app(OAuthSessionOpener::class)->open($user, $this->provider().'-oauth', $request);
    }
}
