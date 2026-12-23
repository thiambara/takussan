<?php

namespace App\Services\Radar;

use App\Http\Resources\Bases\BaseResource;
use App\Models\Enums\RadarListingStage;
use App\Models\Enums\RadarOutreachChannel;
use App\Models\RadarAdvertiser;
use App\Models\RadarClaimReminder;
use App\Models\RadarConsent;
use App\Models\RadarListing;
use App\Models\RadarOutreach;
use App\Models\User;
use App\Services\Notifications\Whatsapp\WhatsappTemplateRef;
use App\Services\Radar\Whatsapp\RadarWhatsappDriver;
use App\Services\Radar\Whatsapp\RadarWhatsappNumber;
use App\Services\Radar\Whatsapp\RadarWhatsappOutreach;
use App\Services\Radar\Whatsapp\RadarWhatsappTemplate;
use App\Support\RadarWaMe;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * TCK-3063 (ADR-0143) — « Relancer la réclamation » : un accord confirmé dont l'annonceur n'a pas réclamé ses annonces
 * reçoit le texte fixe `reclamation.v1` ({@see ConsentMessageComposer::claimReminder()}), qui renvoie le MÊME lien que son
 * message d'accord et dit jusqu'à quand il sert. **Le lien n'est pas renouvelé, l'échéance ne bouge pas.**
 *
 * **La date annoncée** (ADR-0143 amendé le 2026-12-23, TCK-3187) est la plus proche de l'échéance du lien et de la première
 * purge à venir des annonces consenties : une annonce purgée ne se réclame plus, et la conservation ne s'allonge pas
 * ({@see self::usableUntil()}, la seule définition : texte, gabarit, aperçu, refus et prochaine relance).
 *
 * **L'accord** dont il s'agit est le message porteur d'un accord valide le plus récent — la définition de
 * {@see RadarAdvertiserQueues::claimLinkIssuedAt()} : son `created_at` signe le lien, sa langue est celle du lien et du
 * texte. Les relances se comptent sur lui (au plus `radar.claim.reminder_max`, à `radar.claim.reminder_after_days` jours
 * d'écart ; la première n'attend pas) : un nouvel accord repart de zéro avec son propre lien.
 *
 * **Permise seulement si** (ADR-0143 §3) : ni STOP ni révocation, annonceur dans la file « Accord reçu » (accord valide et
 * annonce consentie non publiée) dont une annonce au moins n'est pas encore réclamée par code (TCK-3121), lien encore utile
 * à cette date, aucune réponse API non tranchée (verrou d'ADR-0081, la règle de
 * {@see RadarOutreachWorkflow::replyPending()}), sous la limite et l'écart — et, pour l'envoyer, prise en charge par
 * l'opérateur. L'aperçu dit ce qui bloque et ne rend alors ni texte ni lien `wa.me` ; l'envoi rejuge tout sous le verrou
 * de l'annonceur, et recompose lui-même le texte : celui du client n'est jamais lu.
 *
 * **Deux canaux, ceux du message d'accord** (§5) : « Ouvrir WhatsApp » puis « J'ai envoyé » (`manual`), ou l'API du numéro
 * du Radar (`api`) — seulement si le gabarit `reclamation.v1` est approuvé et configuré (`radar_whatsapp.templates`). Un
 * refus franc de Meta n'écrit rien ; un envoi ambigu vaut envoyé, et une écriture défaite après l'envoi aussi
 * ({@see self::keepSent()}).
 */
final class RadarClaimReminders
{
    public const VERSION = ConsentMessageComposer::CLAIM_REMINDER_VERSION;

    public const CHANNEL_MANUAL = 'manual';

    public const CHANNEL_API = 'api';

    public const REVOKED = 'radar.claim_reminder.revoked';

    public const NOTHING_TO_CLAIM = 'radar.claim_reminder.nothing_to_claim';

    public const EXPIRED = 'radar.claim_reminder.expired';

    public const REPLY_PENDING = 'radar.claim_reminder.reply_pending';

    public const LIMIT_REACHED = 'radar.claim_reminder.limit_reached';

    public const TOO_SOON = 'radar.claim_reminder.too_soon';

    public const NOT_CLAIMED_BY_YOU = 'radar.claim_reminder.not_claimed_by_you';

