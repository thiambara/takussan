<?php

namespace App\Services\Auth;

use App\Events\Auth\PhoneVerified;
use App\Exceptions\SmsCodeUndelivered;
use App\Models\User;
use App\Services\Account\DeletionStepUpService;
use App\Services\Auth\Voice\VoiceCodeSender;
use App\Services\Notifications\Sms\OtpLateFailureMemory;
use App\Services\Notifications\Sms\SmsResult;
use App\Services\Notifications\Sms\SmsRouterDriver;
use App\Support\AppKeyHmac;
use App\Support\CanonicalPhone;
use Closure;
use Illuminate\Contracts\Cache\Repository as CacheRepository;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;

/**
 * Cycle de vie du code à usage unique envoyé par SMS (ADR-0033 §5).
 *
 * Deux sujets partagent le même mécanisme :
 *  - la vérification du numéro d'un compte (profil, onboardings) — code rangé
 *    par utilisateur, lié au numéro auquel il a été envoyé ;
 *  - un numéro sans compte connu (connexion par téléphone, step-up SMS,
 *    TCK-596 / TCK-599) — code rangé par portée et par numéro.
 *
 * Le code : 6 chiffres, TTL 5 min, usage unique, HACHÉ en cache, comparé par
 * `hash_equals`, invalidé après 5 échecs (TCK-2940, ADR-0126 § 3 : voie « par appel » disponible, une copie
 * chiffrée l'accompagne, que seul l'appel relit). Il n'est rendu à aucun appelant — sauf, hors
 * production et drapeau allumé, dans la réponse HTTP par {@see OtpPreview} (TCK-620,
 * ADR-0060). Les tests le lisent par `Tests\Support\FakeSmsRouter`.
 *
 * TCK-589 — l'envoi passe par {@see SmsRouterDriver} directement, jamais par
 * `SmsChannel` : ce canal abandonne sans erreur tout destinataire dont
 * `phone_verified_at` est nul, et le destinataire d'un code l'est par
 * construction. Le pilote `log-stub` qui écrivait le code dans le journal, et
 * le `debug_code` qu'on rendait hors production, ont disparu.
 */
class PhoneVerificationService
{
    public const CODE_TTL_SECONDS = 300;         // 5 minutes

    public const MAX_ATTEMPTS_PER_CODE = 5;

    private const RESEND_COOLDOWN_SECONDS = 60;  // 1 / 60s

    /** TCK-2940 (ADR-0126 § 4) — le délai entre deux appels, propre à la voie : l'appel part pendant le délai du SMS. */
    public const VOICE_COOLDOWN_SECONDS = 60;

    public function __construct(
        private readonly CacheRepository $cache,
        private readonly SmsRouterDriver $sms,
    ) {}

    // -----------------------------------------------------------------
    // Vérification du numéro d'un compte
    // -----------------------------------------------------------------

    public function canResend(User $user): bool
    {
        return ! $this->cache->has($this->cooldownKey($this->userSubject($user)));
    }

    /**
     * Vérification adverse m4 — le délai de renvoi d'un envoi, sans envoi : une réponse
     * neutre doit se comporter comme un envoi réel, second appel compris.
     */
    public function holdResendCooldown(User $user): void
    {
        $this->holdCooldown($this->userSubject($user));
    }

    /** TCK-622 — secondes avant qu'un nouveau code puisse partir vers ce compte (0 : tout de suite). */
    public function resendAvailableIn(User $user): int
    {
        return $this->cooldownRemaining($this->userSubject($user));
    }

    /**
     * Émet un code vers le numéro du compte. `false` si aucun numéro, ou si le
     * délai entre deux envois court encore. Ne rend jamais le code.
     *
     * @throws SmsCodeUndelivered quand aucun fournisseur n'accepte le SMS (P15.05)
     */
    public function sendOtp(User $user): bool
    {
        if (! $user->phone) {
            return false;
        }

        return $this->issue($this->userSubject($user), (string) $user->phone, $user->preferred_language);
    }

