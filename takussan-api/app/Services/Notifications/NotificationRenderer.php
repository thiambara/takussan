<?php

namespace App\Services\Notifications;

use App\Domain\Integrations\Providers\IntegrationProviderRegistry;
use App\Domain\Notifications\NotificationCode;
use App\Models\Enums\Currency;
use App\Models\User;
use App\Services\Admin\NotificationTemplateService;
use App\Services\Formatting\CurrencyFormatter;
use App\Support\MarkdownText;
use Carbon\CarbonInterface;
use Illuminate\Support\Carbon;

/**
 * TCK-588 (ADR-0032) — rend une notification par code, pour UNE surface et UNE langue.
 *
 * Surfaces : `title`, `body`, `mail_subject`, `mail_body`, `sms`. Clés :
 * `lang/{fr,en,wo}/notifications.php` → `codes.<code>.<surface>` ; `mail_subject` retombe sur
 * `title` et `mail_body` sur `body` quand le code n'en déclare pas. Un paramètre facultatif
 * présent (le lien de paiement) choisit la variante `<surface>_link` ; un nom attendu absent
 * ({@see NotificationCode::unnamedParams()}) la variante `<surface>_unnamed` (P164.06).
 *
 * Un gabarit ACTIF de l'éditeur du super-admin, pour {@see NotificationCode::templateEvent()},
 * le canal et la langue, l'emporte sur `lang/` pour l'e-mail et le SMS.
 *
 * Formatage dans la langue du DESTINATAIRE : montants par {@see CurrencyFormatter}, dates dans
 * son fuseau (`users.timezone`, défaut `Africa/Dakar`), pluriels par `trans_choice`.
 */
class NotificationRenderer
{
    public const SURFACES = ['title', 'body', 'mail_subject', 'mail_body', 'sms'];

    public const DEFAULT_TIMEZONE = 'Africa/Dakar';

    /**
     * Longueur maximale d'un paramètre TEXTE dans un SMS. Un texte accentué part en UCS-2 :
     * deux segments, c'est 134 caractères. Sans plafond, un intitulé de bien de 49 caractères
     * (le plus long du jeu de données, mesuré le 2026-10-07) et un nom de locataire poussaient
     * `lease_payment.overdue_landlord` à trois segments.
     */
    public const SMS_TEXT_MAX = 32;

    public function __construct(
        private readonly CurrencyFormatter $currency,
        private readonly NotificationTemplateService $templates,
    ) {}

    /**
     * @param  array<string, mixed>  $params  paramètres BRUTS, tels qu'ils sont stockés
     */
    public function render(
        NotificationCode $code,
        array $params,
        string $locale,
        ?string $timezone = null,
        string $surface = 'body',
        ?string $firstName = null,
    ): string {
        if (! in_array($surface, self::SURFACES, true)) {
            throw new \InvalidArgumentException("Surface inconnue : {$surface}");
        }

        $formatted = $this->format($code, $params, $locale, $timezone ?: self::DEFAULT_TIMEZONE, $surface === 'sms' ? self::SMS_TEXT_MAX : null);
        if ($surface === 'mail_body') {
            $formatted = $this->escapeForMarkdown($code, $formatted);
            $firstName = $firstName !== null ? MarkdownText::escape($firstName) : null;
        }

        $fromTemplate = $this->fromTemplate($code, $params, $formatted, $locale, $surface, $firstName);
        if ($fromTemplate !== null) {
            return $fromTemplate;
        }

        $key = $this->key($code, $params, $locale, $surface);
        $plural = $code->pluralParam();

        return $plural !== null
            ? trans_choice($key, (int) ($params[$plural] ?? 0), $formatted, $locale)
            : __($key, $formatted, $locale);
    }