    /** Le statut HTTP de chaque refus, à l'envoi. */
    private const STATUS = [
        'radar.advertiser.do_not_contact' => 422,
        self::REVOKED => 422,
        self::NOTHING_TO_CLAIM => 422,
        self::EXPIRED => 410,
        self::REPLY_PENDING => 409,
        self::LIMIT_REACHED => 422,
        self::TOO_SOON => 422,
    ];

    public function __construct(
        private readonly ConsentMessageComposer $composer,
        private readonly ClaimLinks $claimLinks,
        private readonly RadarAdvertiserQueues $queues,
        private readonly RadarConsentCoverage $coverage,
        private readonly RadarOutreachWorkflow $outreaches,
        private readonly AdvertiserClaim $claim,
        private readonly RadarWhatsappNumber $number,
        private readonly RadarWhatsappDriver $driver,
    ) {}

    /**
     * @return array{version: string, locale: ?string, blocking: list<string>, claim_expires_at: ?string, reminders: array{sent: int, max: int, last_sent_at: ?string, next_possible_at: ?string}, text: ?string, wa_me: ?string, api_channel_available: bool}
     */
    public function preview(RadarAdvertiser $advertiser): array
    {
        $accord = $this->accord($advertiser);
        $blocking = $this->blocking($advertiser, $accord);
        $expiresAt = $this->deadline($advertiser, $accord);
        $text = $blocking === [] && $accord !== null ? $this->text($advertiser, $accord) : null;

        return [
            'version' => self::VERSION,
            'locale' => $accord?->locale,
            'blocking' => $blocking,
            'claim_expires_at' => BaseResource::instantOnWire($expiresAt),
            'reminders' => $this->reminders($advertiser, $accord),
            'text' => $text,
            // Le numéro de l'ANNONCEUR seul (ADR-0077 §5) : sans blocage, il en a un (sinon `revoked`).
            'wa_me' => $text === null ? null : RadarWaMe::url((string) $advertiser->phone, $text),
            'api_channel_available' => RadarWhatsappTemplate::templateName(self::VERSION) !== null && $this->number->available(),
        ];
    }

    /**
     * La relance est envoyée : par l'opérateur (`manual`, « J'ai envoyé ») ou par l'API (`api`). Tout se rejuge sous le
     * verrou de l'annonceur et sa prise en charge ; le texte enregistré est celui que le serveur compose.
     *
     * @return array{reminder: RadarClaimReminder, preview: array<string, mixed>}
     */
    public function send(RadarAdvertiser $advertiser, string $channel, User $by): array
    {
        $templateName = null;
        if ($channel === self::CHANNEL_API) {
            $templateName = RadarWhatsappTemplate::templateName(self::VERSION);
            abort_code_if($templateName === null, 422, 'radar.whatsapp.template_missing');
            $this->number->assertUsable();
        }

        /** @var array{accord: RadarOutreach, text: string, columns: array<string, mixed>}|null $sent ce qui est parti par l'API */
        $sent = null;
        /** @var RadarClaimReminder|null $written la relance écrite, que sa transaction a pu défaire */
        $written = null;
        try {
            $reminder = DB::transaction(function () use ($advertiser, $channel, $by, $templateName, &$sent, &$written): RadarClaimReminder {
                $locked = RadarAdvertiser::query()->whereKey($advertiser->getKey())->lockForUpdate()->firstOrFail();
                abort_code_unless(
                    $locked->claimed_by_id === $by->id && $locked->claim_expires_at?->isFuture() === true,
                    409,
                    self::NOT_CLAIMED_BY_YOU,
                );
                $this->claim->assertHeld($locked, $by);

                $accord = $this->accord($locked);
                $blocking = $this->blocking($locked, $accord);
                if ($blocking !== []) {
                    $code = $blocking[0];
                    abort_code(self::STATUS[$code] ?? 422, $code, $code === self::TOO_SOON ? ['next_possible_at' => $this->reminders($locked, $accord)['next_possible_at']] : []);
                }
                /** @var RadarOutreach $accord une relance sans blocage a son accord */
                $text = $this->text($locked, $accord);

                $columns = ['channel' => RadarOutreachChannel::WhatsappManual];
                if ($channel === self::CHANNEL_API) {
                    $columns = $this->dispatch($locked, $accord, (string) $templateName);
                    $sent = ['accord' => $accord, 'text' => $text, 'columns' => $columns];
                }

                return $written = $this->record($locked, $accord, $text, $by, $columns);
            });
        } catch (Throwable $error) {
            if ($sent === null) {
                throw $error;
            }
            $reminder = $this->keepSent($advertiser, $by, $sent, $written, $error);
        }

        return ['reminder' => $reminder, 'preview' => $this->preview($advertiser->refresh())];
    }