    /**
     * Le code reçu sur le numéro ACTUEL du compte : un code envoyé à un numéro
     * remplacé depuis ne vérifie pas le nouveau.
     */
    public function verifyOtp(User $user, string $code): bool
    {
        if (! $user->phone) {
            return false;
        }

        return $this->consume($this->userSubject($user), (string) $user->phone, $code);
    }

    /**
     * TCK-3642 (P308.07, ADR-0033, amendement du 2026-12-25) — la fin d'un assistant d'accueil : `$geste` se joue sous le code
     * du compte, consommé s'il réussit, rendu s'il échoue. Un numéro déjà vérifié ne demande aucun code. `$invite` : l'accueil
     * d'un invité, où un numéro qu'aucun code n'atteint n'en demande pas non plus ({@see self::codeImpossible()}).
     *
     * @template T
     *
     * @param  string  $refus  le message, déjà traduit, d'un code faux ou absent
     * @param  Closure(): T  $geste
     * @return T
     *
     * @throws ValidationException sur `phone_otp.code`
     */
    public function withAccountCode(User $user, string $code, string $refus, Closure $geste, bool $invite = false): mixed
    {
        if ($user->phone_verified_at !== null || ($invite && $this->codeImpossible($user))) {
            return $geste();
        }

        $reserve = $code === '' || ! $user->phone ? null : $this->reserve($this->userSubject($user), (string) $user->phone, $code);
        if ($reserve === null) {
            throw ValidationException::withMessages(['phone_otp.code' => [$refus]])->status(422);
        }

        return $reserve->pendant($geste);
    }

    /**
     * P366.01 (TCK-4066, ADR-0033, amendement du 2026-12-27) — aucun code ne peut partir vers le numéro non vérifié de ce
     * compte, qui entre par son adresse électronique. Le numéro reste alors non vérifié.
     */
    public function codeImpossible(User $user): bool
    {
        return $user->phone_verified_at === null && (string) $user->phone !== '' && (string) $user->email !== ''
            && ! self::countryAllowed((string) $user->phone);
    }

    // -----------------------------------------------------------------
    // Code adressé à un numéro, sans compte (connexion, step-up)
    // -----------------------------------------------------------------

    public function canSendTo(string $scope, string $phone): bool
    {
        return ! $this->cache->has($this->cooldownKey($this->numberSubject($scope, $phone)));
    }

    /** TCK-622 — secondes avant qu'un nouveau code puisse partir vers ce numéro, sous cette portée. */
    public function sendToAvailableIn(string $scope, string $phone): int
    {
        return $this->cooldownRemaining($this->numberSubject($scope, $phone));
    }

    /**
     * TCK-622 — le délai de renvoi d'un envoi, sans envoi, pour un numéro sans compte : la réponse
     * à un numéro verrouillé doit se comporter comme un envoi réel (même règle que
     * {@see holdResendCooldown()}).
     */
    public function holdCooldownFor(string $scope, string $phone): void
    {
        $this->holdCooldown($this->numberSubject($scope, $phone));
    }

    /** @throws SmsCodeUndelivered quand aucun fournisseur n'accepte le SMS (P15.05) */
    public function sendCodeTo(string $scope, string $phone, ?string $locale = null): bool
    {
        return $this->issue($this->numberSubject($scope, $phone), $phone, $locale);
    }

    /** Vérifie ET consomme. Un geste qui peut encore échouer passe par {@see self::reserveCodeFor()}. */
    public function verifyCodeFor(string $scope, string $phone, string $code): bool
    {
        return $this->consume($this->numberSubject($scope, $phone), $phone, $code);
    }

    /**
     * TCK-3630 (ADR-0033, amendement du 2026-12-25) — vérifie sans consommer : le code juste est retenu pour cette demande,
     * qui le consomme une fois son geste réussi ou le rend. `null` : code faux (un essai de compté), ou déjà retenu par une
     * demande simultanée.
     */
    public function reserveCodeFor(string $scope, string $phone, string $code): ?CodeReserve
    {
        return $this->reserve($this->numberSubject($scope, $phone), $phone, $code);
    }