    /**
     * Les paramètres formatés pour un texte, dans la langue et le fuseau du destinataire. Un
     * `$textMax` tronque les paramètres texte (SMS).
     *
     * @param  array<string, mixed>  $params
     * @return array<string, string>
     */
    public function format(NotificationCode $code, array $params, string $locale, string $timezone, ?int $textMax = null): array
    {
        $out = [];
        foreach ($code->params() + $code->optionalParams() as $name => $type) {
            $value = $params[$name] ?? null;
            $out[$name] = match ($type) {
                NotificationCode::PARAM_MONEY => $this->formatMoney($value, $locale),
                NotificationCode::PARAM_DATE => $this->date($value, $locale, null),
                NotificationCode::PARAM_DATETIME => $this->date($value, $locale, $timezone),
                NotificationCode::PARAM_COUNT => (string) (int) $value,
                NotificationCode::PARAM_URL => is_string($value) && $value !== '' ? $value : '—',
                NotificationCode::PARAM_REASON_CODE => $this->reasonCode($value, $params['reason'] ?? null, $locale, $textMax),
                NotificationCode::PARAM_ROLE => $this->role($value, $locale, $textMax),
                NotificationCode::PARAM_PROVIDER => $this->provider($value, $textMax),
                NotificationCode::PARAM_MONTH => $this->month($value, $locale, $textMax),
                NotificationCode::PARAM_PERSON => $this->person($value, $locale, $textMax),
                NotificationCode::PARAM_VISIT_WINDOW => $this->visitWindow($value, $locale),
                // TCK-2872
                NotificationCode::PARAM_DOSSIER_PIECE => $this->dossierPiece($value, $locale),
                // TCK-2873
                NotificationCode::PARAM_COUNTER_OFFER_ANSWER => $this->counterOfferAnswer($value, $locale),
                // TCK-2874
                NotificationCode::PARAM_BOOKING_REJECTION_REASON => $this->bookingRejectionReason($value, $params['message'] ?? null, $locale, $textMax),
                // TCK-4074
                NotificationCode::PARAM_PARTY => $this->party($value, $locale),
                // TCK-4058
                NotificationCode::PARAM_PAYMENT_KIND => $this->paymentKind($value, $locale, $textMax !== null),
                default => is_scalar($value) && (string) $value !== '' ? $this->text((string) $value, $textMax) : '—',
            };
        }

        return $out;
    }

    /**
     * TCK-605 — sur le corps d'un e-mail (`mail_body`), et sur lui seul, une saisie reste du TEXTE.
     *
     * Le corps passe par `->line()` ou par un gabarit de l'éditeur, puis par CommonMark : un nom de
     * visiteur `[Payez ici](https://evil.example)` y devenait un lien signé Takussan, depuis la route
     * ANONYME `contact-lead`. Tout paramètre qui peut porter du texte libre est échappé — `text`,
     * `person`, le complément libre de `reason_code` et de `booking_rejection_reason`, et la valeur
     * brute qu'un libellé inconnu laisse passer (`role`, `month`, pièce, créneau, réponse). Les
     * valeurs que le formateur GÉNÈRE (montant, date, compte, URL) ne changent pas : une URL
     * échappée casserait un lien voulu. Le sujet, le SMS, WhatsApp et la cloche ne passent jamais
     * ici : ce ne sont pas du Markdown, une barre oblique y serait affichée.
     *
     * @param  array<string, string>  $formatted
     * @return array<string, string>
     */
    private function escapeForMarkdown(NotificationCode $code, array $formatted): array
    {
        $generated = [
            NotificationCode::PARAM_MONEY,
            NotificationCode::PARAM_DATE,
            NotificationCode::PARAM_DATETIME,
            NotificationCode::PARAM_COUNT,
            NotificationCode::PARAM_URL,
        ];
        foreach ($code->params() + $code->optionalParams() as $name => $type) {
            if (isset($formatted[$name]) && ! in_array($type, $generated, true)) {
                $formatted[$name] = MarkdownText::escape($formatted[$name]);
            }
        }

        return $formatted;
    }

    /**
     * La valeur brute d'un montant, telle qu'un paramètre `money` la porte.
     *
     * @return array{amount: string, currency: string}
     */
    public static function money(float|int|string|null $amount, Currency|string|null $currency): array
    {
        return [
            'amount' => number_format((float) $amount, 2, '.', ''),
            'currency' => $currency instanceof Currency ? $currency->value : ($currency ?: Currency::XOF->value),
        ];
    }

