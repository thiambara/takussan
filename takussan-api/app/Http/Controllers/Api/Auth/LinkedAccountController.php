<?php

namespace App\Http\Controllers\Api\Auth;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Auth\CallbackOAuthRequest;
use App\Http\Requests\Auth\LinkedAccountProofRequest;
use App\Models\User;
use App\Services\Account\LinkedAccountStepUpService;
use App\Services\Auth\ComptesSociaux;
use App\Services\Auth\EchangeAvecLeFournisseur;
use App\Services\Auth\OAuthProviderConfiguration;
use App\Services\Auth\OAuthProvisioningService;
use App\Services\Auth\TwoFactorService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Laravel\Socialite\Facades\Socialite;

/**
 * P296.06 (TCK-3602, ADR-0033, amendement du 2026-12-25) — « Comptes connectés » : voir, lier, détacher.
 *
 * La preuve est celle de la suppression du compte : le mot de passe s'il est connu, sinon un code à l'adresse ou au numéro
 * vérifié, et le second facteur en plus quand il est actif. Le serveur choisit, jamais la requête.
 */
class LinkedAccountController extends Controller
{
    /** Distinct de `oauth_state:` (connexion) : un `state` de liaison n'ouvre pas de session, et l'inverse ne lie rien. */
    private const STATE = 'oauth_link_state:';

    public function __construct(
        private readonly ComptesSociaux $comptes,
        private readonly OAuthProviderConfiguration $configuration,
        private readonly LinkedAccountStepUpService $codes,
        private readonly TwoFactorService $twoFactor,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $user = $this->compte($request);
        $lies = $this->comptes->lies($user);

        return $this->json(['data' => [
            'accounts' => array_map(fn (string $fournisseur): array => [
                'provider' => $fournisseur,
                'configured' => $this->configuration->isConfigured($fournisseur),
                'linked' => in_array($fournisseur, $lies, true),
                'removable' => in_array($fournisseur, $lies, true) && $this->comptes->detachable($user, $fournisseur),
            ], OAuthProvisioningService::SUPPORTED_PROVIDERS),
            // `null` : ni mot de passe, ni adresse, ni numéro vérifié pour recevoir un code.
            'proof' => match (true) {
                $user->hasUsablePassword() => 'password',
                $this->codes->peutRecevoirUnCode($user) => 'code',
                default => null,
            },
            'two_factor_required' => (bool) $user->two_factor_enabled,
        ]]);
    }

    /** Le 202 ne dit pas si un délai de renvoi court encore, comme pour la suppression du compte. */
    public function sendCode(Request $request): JsonResponse
    {
        $user = $this->compte($request);
        abort_code_if($user->hasUsablePassword(), 422, 'linked_accounts.password_expected');
        abort_code_unless($this->codes->peutRecevoirUnCode($user), 422, 'linked_accounts.no_channel');

        $this->codes->sendCode($user);

        return $this->json(['data' => ['expires_in_seconds' => LinkedAccountStepUpService::CODE_TTL_SECONDS]], 202);
    }

    public function redirect(string $provider, LinkedAccountProofRequest $request): JsonResponse
    {
        abort_code_unless($this->configuration->isConfigured($provider), 422, 'auth.oauth_not_configured');
        $user = $this->compte($request);
        abort_code_if(in_array($provider, $this->comptes->lies($user), true), 409, 'linked_accounts.already_linked');
        $this->exigerLaPreuve($request, $user);
        $this->codes->consumeCode($user);

        $state = Str::random(40);
        Cache::put(self::STATE.$state, ['provider' => $provider, 'user_id' => $user->getKey()], now()->addMinutes(10));

        return $this->json(['data' => [
            'redirect_url' => Socialite::driver($provider)->stateless()->with(['state' => $state])->redirect()->getTargetUrl(),
        ]]);
    }

    /** Le retour du fournisseur : la preuve a été donnée au départ, et le `state` ne vaut que pour ce compte. */
    public function store(string $provider, CallbackOAuthRequest $request, EchangeAvecLeFournisseur $echange): JsonResponse
    {
        abort_code_unless($this->configuration->isConfigured($provider), 422, 'auth.oauth_not_configured');
        $user = $this->compte($request);
        $depart = Cache::pull(self::STATE.$request->validated('state'));
        abort_code_unless(
            is_array($depart) && $depart['provider'] === $provider && $depart['user_id'] === $user->getKey(),
            422,
            'auth.oauth_state_invalid',
        );

        $this->comptes->lier($user, $provider, (string) $echange->profil($provider)->getId());

        return $this->json(['data' => ['provider' => $provider, 'linked' => true]]);
    }

    public function destroy(string $provider, LinkedAccountProofRequest $request): JsonResponse
    {
        $user = $this->compte($request);
        $this->exigerLaPreuve($request, $user);
        $this->comptes->detacherSurDemande($user, $provider, fn () => $this->codes->consumeCode($user));

        return $this->json(null, 204);
    }

    /** Les essais sont bornés par la route (`throttle`) : ni le mot de passe ni le code ne se devinent d'ici. */
    private function exigerLaPreuve(LinkedAccountProofRequest $request, User $user): void
    {
        $possession = $user->hasUsablePassword()
            ? Hash::check((string) $request->validated('current_password'), (string) $user->getAuthPassword())
            : $this->codes->verifyCode($user, (string) $request->validated('code'));
        abort_code_unless($possession, 403, 'linked_accounts.proof_invalid');

        if ($user->two_factor_enabled) {
            $facteur = (string) $request->validated('two_factor_code');
            abort_code_unless(
                $facteur !== '' && $this->twoFactor->verifyCodeForUser($user, (string) $user->two_factor_secret, $facteur),
                403,
                'linked_accounts.two_factor_invalid',
            );
        }
    }

    private function compte(Request $request): User
    {
        /** @var User */
        return $request->user();
    }
}