    /**
     * Vérification adverse M1 — un code est-il EN COURS pour ce numéro, sous cette portée ? Sans
     * code, une saisie ne prouve ni ne réfute rien : elle ne compte contre personne.
     */
    public function hasCodeFor(string $scope, string $phone): bool
    {
        $entry = $this->cache->get($this->codeKey($this->numberSubject($scope, $phone)));

        return is_array($entry) && ($entry['phone'] ?? null) === $phone;
    }

    /**
     * TCK-2939 (ADR-0094, amendement du 2026-11-15 § 5) — les essais qui restent au code en cours de ce numéro, sous
     * cette portée ; `null` sans code en cours (une saisie n'y a alors rien à réfuter). Lu, jamais écrit : le compteur
     * de `check()`.
     */
    public function attemptsLeftFor(string $scope, string $phone): ?int
    {
        $entry = $this->cache->get($this->codeKey($this->numberSubject($scope, $phone)));
        if (! is_array($entry) || ($entry['phone'] ?? null) !== $phone) {
            return null;
        }

        return max(0, self::MAX_ATTEMPTS_PER_CODE - (int) ($entry['attempts'] ?? 0));
    }

    public function retryAfter(): int
    {
        return self::RESEND_COOLDOWN_SECONDS;
    }

    // -----------------------------------------------------------------
    // TCK-2940 (ADR-0126) — le même code, dicté par un appel
    // -----------------------------------------------------------------

    /** La voie « par appel » existe-t-elle ? Faux sans pilote ou sans l'une de ses clés. */
    public static function voiceAvailable(): bool
    {
        return app(VoiceCodeSender::class)->available();
    }

    public function canCallTo(string $scope, string $phone): bool
    {
        return ! $this->cache->has($this->voiceCooldownKey($this->numberSubject($scope, $phone)));
    }

    /** Secondes avant qu'un nouvel appel puisse partir vers ce numéro, sous cette portée (0 : tout de suite). */
    public function callToAvailableIn(string $scope, string $phone): int
    {
        return $this->remaining($this->voiceCooldownKey($this->numberSubject($scope, $phone)), self::VOICE_COOLDOWN_SECONDS);
    }

    /** Le délai d'un appel, sans appel : la réponse à un numéro verrouillé doit se comporter comme un appel réel. */
    public function holdVoiceCooldownFor(string $scope, string $phone): void
    {
        $this->hold($this->voiceCooldownKey($this->numberSubject($scope, $phone)), self::VOICE_COOLDOWN_SECONDS);
    }

    /**
     * Dicte le code EN COURS pour ce numéro — même valeur, même échéance, même compteur d'essais, rien de l'entrée n'est
     * réécrit — ou, sans code en cours, en émet un neuf comme le SMS (délai de renvoi du SMS compris). Mêmes portes que
     * le SMS : indicatif servi et plafond global du jour ({@see reserveCodeDelivery()}). `false` : rien n'est parti.
     *
     * @throws SmsCodeUndelivered quand le fournisseur n'accepte pas l'appel (aperçu éteint)
     */
    public function callCodeTo(string $scope, string $phone, ?string $locale = null): bool
    {
        $subject = $this->numberSubject($scope, $phone);
        $voice = app(VoiceCodeSender::class);
        if (! $voice->available() || ! self::countryAllowed($phone) || $this->cache->has($this->voiceCooldownKey($subject))) {
            return false;
        }
        if (! $this->reserveCodeDelivery($phone)) {
            return false;
        }

        $code = $this->currentCode($subject, $phone);
        if ($code === null) {
            $code = $this->newCode();
            $this->storeCode($subject, $phone, $code);
            $this->holdCooldown($subject);
        }
        $this->hold($this->voiceCooldownKey($subject), self::VOICE_COOLDOWN_SECONDS);

        $delivered = $voice->call($phone, $code, $locale);
        app(OtpPreview::class)->record($code);
        if (! $delivered && ! OtpPreview::enabled()) {
            throw new SmsCodeUndelivered;
        }

        return true;
    }