    /**
     * TCK-3240 (P268.08) — plusieurs montants dans UN paramètre `money` : `$first` d'abord, puis les autres
     * devises par code, sans conversion ni somme (« 100 000 F et 1 000 € ») ; un montant nul se tait, sauf à
     * n'avoir que lui.
     *
     * @param  array<string, float>  $byCurrency  devise → montant
     * @return array{amount: string, currency: string, others?: list<array{amount: string, currency: string}>}
     */
    public static function moneyByCurrency(array $byCurrency, string $first): array
    {
        ksort($byCurrency);
        $amounts = array_filter([$first => $byCurrency[$first] ?? 0.0] + $byCurrency, fn (float $amount): bool => round($amount, 2) !== 0.0);
        if ($amounts === []) {
            return self::money(0, $first);
        }
        $money = array_map(fn (string $currency): array => self::money($amounts[$currency], $currency), array_keys($amounts));

        return array_shift($money) + ($money === [] ? [] : ['others' => $money]);
    }

    private function key(NotificationCode $code, array $params, string $locale, string $surface): string
    {
        $base = 'notifications.codes.'.$code->value.'.';
        $fallback = match ($surface) {
            'mail_subject' => 'title',
            'mail_body' => 'body',
            default => $surface,
        };

        $candidates = [];
        // TCK-2706 — la variante d'une relance fusionnée (loyer et charges, ou charges seules) passe
        // avant tout : sans elle, le texte du loyer annoncerait les charges sous le mot « loyer ».
        $variant = $code->variant($params);
        if ($variant !== null) {
            if ($this->hasOptional($code, $params)) {
                $candidates[] = $base.$surface.'_'.$variant.'_link';
                $candidates[] = $base.$fallback.'_'.$variant.'_link';
            }
            $candidates[] = $base.$surface.'_'.$variant;
            $candidates[] = $base.$fallback.'_'.$variant;
        }
        if ($this->lacksName($code, $params)) {
            $candidates[] = $base.$surface.'_unnamed';
            $candidates[] = $base.$fallback.'_unnamed';
        }
        if ($this->hasOptional($code, $params)) {
            $candidates[] = $base.$surface.'_link';
            $candidates[] = $base.$fallback.'_link';
        }
        $candidates[] = $base.$surface;
        $candidates[] = $base.$fallback;

        foreach ($candidates as $candidate) {
            if (trans()->has($candidate, $locale)) {
                return $candidate;
            }
        }

        return $base.$fallback;
    }

    /** P164.06 (TCK-1472) — un nom attendu manque : la variante `_unnamed` s'applique. */
    private function lacksName(NotificationCode $code, array $params): bool
    {
        foreach ($code->unnamedParams() as $name) {
            $value = $params[$name] ?? null;
            if (! is_scalar($value) || trim((string) $value) === '') {
                return true;
            }
        }

        return false;
    }

    private function hasOptional(NotificationCode $code, array $params): bool
    {
        foreach (array_keys($code->optionalParams()) as $name) {
            // TCK-4074, TCK-4058 — l'auteur et la nature choisissent leur variante, pas le suffixe `_link`.
            if (! in_array($name, [NotificationCode::AUTEUR, NotificationCode::NATURE], true) && is_string($params[$name] ?? null) && $params[$name] !== '') {
                return true;
            }
        }

        return false;
    }

    /**
     * verif-597 m5 — le libellé traduit du motif, jamais le code brut (« Motif : personal_data. »),
     * puis le complément libre entre parenthèses s'il y en a un.
     */
    private function reasonCode(mixed $code, mixed $detail, string $locale, ?int $max): string
    {
        $key = 'moderation.reasons.'.(is_string($code) ? $code : '');
        $label = is_string($code) && $code !== '' && trans()->has($key, $locale) ? __($key, [], $locale) : '—';
        $label = is_string($detail) && $detail !== '' ? $label.' ('.$detail.')' : $label;

        return $this->text($label, $max);
    }

    /** TCK-1322 (P128.02) — le libellé du rôle délégué, jamais le code brut quand il est connu. */
    private function role(mixed $code, string $locale, ?int $max): string
    {
        if (! is_string($code) || $code === '') {
            return '—';
        }
        $key = 'invitations.roles.'.$code;

        return $this->text(trans()->has($key, $locale) ? __($key, [], $locale) : $code, $max);
    }

    /** TCK-2872 — le libellé de la pièce de dossier, jamais le code brut quand il est connu. */
    private function dossierPiece(mixed $code, string $locale): string
    {
        if (! is_string($code) || $code === '') {
            return '—';
        }
        $key = 'bookings.dossier_pieces.'.$code;

        return trans()->has($key, $locale) ? __($key, [], $locale) : $code;
    }