    /**
     * TCK-3115 (ADR-0081 §3, ADR-0143 §5) — Meta a la relance, mais une erreur a suivi : sans ceci, un second clic
     * l'enverrait de nouveau. Elle est gardée, envoyée et ambiguë, avec l'identifiant de Meta s'il y en a un, sans rappeler
     * Meta. Rien n'est rejugé : le message est parti, et le taire le ferait partir encore. Une erreur venue APRÈS la
     * validation (un effet `afterCommit`) laisse la relance en base : elle est rendue telle quelle. Si cette écriture
     * échoue à son tour, l'erreur remonte et le journal reste.
     *
     * @param  array{accord: RadarOutreach, text: string, columns: array<string, mixed>}  $sent
     */
    private function keepSent(RadarAdvertiser $advertiser, User $by, array $sent, ?RadarClaimReminder $written, Throwable $error): RadarClaimReminder
    {
        Log::error('[radar.whatsapp] erreur après l\'envoi d\'une relance de réclamation, gardée envoyée', [
            'advertiser_id' => $advertiser->id,
            'provider_message_id' => $sent['columns']['provider_message_id'],
            'error' => class_basename($error),
        ]);

        return DB::transaction(function () use ($advertiser, $by, $sent, $written): RadarClaimReminder {
            $locked = RadarAdvertiser::query()->whereKey($advertiser->getKey())->lockForUpdate()->firstOrFail();
            $kept = $written === null ? null : RadarClaimReminder::query()->find($written->getKey());

            return $kept ?? $this->record($locked, $sent['accord'], $sent['text'], $by, ['provider_status' => RadarWhatsappOutreach::STATUS_AMBIGUOUS] + $sent['columns']);
        });
    }

    /**
     * La relance et sa ligne de journal, dans la transaction et sous le verrou de l'appelant.
     *
     * @param  array<string, mixed>  $columns  les colonnes du canal
     */
    private function record(RadarAdvertiser $locked, RadarOutreach $accord, string $text, User $by, array $columns): RadarClaimReminder
    {
        $reminder = RadarClaimReminder::query()->create([
            'radar_advertiser_id' => $locked->id,
            'radar_outreach_id' => $accord->id,
            'version' => self::VERSION,
            'locale' => $accord->locale,
            'message' => $text,
            'sent_at' => now(),
            'sent_by_id' => $by->id,
        ] + $columns);

        // Le journal nomme le geste et les identifiants, jamais le texte ni le numéro.
        activity('Admin')
            ->causedBy($by)
            ->performedOn($locked)
            ->withProperties([
                'advertiser_id' => $locked->id,
                'outreach_id' => $accord->id,
                'reminder_id' => $reminder->id,
                'version' => self::VERSION,
                'channel' => $reminder->channel->value,
                'provider_status' => $reminder->provider_status,
            ])
            ->event('radar_claim_reminder_sent')
            ->log('Relance de réclamation envoyée à l\'annonceur du Radar');

        return $reminder;
    }

    /**
     * L'accord dont le lien court : le message porteur d'un accord valide le plus récent (la définition de la file).
     */
    public function accord(RadarAdvertiser $advertiser): ?RadarOutreach
    {
        return RadarOutreach::query()
            ->where('radar_advertiser_id', $advertiser->getKey())
            ->whereIn('id', RadarConsent::query()->valid()->select('radar_consents.radar_outreach_id'))
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->first();
    }

    /**
     * Ce qui empêche une relance, dans l'ordre où l'envoi le refuse : le premier code est celui de la réponse.
     *
     * @return list<string>
     */
    private function blocking(RadarAdvertiser $advertiser, ?RadarOutreach $accord): array
    {
        if ($advertiser->do_not_contact_at !== null) {
            return ['radar.advertiser.do_not_contact'];
        }
        if (ClaimLinks::revoked($advertiser)) {
            return [self::REVOKED];
        }
        if ($accord === null || ! $this->queues->contains($advertiser, RadarAdvertiserQueues::CONSENTED) || ! $this->unclaimedLeft($advertiser)) {
            return [self::NOTHING_TO_CLAIM];
        }
        $blocking = [];
        if (now()->greaterThanOrEqualTo($this->deadline($advertiser, $accord))) {
            $blocking[] = self::EXPIRED;
        }
        if ($this->outreaches->replyPending($advertiser)) {
            $blocking[] = self::REPLY_PENDING;
        }
        $sent = $this->sentFor($accord);
        if ($sent->count() >= self::max()) {
            $blocking[] = self::LIMIT_REACHED;
        } elseif ($sent->isNotEmpty() && now()->lessThan(self::after($sent->last()->sent_at))) {
            $blocking[] = self::TOO_SOON;
        }

        return $blocking;
    }