    /** Le code en cours, relu de sa copie chiffrée (ADR-0126 § 3) ; `null` sans code, sans copie, ou copie illisible. */
    private function currentCode(string $subject, string $phone): ?string
    {
        $entry = $this->cache->get($this->codeKey($subject));
        if (! is_array($entry) || ($entry['phone'] ?? null) !== $phone || ! is_string($entry['voice'] ?? null)) {
            return null;
        }

        try {
            return Crypt::decryptString($entry['voice']);
        } catch (DecryptException) {
            return null;
        }
    }

    // -----------------------------------------------------------------
    // Le seul écrivain de `phone_verified_at` (contrainte 5 ter)
    // -----------------------------------------------------------------

    /**
     * Ce numéro est-il VÉRIFIÉ sur un autre compte — comme principal, ou (TCK-633, décision 2 du
     * porteur) comme second numéro ? Un numéro vérifié n'appartient qu'à un compte. Tous les
     * chemins qui rendent un numéro principal passent par ici : `markVerified` (profil,
     * onboardings, connexion et inscription par téléphone, invitation), et la réponse neutre de
     * `send-otp`.
     */
    public function isVerifiedElsewhere(string $phone, ?User $except = null): bool
    {
        // Vérification adverse m5 — la forme canonique, celle de l'index d'unicité. Le second
        // numéro est déjà rangé sous cette forme par son seul écrivain (`markSecondaryVerified`).
        $canonique = CanonicalPhone::fold($phone);

        return User::query()
            ->where(fn ($q) => $q
                ->where(fn ($p) => $p
                    ->whereRaw(CanonicalPhone::sql('phone').' = ?', [$canonique])
                    ->whereNotNull('phone_verified_at'))
                ->orWhere(fn ($s) => $s
                    ->where('secondary_phone', $canonique)
                    ->whereNotNull('secondary_phone_verified_at')))
            ->when($except !== null, fn ($q) => $q->whereKeyNot($except->getKey()))
            ->exists();
    }

    /**
     * Pose `phone_verified_at` — après avoir vérifié qu'aucun autre compte n'a
     * déjà vérifié ce numéro (409 `phone.taken`). On TESTE avant d'écrire : la
     * violation de `users_phone_verified_unique` abandonnerait la transaction
     * entière sous PostgreSQL (piège n° 1), l'index n'est que le dernier recours.
     */
    public function markVerified(User $user, string $phone): void
    {
        if ($user->phone === $phone && $user->phone_verified_at !== null) {
            return;
        }

        if ($this->isVerifiedElsewhere($phone, $user)) {
            abort_code(409, 'phone.taken');
        }

        $attributs = ['phone' => $phone, 'phone_verified_at' => now()];
        // TCK-633 (lot C) — son PROPRE second numéro devient principal : il quitte les seconds,
        // sans quoi le même numéro serait listé deux fois. Tour 2 : il emporte sa réponse
        // WhatsApp — la réponse suit le numéro, celle de l'ancien principal ne vaut plus.
        if ($this->isOwnSecondary($user, $phone)) {
            $attributs += [
                'phone_whatsapp' => (bool) $user->secondary_phone_whatsapp,
                'secondary_phone' => null, 'secondary_phone_verified_at' => null, 'secondary_phone_whatsapp' => false,
                'secondary_phone_on_listings' => false,
            ];
        }
        $user->forceFill($attributs)->save();

        // TCK-633 (lot C) — l'interface C → F : une vérification RÉELLE (le retour anticipé
        // ci-dessus n'annonce rien).
        PhoneVerified::dispatch($user);
    }

    // -----------------------------------------------------------------
    // TCK-633 (lot C) — le second numéro (jamais un identifiant de connexion)
    // -----------------------------------------------------------------

    public const SECONDARY_SCOPE = 'secondary-phone';

    /**
     * La portée du code d'un second numéro : par COMPTE, distincte de celle du principal
     * (`userSubject`) et de l'entrée par téléphone. Un code reçu pour un usage ne vaut pour aucun
     * autre.
     */
    public function secondaryScope(User $user): string
    {
        return self::SECONDARY_SCOPE.':'.$user->getKey();
    }

    public function isPrimaryOf(User $user, string $phone): bool
    {
        return is_string($user->phone) && $user->phone !== ''
            && CanonicalPhone::fold($user->phone) === CanonicalPhone::fold($phone);
    }