    /** TCK-4074 — la partie qui a fait le geste (« l'agence »), jamais son code. */
    private function party(mixed $code, string $locale): string
    {
        return in_array($code, NotificationCode::PARTIES, true) ? __('notifications.parties.'.$code, [], $locale) : '—';
    }

    /** TCK-4058 — ce qu'est l'échéance (« régularisation de charges »), jamais son code ; au SMS, son nom court s'il en a un. */
    private function paymentKind(mixed $code, string $locale, bool $sms): string
    {
        if (! in_array($code, NotificationCode::NATURES, true)) {
            return '—';
        }
        $court = 'notifications.payment_kinds_sms.'.$code;

        return $sms && trans()->has($court, $locale) ? __($court, [], $locale) : __('notifications.payment_kinds.'.$code, [], $locale);
    }

    /** TCK-2873 — la réponse du client à une contre-offre, jamais son code quand il est connu. */
    private function counterOfferAnswer(mixed $code, string $locale): string
    {
        if (! is_string($code) || $code === '') {
            return '—';
        }
        $key = 'bookings.counter_offer_answers.'.$code;

        return trans()->has($key, $locale) ? __($key, [], $locale) : $code;
    }

    /**
     * TCK-2874 (ADR-0110 § 7) — « Dossier incomplet — Il manque l'engagement du garant » : le libellé
     * du motif (jamais le code quand il est connu), puis la précision du personnel telle quelle ; la
     * précision seule sans motif, « — » sans rien.
     */
    private function bookingRejectionReason(mixed $code, mixed $message, string $locale, ?int $max): string
    {
        $key = 'bookings.rejection_reasons.'.(is_string($code) ? $code : '');
        $label = is_string($code) && $code !== '' ? (trans()->has($key, $locale) ? __($key, [], $locale) : $code) : null;
        $detail = is_string($message) && trim($message) !== '' ? trim($message) : null;
        $texte = implode(' — ', array_filter([$label, $detail], fn (?string $v) => $v !== null));

        return $texte === '' ? '—' : $this->text($texte, $max);
    }

    /** TCK-2502 — la tranche de la journée dans la langue du destinataire, jamais son code. */
    private function visitWindow(mixed $code, string $locale): string
    {
        if (! is_string($code) || $code === '') {
            return '—';
        }
        $key = 'visits.windows.'.$code;

        return trans()->has($key, $locale) ? __($key, [], $locale) : $code;
    }

    /** P164.01 (TCK-1468) — le libellé du fournisseur d'intégration, jamais son code. */
    private function provider(mixed $code, ?int $max): string
    {
        if (! is_string($code) || $code === '') {
            return '—';
        }

        return $this->text(app(IntegrationProviderRegistry::class)->get($code)->label(), $max);
    }

    /** P164.02 (TCK-1470) — un mois `Y-m` écrit dans la langue du destinataire. */
    private function month(mixed $value, string $locale, ?int $max): string
    {
        if (! is_scalar($value) || (string) $value === '') {
            return '—';
        }
        $value = (string) $value;
        if (preg_match('/^\d{4}-(0[1-9]|1[0-2])$/', $value) !== 1) {
            return $this->text($value, $max);
        }

        return Carbon::createFromFormat('!Y-m', $value)->locale($locale)->isoFormat('MMMM YYYY');
    }

    /** P235.03 (TCK-2369) — le nom d'une personne, ou le libellé traduit d'une personne sans nom. */
    private function person(mixed $value, string $locale, ?int $max): string
    {
        $name = is_scalar($value) ? trim((string) $value) : '';

        return $this->text($name !== '' ? $name : __('notifications.unnamed_person', [], $locale), $max);
    }

    private function text(string $value, ?int $max): string
    {
        return $max !== null && mb_strlen($value) > $max
            ? rtrim(mb_substr($value, 0, $max - 3)).'...'
            : $value;
    }

    private function formatMoney(mixed $value, string $locale): string
    {
        if (! is_array($value) || ! is_numeric($value['amount'] ?? null)) {
            return '—';
        }
        $currency = Currency::tryFrom((string) ($value['currency'] ?? '')) ?? Currency::XOF;

        $amount = $this->currency->format((float) $value['amount'], $currency, $locale);
        foreach ($value['others'] ?? [] as $other) {
            $amount = __('notifications.amounts_and', ['first' => $amount, 'second' => $this->formatMoney($other, $locale)], $locale);
        }

        return $amount;
    }