    /**
     * TCK-3121 — reste-t-il une annonce de la file « Accord reçu » (consentie, sans motif) que l'annonceur n'a pas réclamée par
     * code ? Une annonce réclamée garde cette étape jusqu'à sa publication ({@see RadarConsentCoverage::coveredByOtpOf()}).
     */
    private function unclaimedLeft(RadarAdvertiser $advertiser): bool
    {
        return $advertiser->listings()
            ->where('stage', RadarListingStage::Consented->value)
            ->whereNull('stage_reason')
            ->whereNotIn('id', $this->coverage->coveredByOtpOf($advertiser))
            ->exists();
    }

    /**
     * @return array{sent: int, max: int, last_sent_at: ?string, next_possible_at: ?string}
     */
    private function reminders(RadarAdvertiser $advertiser, ?RadarOutreach $accord): array
    {
        $sent = $accord === null ? collect() : $this->sentFor($accord);

        return $this->summary($sent->count(), $sent->last()?->sent_at, $this->deadline($advertiser, $accord));
    }

    /**
     * Les relances d'un accord telles que la console les lit : combien, la dernière, la prochaine possible (`null` à la
     * limite, avant la première — elle n'attend pas —, ou quand elle tomberait à la date annoncée ou après). Une seule
     * règle pour l'aperçu, la fiche et la file « Accord reçu » ({@see self::listColumns()}).
     *
     * @param  CarbonInterface|null  $usableUntil  {@see self::usableUntil()}
     * @return array{sent: int, max: int, last_sent_at: ?string, next_possible_at: ?string}
     */
    public function summary(int $sent, ?CarbonInterface $lastSentAt, ?CarbonInterface $usableUntil): array
    {
        $next = null;
        if ($usableUntil !== null && $lastSentAt !== null && $sent < self::max()) {
            $candidate = self::after($lastSentAt);
            $next = $candidate->lessThan($usableUntil) ? $candidate : null;
        }

        return [
            'sent' => $sent,
            'max' => self::max(),
            'last_sent_at' => BaseResource::instantOnWire($lastSentAt),
            'next_possible_at' => BaseResource::instantOnWire($next),
        ];
    }

    /** La date jusqu'à laquelle le lien sert : son échéance, ou la purge des annonces si elle vient avant ; null sans lien. */
    public function usableUntil(?CarbonInterface $linkIssuedAt, ?CarbonInterface $purgeAt): ?CarbonInterface
    {
        if ($linkIssuedAt === null) {
            return null;
        }
        $expiresAt = $this->claimLinks->expiresAt($linkIssuedAt);

        return $purgeAt !== null && $purgeAt->lessThan($expiresAt) ? $purgeAt : $expiresAt;
    }

    private function deadline(RadarAdvertiser $advertiser, ?RadarOutreach $accord): ?CarbonInterface
    {
        $purgeAt = self::purgeAt()->where('radar_listings.radar_advertiser_id', $advertiser->getKey())->value('purge_at');

        return $this->usableUntil($accord?->created_at, $purgeAt === null ? null : CarbonImmutable::parse($purgeAt));
    }

    /**
     * La première purge à venir des annonces de la file « Accord reçu » (consenties, sans motif) ; si toutes sont échues — la
     * purge passe une fois par jour —, la dernière, déjà passée.
     */
    private static function purgeAt(): QueryBuilder
    {
        return RadarListing::query()->toBase()
            ->where('radar_listings.stage', RadarListingStage::Consented->value)
            ->whereNull('radar_listings.stage_reason')
            ->selectRaw('coalesce(min(radar_listings.purge_at) filter (where radar_listings.purge_at > ?), max(radar_listings.purge_at)) as purge_at', [now()->toDateTimeString()]);
    }