    /**
     * Le seul écrivain de `secondary_phone*`. TESTE avant d'écrire (409 plutôt qu'une violation de
     * `users_secondary_phone_verified_unique`, qui abandonnerait la transaction — piège n° 1).
     * N'émet pas `PhoneVerified` : le second numéro n'ouvre rien. Jamais journalisé : aucune
     * colonne `secondary_*` n'est dans `logOnly` du journal d'activité de `User`.
     */
    public function markSecondaryVerified(User $user, string $phone, bool $whatsapp): void
    {
        abort_code_if($this->isPrimaryOf($user, $phone), 422, 'secondary_phone.same_as_primary');
        abort_code_if($this->isVerifiedElsewhere($phone, $user), 409, 'secondary_phone.taken');

        $user->forceFill([
            'secondary_phone' => CanonicalPhone::fold($phone),
            'secondary_phone_verified_at' => now(),
            'secondary_phone_whatsapp' => $whatsapp,
            // TCK-3326 — le choix d'affichage suit le NUMÉRO : éteint pour un neuf, gardé si le même se revérifie.
            'secondary_phone_on_listings' => $user->secondary_phone_on_listings === true && $this->isOwnSecondary($user, $phone),
        ])->save();
    }

    public function clearSecondary(User $user): void
    {
        $user->forceFill([
            'secondary_phone' => null,
            'secondary_phone_verified_at' => null,
            'secondary_phone_whatsapp' => false,
            'secondary_phone_on_listings' => false,
        ])->save();
    }

    private function isOwnSecondary(User $user, string $phone): bool
    {
        return is_string($user->secondary_phone) && $user->secondary_phone !== ''
            && $user->secondary_phone === CanonicalPhone::fold($phone);
    }

    // -----------------------------------------------------------------

    /**
     * Vérification adverse M3 — l'indicatif de ce numéro E.164 est-il servi pour un code
     * (`sms.otp_allowed_country_codes`) ? Jugé par chaque appelant AVANT toute écriture, et
     * répété par `issue()` : aucun chemin n'envoie hors de la liste.
     */
    public static function countryAllowed(string $phone): bool
    {
        foreach ((array) config('sms.otp_allowed_country_codes', []) as $indicatif) {
            if ($indicatif !== '' && str_starts_with($phone, '+'.$indicatif)) {
                return true;
            }
        }

        return false;
    }

    /** P366.02 (TCK-4066) — les indicatifs servis, tels qu'un refus les nomme : « +221 », « +221, +33 ». */
    public static function indicatifsServis(): string
    {
        return implode(', ', array_map(
            fn (string $indicatif): string => '+'.$indicatif,
            array_filter((array) config('sms.otp_allowed_country_codes', [])),
        ));
    }

    /**
     * Passe 2 (p2-2) — la porte de TOUT SMS porteur d'un code : l'indicatif est servi, puis une
     * place est prise dans le plafond global du jour. `false` : rien ne doit partir. Publique pour
     * le step-up de suppression ({@see DeletionStepUpService}), qui garde
     * son code et son texte mais ne doit pas être une voie hors plafond.
     */
    public function reserveCodeDelivery(string $phone): bool
    {
        return self::countryAllowed($phone) && $this->reserveDailyCapacity();
    }

    private function issue(string $subject, string $phone, ?string $locale): bool
    {
        if (! self::countryAllowed($phone) || $this->cache->has($this->cooldownKey($subject))) {
            return false;
        }
        if (! $this->reserveCodeDelivery($phone)) {
            return false;
        }

        $code = $this->newCode();
        $this->storeCode($subject, $phone, $code);
        $this->holdCooldown($subject);

        $delivered = $this->deliver($phone, $code, $locale, $this->cooldownKey($subject));
        // TCK-620 (ADR-0060) — hors production et drapeau allumé, le code revient aussi dans la
        // réponse. Résolu à l'appel : `OtpPreview` est SCOPED, ce service ne doit pas le retenir.
        app(OtpPreview::class)->record($code);

        // P15.05 (TCK-783) — un code qu'aucun fournisseur n'a accepté ne se dit pas « envoyé ».
        // Sauf aperçu allumé : la réponse porte alors le code, et c'est ainsi qu'on vérifie un
        // numéro sans fournisseur hors production. Le code et le délai de renvoi restent posés :
        // un échec « ambigu » peut être arrivé quand même (`AmbiguousDelivery`).
        if (! $delivered && ! OtpPreview::enabled()) {
            throw new SmsCodeUndelivered;
        }

        return true;
    }

