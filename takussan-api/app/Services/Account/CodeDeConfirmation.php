<?php

namespace App\Services\Account;

use App\Models\User;
use App\Notifications\LeaseSignatureCodeNotification;
use App\Services\Auth\OtpPreview;
use App\Services\Auth\PhoneVerificationService;
use App\Services\Lease\LeaseSignatureService;
use App\Services\Notifications\Sms\SmsRouterDriver;
use Illuminate\Contracts\Cache\Repository as CacheRepository;
use Illuminate\Notifications\Notification;

/**
 * Le code à 6 chiffres qui remplace le mot de passe d'un compte qui n'en a pas de connu, avant un geste sensible.
 * Tiré de {@see DeletionStepUpService} (TCK-272) quand l'écran « Comptes connectés » en a eu besoin (P296.06, TCK-3602) :
 * une classe par geste, un seul mécanisme.
 */
abstract class CodeDeConfirmation
{
    public const CODE_TTL_SECONDS = 300;        // 5 minutes

    public const RESEND_COOLDOWN_SECONDS = 60;  // 1 / 60s

    public function __construct(
        private readonly CacheRepository $cache,
        private readonly SmsRouterDriver $sms,
        private readonly PhoneVerificationService $phones,
    ) {}

    /** Le préfixe des clés de cache : le code d'un geste n'en ouvre jamais un autre. */
    abstract protected function geste(): string;

    /** La clé du texte SMS (`:code`, `:minutes`). */
    abstract protected function texteSms(): string;

    /** `event_type` du SMS, au journal des envois. */
    abstract protected function evenementSms(): string;

    abstract protected function courriel(string $code, int $minutes): Notification;

    public function canResend(User $user): bool
    {
        return ! $this->cache->has($this->cooldownKey($user));
    }

    /** P296.04 (TCK-3598) — une adresse, ou un numéro vérifié ; un compte Facebook sans adresse n'a ni l'une ni l'autre. */
    public function peutRecevoirUnCode(User $user): bool
    {
        return $user->email !== null || ($user->phone !== null && $user->phone_verified_at !== null);
    }

    /**
     * P339.07 (TCK-4013) — où part le code de ce compte : son canal et sa destination masquée, `null` si aucun ne peut partir.
     *
     * TCK-589 — un compte créé par téléphone n'a pas d'e-mail : le code part par SMS, au numéro VÉRIFIÉ. TCK-632 — ni d'e-mail
     * VÉRIFIÉ : l'adresse qu'il ajoute depuis son profil ne prend le relais qu'une fois son lien suivi. Une adresse mal saisie
     * recevrait sinon le code.
     *
     * @return array{channel: 'sms'|'mail', destination: string}|null
     */
    public function voie(User $user): ?array
    {
        return match (true) {
            ! $this->peutRecevoirUnCode($user) => null,
            $user->email_verified_at === null && $user->phone && $user->phone_verified_at !== null => [
                'channel' => LeaseSignatureCodeNotification::CHANNEL_SMS,
                'destination' => LeaseSignatureService::maskPhone((string) $user->phone),
            ],
            default => [
                'channel' => LeaseSignatureCodeNotification::CHANNEL_MAIL,
                'destination' => LeaseSignatureService::maskEmail((string) $user->email),
            ],
        };
    }

    /**
     * Génère + stocke un code frais, applique le cooldown, et notifie.
     * Rend `true` si un code est émis, `false` si le cooldown court encore ou si
     * la porte des codes SMS refuse — l'appelant répond quand même 202 pour ne
     * rien divulguer par le timing.
     *
     * P106.02 (TCK-1356) — ne rend jamais le code, dans aucun environnement : il
     * le rendait hors production pour les tests, et en production son `null`
     * valait aussi « code émis ». Les tests le lisent dans la notification
     * simulée ou le routeur SMS de test.
     */
    public function sendCode(User $user): bool
    {
        if (! $this->canResend($user)) {
            return false;
        }

        // Le SMS part directement par le routeur (jamais `SmsChannel`).
        $bySms = ($this->voie($user)['channel'] ?? null) === LeaseSignatureCodeNotification::CHANNEL_SMS;

        // Passe 2 (p2-2) — ce SMS passe la MÊME porte que tout code : indicatif servi et plafond
        // global du jour. Refusé, rien n'est émis ni rangé ; la réponse reste le 202 invariant.
        if ($bySms && ! $this->phones->reserveCodeDelivery((string) $user->phone)) {
            return false;
        }

        $code = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);

        $this->cache->put($this->codeKey($user), $code, self::CODE_TTL_SECONDS);
        $this->cache->put($this->cooldownKey($user), true, self::RESEND_COOLDOWN_SECONDS);

        if ($bySms) {
            $this->sms->send((string) $user->phone, __($this->texteSms(), [
                'code' => $code,
                'minutes' => (int) (self::CODE_TTL_SECONDS / 60),
            ], $user->preferred_language ?: null), [
                'event_type' => $this->evenementSms(),
                'is_critical' => true,
                'is_otp' => true,
                // P72.04 (TCK-1354) — un accusé `failed` lève ce délai de renvoi.
                'otp_resend_key' => $this->cooldownKey($user),
                'bypass_quiet_hours' => true,
            ]);
            // TCK-620 (ADR-0060) — le code parti par SMS revient aussi dans la réponse, hors
            // production et drapeau allumé. Celui d'un e-mail, jamais.
            app(OtpPreview::class)->record($code);
        } else {
            $user->notify($this->courriel($code, (int) (self::CODE_TTL_SECONDS / 60)));
        }

        return true;
    }

    /** Vérifie SANS consommer. Comparaison à temps constant. */
    public function verifyCode(User $user, string $code): bool
    {
        $stored = $this->cache->get($this->codeKey($user));

        return is_string($stored) && $stored !== '' && hash_equals($stored, trim($code));
    }

    /**
     * Consomme le code : l'usage unique tient à cet appel. Il efface aussi le délai de renvoi, qui espace les DEMANDES
     * de qui attend son code ; les envois, eux, sont bornés par `throttle:account-deletion-step-up` sur les routes.
     */
    public function consumeCode(User $user): void
    {
        $this->cache->forget($this->codeKey($user));
        $this->cache->forget($this->cooldownKey($user));
    }

    private function codeKey(User $user): string
    {
        return "{$this->geste()}:{$user->id}";
    }

    private function cooldownKey(User $user): string
    {
        return "{$this->geste()}-cooldown:{$user->id}";
    }
}