    /**
     * Trois sous-requêtes corrélées à `radar_advertisers`, pour la file « Accord reçu » : le nombre de relances de l'accord dont
     * le lien court, la date de la dernière, et la purge de ses annonces. Pas de N+1, quelle que soit la page.
     *
     * @return array<string, Builder<RadarClaimReminder>|QueryBuilder>
     */
    public static function listColumns(): array
    {
        $ofCurrentAccord = fn () => RadarClaimReminder::query()
            ->whereColumn('radar_claim_reminders.radar_advertiser_id', 'radar_advertisers.id')
            ->where('radar_claim_reminders.radar_outreach_id', '=', fn ($accord) => $accord
                ->from('radar_outreaches')
                ->select('radar_outreaches.id')
                ->whereColumn('radar_outreaches.radar_advertiser_id', 'radar_advertisers.id')
                ->whereIn('radar_outreaches.id', RadarConsent::query()->valid()->select('radar_consents.radar_outreach_id'))
                ->orderByDesc('radar_outreaches.created_at')
                ->orderByDesc('radar_outreaches.id')
                ->limit(1));

        return [
            'claim_reminders_sent' => $ofCurrentAccord()->selectRaw('count(*)'),
            'claim_reminders_last_at' => $ofCurrentAccord()->selectRaw('max(radar_claim_reminders.sent_at)'),
            'claim_reminders_purge_at' => self::purgeAt()->whereColumn('radar_listings.radar_advertiser_id', 'radar_advertisers.id'),
        ];
    }

    /** @return Collection<int, RadarClaimReminder> les relances de cet accord, la plus ancienne d'abord */
    private function sentFor(RadarOutreach $accord): Collection
    {
        return RadarClaimReminder::query()->where('radar_outreach_id', $accord->id)->orderBy('sent_at')->orderBy('id')->get(['id', 'sent_at']);
    }

    private function text(RadarAdvertiser $advertiser, RadarOutreach $accord): string
    {
        return $this->composer->claimReminder($accord->locale, $this->claimUrl($advertiser, $accord), $this->deadline($advertiser, $accord));
    }

    /** Le lien du message d'accord, à l'identique : même émission (`created_at`), même langue. */
    private function claimUrl(RadarAdvertiser $advertiser, RadarOutreach $accord): string
    {
        return $this->claimLinks->url($advertiser, $accord->created_at, $accord->locale);
    }

    /**
     * L'envoi par l'API, sous les verrous, toutes les règles rejugées : un refus franc lève (rien n'est écrit) ; un envoi
     * ambigu vaut envoyé (ADR-0081 : écrire deux fois expose le numéro aux signalements).
     *
     * @return array<string, mixed>
     */
    private function dispatch(RadarAdvertiser $advertiser, RadarOutreach $accord, string $templateName): array
    {
        $language = ((array) config('radar_whatsapp.template_languages', []))[$accord->locale] ?? null;
        abort_code_if(! is_string($language) || $language === '', 422, 'radar.whatsapp.template_missing');
        $params = $this->composer->claimReminderParams($accord->locale, $this->claimUrl($advertiser, $accord), $this->deadline($advertiser, $accord));
        $result = $this->driver->sendTemplate((string) $advertiser->phone, new WhatsappTemplateRef($templateName, $language, $params), bin2hex(random_bytes(20)));

        if ($result->isTerminalSuccess()) {
            Log::info('[radar.whatsapp] relance de réclamation acceptée par Meta', ['advertiser_id' => $advertiser->id, 'provider_message_id' => $result->providerMessageId]);

            return ['channel' => RadarOutreachChannel::WhatsappCloud, 'provider_message_id' => $result->providerMessageId, 'provider_status' => RadarWhatsappOutreach::STATUS_ACCEPTED];
        }
        if ($result->ambiguous) {
            Log::warning('[radar.whatsapp] relance de réclamation ambiguë, marquée envoyée', ['advertiser_id' => $advertiser->id, 'reason' => $result->failureReason]);

            return ['channel' => RadarOutreachChannel::WhatsappCloud, 'provider_message_id' => null, 'provider_status' => RadarWhatsappOutreach::STATUS_AMBIGUOUS];
        }
        Log::warning('[radar.whatsapp] relance de réclamation refusée', ['advertiser_id' => $advertiser->id, 'reason' => $result->failureReason]);
        abort_code(502, 'radar.whatsapp.send_failed', ['reason' => $result->failureReason]);
    }

    private static function max(): int
    {
        return max(0, (int) config('radar.claim.reminder_max'));
    }

    private static function after(CarbonInterface $sentAt): CarbonImmutable
    {
        return CarbonImmutable::instance($sentAt)->addDays(max(0, (int) config('radar.claim.reminder_after_days')));
    }
}