    private function newCode(): string
    {
        return str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
    }

    /**
     * TCK-2940 (ADR-0126 § 3, amende ADR-0033 § 5) — voie « par appel » disponible, l'entrée d'un code de la portée
     * `login` porte aussi une copie CHIFFRÉE du code, que seul l'appel relit pour dicter le même code. Voie éteinte, ou
     * autre portée : le hachage seul, comme avant.
     */
    private function storeCode(string $subject, string $phone, string $code): void
    {
        $entry = [
            'hash' => $this->hash($code),
            'phone' => $phone,
            'attempts' => 0,
            'expires_at' => now()->addSeconds(self::CODE_TTL_SECONDS)->getTimestamp(),
        ];
        // Seule la portée que l'appel sert (l'entrée par téléphone, donc l'invitation) porte la copie : ni la vérification
        // du numéro d'un compte, ni le second numéro, ni le step-up.
        if (str_starts_with($subject, PhoneLoginService::SCOPE.':') && self::voiceAvailable()) {
            $entry['voice'] = Crypt::encryptString($code);
        }

        $this->cache->put($this->codeKey($subject), $entry, self::CODE_TTL_SECONDS);
    }

    private function consume(string $subject, string $phone, string $code): bool
    {
        $reserve = $this->reserve($subject, $phone, $code);
        $reserve?->consommer();

        return $reserve !== null;
    }

    /**
     * L'`add` d'abord, la lecture du code ensuite : le code qu'une autre demande vient de consommer n'est plus là quand
     * sa réserve se libère. Consommé, la réserve reste jusqu'à son échéance : le même code ne revient jamais.
     */
    private function reserve(string $subject, string $phone, string $code): ?CodeReserve
    {
        $hash = $this->hash(trim($code));
        $key = "phone-otp-reserve:{$subject}:{$hash}";
        if (! $this->cache->add($key, true, self::CODE_TTL_SECONDS)) {
            return null;
        }
        $release = function () use ($key): void {
            $this->cache->forget($key);
        };
        if (! $this->check($subject, $phone, $hash)) {
            $release();

            return null;
        }

        return new CodeReserve(
            function () use ($subject, $hash): void {
                // Un code émis entre-temps n'est pas celui qui vient de servir.
                $entry = $this->cache->get($this->codeKey($subject));
                if (is_array($entry) && hash_equals((string) $entry['hash'], $hash)) {
                    $this->cache->forget($this->codeKey($subject));
                    $this->cache->forget($this->cooldownKey($subject));
                }
            },
            $release,
            function () use ($subject, $hash): void {
                $entry = $this->cache->get($this->codeKey($subject));
                if (is_array($entry) && hash_equals((string) $entry['hash'], $hash)) {
                    $this->countFailure($subject, $entry);
                }
            },
        );
    }

    /** Le code haché est-il celui en cours pour ce numéro ? Un faux est compté ; un juste n'écrit rien. */
    private function check(string $subject, string $phone, string $hash): bool
    {
        $entry = $this->cache->get($this->codeKey($subject));
        if (! is_array($entry) || ($entry['phone'] ?? null) !== $phone) {
            return false;
        }
        if (hash_equals((string) $entry['hash'], $hash)) {
            return true;
        }
        $this->countFailure($subject, $entry);

        return false;
    }