    /**
     * TCK-2325 (P128.03) — le formateur des paramètres `date`, ouvert aux classes historiques (sans
     * code) : `LL` dans la langue du destinataire. La date d'un instant se lit dans `$timezone`.
     */
    public function formatDate(CarbonInterface|string|null $value, string $locale, ?string $timezone = null): string
    {
        if ($value instanceof CarbonInterface) {
            $value = ($timezone !== null ? $value->copy()->setTimezone($timezone) : $value)->toDateString();
        }

        return $this->date($value, $locale, null);
    }

    /** TCK-2325 (P128.03) — le formateur des paramètres `datetime` : `LLL` dans le fuseau du destinataire. */
    public function formatDateTime(CarbonInterface|string|null $value, string $locale, ?string $timezone): string
    {
        if ($value instanceof CarbonInterface) {
            $value = $value->toIso8601String();
        }

        return $this->date($value, $locale, $timezone ?: self::DEFAULT_TIMEZONE);
    }

    /** Le fuseau d'un destinataire, celui que le rendu par code lit (`users.timezone`). */
    public static function timezoneOf(object $notifiable): string
    {
        return $notifiable instanceof User && $notifiable->timezone ? $notifiable->timezone : self::DEFAULT_TIMEZONE;
    }

    private function date(mixed $value, string $locale, ?string $timezone): string
    {
        if (! is_string($value) || $value === '') {
            return '—';
        }
        $date = Carbon::parse($value);
        if ($timezone !== null) {
            $date = $date->setTimezone($timezone);
        }

        return $date->locale($locale)->isoFormat($timezone !== null ? 'LLL' : 'LL');
    }

    /**
     * Le gabarit actif de l'éditeur du super-admin, s'il y en a un pour ce code, ce canal et
     * cette langue. Null : `lang/` s'applique.
     *
     * @param  array<string, mixed>  $params
     * @param  array<string, string>  $formatted
     */
    private function fromTemplate(
        NotificationCode $code,
        array $params,
        array $formatted,
        string $locale,
        string $surface,
        ?string $firstName,
    ): ?string {
        $event = $code->templateEvent();
        if ($event === null || ! in_array($surface, ['mail_subject', 'mail_body', 'sms'], true)) {
            return null;
        }

        $rendered = $this->templates->renderActive(
            $event,
            $surface === 'sms' ? 'sms' : 'email',
            $locale,
            $this->templateData($event, $params, $formatted, $locale, (string) $firstName),
            ['subject' => null, 'body' => null],
        );

        $value = $surface === 'mail_subject' ? $rendered['subject'] : $rendered['body'];

        return is_string($value) && $value !== '' ? $value : null;
    }

    /**
     * Les variables qu'un gabarit de l'éditeur connaît ({@see EditableNotificationEvents}).
     *
     * @param  array<string, mixed>  $params
     * @param  array<string, string>  $formatted
     * @return array<string, mixed>
     */
    private function templateData(string $event, array $params, array $formatted, string $locale, string $firstName): array
    {
        $user = ['first_name' => $firstName];

        return match ($event) {
            'booking_confirmed' => [
                'booking' => [
                    'code' => $formatted['reference'] ?? '',
                    'start_date' => $formatted['start_date'] ?? '',
                    'end_date' => $formatted['end_date'] ?? '',
                ],
                'user' => $user,
                'property' => ['title' => $formatted['property'] ?? ''],
            ],
            'payment_received' => [
                'payment' => [
                    'amount' => $this->number((float) ($params['amount']['amount'] ?? 0), $locale),
                    'currency' => (string) ($params['amount']['currency'] ?? ''),
                ],
                'user' => $user,
            ],
            'maintenance_created' => [
                'maintenance' => ['reference' => $formatted['reference'] ?? ''],
                'property' => ['title' => $formatted['property'] ?? ''],
                'user' => $user,
            ],
            default => ['user' => $user],
        };
    }

    /** TCK-2794 — le montant du gabarit historique, groupé comme tout montant rendu (U+00A0). */
    private function number(float $value, string $locale): string
    {
        return CurrencyFormatter::nombre($value, $locale);
    }
}