    /**
     * Compteur d'échecs PAR CODE : le limiteur de route se réarme chaque
     * minute pendant les 5 min de vie du code, il ne borne pas seul.
     *
     * @param  array<string, mixed>  $entry
     */
    private function countFailure(string $subject, array $entry): void
    {
        $attempts = (int) ($entry['attempts'] ?? 0) + 1;
        $remaining = (int) $entry['expires_at'] - now()->getTimestamp();
        if ($attempts >= self::MAX_ATTEMPTS_PER_CODE || $remaining <= 0) {
            $this->cache->forget($this->codeKey($subject));
        } else {
            $this->cache->put($this->codeKey($subject), ['attempts' => $attempts] + $entry, $remaining);
        }
    }

    /**
     * Vérification adverse M3 — plafond global journalier des codes (`sms.otp_daily_cap`).
     * Compté AVANT l'envoi : un envoi refusé au plafond ne dépense rien. L'alerte ne part
     * qu'une fois par jour, au premier refus.
     */
    private function reserveDailyCapacity(): bool
    {
        $key = 'sms-otp-day:'.now('UTC')->toDateString();
        $this->cache->add($key, 0, now('UTC')->endOfDay()->addHour());
        $sent = (int) $this->cache->increment($key);
        $cap = (int) config('sms.otp_daily_cap');
        if ($sent <= $cap) {
            return true;
        }

        if ($sent === $cap + 1) {
            Log::alert('Plafond journalier des codes SMS atteint : plus aucun code ne part avant demain.', [
                'cap' => $cap,
                'day' => now('UTC')->toDateString(),
            ]);
        }

        return false;
    }

    /**
     * `false` si aucun fournisseur n'a accepté le SMS. P72.04 (TCK-1354) — `$resendKey` est le délai de
     * renvoi du sujet : un accusé `failed` le lève ({@see OtpLateFailureMemory}).
     */
    private function deliver(string $phone, string $code, ?string $locale, string $resendKey): bool
    {
        $results = $this->sms->send($phone, __('auth.phone.sms_code', [
            'code' => $code,
            'minutes' => (int) (self::CODE_TTL_SECONDS / 60),
        ], $locale ?: null), [
            'event_type' => 'phone_otp',
            'is_critical' => true,
            'is_otp' => true,
            'otp_resend_key' => $resendKey,
            'bypass_quiet_hours' => true,
        ]);

        $delivered = array_filter($results, fn (SmsResult $r) => $r->status !== SmsResult::STATUS_FAILED);
        if ($delivered === []) {
            // Jamais le code dans le journal : seulement le constat.
            Log::warning('[phone-otp] aucun fournisseur SMS n\'a accepté le code', [
                'phone_suffix' => substr($phone, -4),
                'reasons' => array_values(array_map(fn (SmsResult $r) => $r->failureReason, $results)),
            ]);

            return false;
        }

        return true;
    }

    /**
     * TCK-622 — le délai de renvoi porte son échéance, pour qu'une réponse puisse dire combien de
     * secondes il reste. Une entrée posée avant (valeur `true`) vaut le délai entier.
     */
    private function holdCooldown(string $subject): void
    {
        $this->hold($this->cooldownKey($subject), self::RESEND_COOLDOWN_SECONDS);
    }

    private function cooldownRemaining(string $subject): int
    {
        return $this->remaining($this->cooldownKey($subject), self::RESEND_COOLDOWN_SECONDS);
    }

    private function hold(string $key, int $seconds): void
    {
        $this->cache->put($key, now()->addSeconds($seconds)->getTimestamp(), $seconds);
    }

    private function remaining(string $key, int $seconds): int
    {
        $until = $this->cache->get($key);
        if ($until === null) {
            return 0;
        }
        if (! is_int($until)) {
            return $seconds;
        }

        return max(1, $until - now()->getTimestamp());
    }

    private function hash(string $code): string
    {
        return AppKeyHmac::of($code);
    }

    private function userSubject(User $user): string
    {
        return (string) $user->id;
    }

    private function numberSubject(string $scope, string $phone): string
    {
        return "{$scope}:{$phone}";
    }

    private function codeKey(string $subject): string
    {
        return "phone-otp:{$subject}";
    }

    private function cooldownKey(string $subject): string
    {
        return "phone-otp-cooldown:{$subject}";
    }

    private function voiceCooldownKey(string $subject): string
    {
        return "phone-otp-voice-cooldown:{$subject}";
    }
}
