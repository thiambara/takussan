<?php

namespace App\Http\Resources\Api\Admin;

use App\Http\Resources\Bases\BaseResource;
use App\Models\Enums\RadarListingStage;
use App\Models\GeoNeighborhood;
use App\Models\RadarAdvertiser;
use App\Models\RadarClaimReminder;
use App\Models\RadarConsent;
use App\Services\Radar\AdvertiserAccountRelease;
use App\Services\Radar\ClaimLinks;
use App\Services\Radar\RadarAdvertiserState;
use App\Services\Radar\RadarClaimReminders;
use App\Services\Radar\RadarConsentCoverage;
use App\Services\Radar\RadarFollowUps;
use App\Services\Radar\RadarPublisher;
use App\Services\Radar\RadarReviewFields;
use App\Services\Radar\Whatsapp\RadarWhatsappInbox;
use App\Services\Radar\Whatsapp\RadarWhatsappNumber;
use App\Services\Radar\Whatsapp\RadarWhatsappReceipts;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;

/**
 * TCK-2388 (ADR-0077 §3, §4, §11) — un annonceur du Radar pour la console : une LIGNE de file (liste) ou la FICHE
 * ({@see self::asCard()}), poste de travail du démarchage. Chaque colonne passe par `whenHas` : sous un sparse
 * fieldset, une colonne non lue est omise plutôt qu'inventée nulle. La prise en charge (`claim`) est un objet
 * CALCULÉ — les colonnes de la prise ne sont pas dans `$queryFields` — et n'est rendue que si elles ont été lues
 * (la liste les ajoute à un sparse fieldset : `App\Http\Controllers\Api\Admin\RadarAdvertiserController::index()`) ;
 * une prise expirée n'est à personne : `null`.
 *
 * Les captures d'une réponse portent une URL signée (voir {@see RadarConsentResource}).
 */
class RadarAdvertiserResource extends BaseResource
{
    private bool $card = false;

    /** La fiche : annonces, messages et réponses chargés par le contrôleur. */
    public function asCard(): static
    {
        $this->card = true;

        return $this;
    }

    /**
     * La prise en charge telle que le front la lit : `{by: {id, name}, until, mine}`, ou `null` si personne ne la tient.
     *
     * @return array{by: array{id: int, name: string}, until: string|null, mine: bool}|null
     */
    public static function claimOf(RadarAdvertiser $advertiser, ?int $viewerId): ?array
    {
        if ($advertiser->claimed_by_id === null || $advertiser->claim_expires_at?->isFuture() !== true) {
            return null;
        }

        return [
            'by' => ['id' => $advertiser->claimed_by_id, 'name' => $advertiser->claimer?->nameWithoutContact() ?? '—'],
            'until' => static::instantOnWire($advertiser->claim_expires_at),
            'mine' => $advertiser->claimed_by_id === $viewerId,
        ];
    }

    public function toArray(Request $request): array
    {
        $row = [
            'id' => $this->whenHas('id'),
            'phone' => $this->whenHas('phone'),
            'display_name' => $this->whenHas('display_name'),
            'nature' => $this->whenHas('nature', fn () => $this->enumValue($this->nature)),
            'do_not_contact_at' => $this->whenHas('do_not_contact_at', fn () => $this->iso($this->do_not_contact_at)),
            'claim' => $this->when(
                array_key_exists('claim_expires_at', $this->resource->getAttributes()),
                fn () => static::claimOf($this->resource, $request->user()?->id),
            ),
        ];

        return $this->card ? $row + $this->cardPart($request) : $row + $this->rowPart();
    }

    /** @return array<string, mixed> */
    private function rowPart(): array
    {
        $counts = [];
        foreach (['reviewed', 'contacted', 'consented'] as $stage) {
            if (array_key_exists("{$stage}_count", $this->resource->getAttributes())) {
                $counts[$stage] = (int) $this->resource->getAttribute("{$stage}_count");
            }
        }

        return [
            'counts' => $this->when($counts !== [], $counts),
            // TCK-2413 — l'échéance de purge de la première annonce que la publication a laissée (`null` : aucune).
            'left_purge_at' => $this->when(
                array_key_exists('left_purge_at', $this->resource->getAttributes()),
                fn () => $this->iso($this->resource->left_purge_at),
            ),
            'follow_up' => $this->whenLoaded('outreaches', function () {
                $followUps = app(RadarFollowUps::class);
                // La relation est contrainte aux messages ouverts : le plus récemment envoyé.
                $open = $this->outreaches->sortByDesc(fn ($o) => [$o->sent_at, $o->id])->first();

                return $open === null ? null : [
                    'outreach_id' => $open->id,
                    'sent_at' => $this->iso($open->sent_at),
                    'due_at' => $this->iso($followUps->dueAt($open)),
                    'rank' => $open->follow_up_rank,
                    'propose_no_answer' => $followUps->proposesNoAnswer($open),
                ];
            }),
            // TCK-3060 — chaque colonne de file n'est rendue que dans sa file (le contrôleur ne la charge que là).
            'reply' => $this->whenLoaded('consents', fn () => $this->replyColumn()),
            'oldest_reviewed_at' => $this->when(
                array_key_exists('oldest_reviewed_at', $this->resource->getAttributes()),
                fn () => $this->iso($this->resource->oldest_reviewed_at),
            ),
            'consent' => $this->when(
                array_key_exists('claim_link_issued_at', $this->resource->getAttributes()),
                fn () => [
                    'confirmed_at' => $this->iso($this->resource->consent_confirmed_at),
                    'claim_expires_at' => $this->resource->claim_link_issued_at === null
                        ? null
                        : $this->iso(app(ClaimLinks::class)->expiresAt($this->resource->claim_link_issued_at)),
                    'consented_count' => (int) $this->resource->getAttribute('consented_open_count'),
                ],
            ),
            // TCK-3063 (ADR-0143) — les relances de réclamation de l'accord dont le lien court : dans « Accord reçu » seule.
            'claim_reminders' => $this->when(
                array_key_exists('claim_reminders_sent', $this->resource->getAttributes()),
                fn () => ($reminders = app(RadarClaimReminders::class))->summary(
                    (int) $this->resource->getAttribute('claim_reminders_sent'),
                    $this->resource->claim_reminders_last_at === null ? null : CarbonImmutable::parse($this->resource->claim_reminders_last_at),
                    $reminders->usableUntil(
                        $this->resource->claim_link_issued_at === null ? null : CarbonImmutable::parse($this->resource->claim_link_issued_at),
                        $this->resource->claim_reminders_purge_at === null ? null : CarbonImmutable::parse($this->resource->claim_reminders_purge_at),
                    ),
                ),
            ),
        ];
    }

    /** Le nombre de caractères de l'extrait d'une réponse à lire. */
    public const REPLY_EXCERPT_MAX = 140;

    /**
     * TCK-3060 — la réponse à lire la plus récente (la relation est contrainte aux réponses à lire par le contrôleur) :
     * l'extrait du texte reçu ou de la transcription, `null` pour des captures sans transcription — et pour une réponse
     * purgée, dont `RadarPurger` a vidé la transcription et le verdict.
     *
     * @return array<string, mixed>|null
     */
    private function replyColumn(): ?array
    {
        $reply = $this->consents->sortByDesc(fn ($c) => [$c->created_at, $c->id])->first();
        if ($reply === null) {
            return null;
        }
        $verdict = is_array($reply->ai_verdict) ? $reply->ai_verdict : null;
        $text = RadarWhatsappInbox::replyText($reply->transcript) ?? ($verdict['reply_text'] ?? null) ?? $reply->transcript;

        return [
            'excerpt' => $text === null || trim((string) $text) === '' ? null : mb_substr(trim((string) $text), 0, self::REPLY_EXCERPT_MAX),
            'proof' => $this->enumValue($reply->proof),
            'received_at' => $this->iso($reply->created_at),
            // Le verdict porte `classification` : la console le lit sous `decision`.
            'ai_verdict' => $verdict === null ? null : [
                'decision' => $verdict['classification'] ?? null,
                'confidence' => $verdict['confidence'] ?? null,
            ],
            'verification_status' => $this->enumValue($reply->verification_status),
            // TCK-3061 (clôture) — qui a déposé les captures (`null` pour une réponse reçue par l'API, sans déposant).
            'deposited_by' => $reply->deposited_by_id === null || ! $reply->relationLoaded('depositor') || $reply->depositor === null
                ? null
                : ['id' => (int) $reply->deposited_by_id, 'name' => $reply->depositor->nameWithoutContact()],
            'listing' => $this->replyListing($reply),
        ];
    }

    /**
     * TCK-3061 (clôture) — l'annonce que la réponse concerne : la première (plus petit identifiant) des annonces non
     * purgées du message, comme la fiche les range ; son titre et le quartier LU (le texte de l'annonce — un quartier
     * rattaché demanderait une requête par ligne).
     *
     * @return array{id: int, title: string|null, neighborhood: string|null}|null
     */
    private function replyListing(RadarConsent $reply): ?array
    {
        if (! $reply->relationLoaded('outreach') || $reply->outreach === null || ! $reply->outreach->relationLoaded('listings')) {
            return null;
        }
        $first = $reply->outreach->listings->where('stage', '!=', RadarListingStage::Purged)->sortBy('id')->first();
        if ($first === null) {
            return null;
        }
        $values = RadarReviewFields::values($first->extracted ?? []);
        $texte = fn ($v) => is_string($v) && trim($v) !== '' ? trim($v) : null;

        return [
            'id' => (int) $first->id,
            'title' => $texte($values['title']),
            'neighborhood' => $texte($values['neighborhood']),
        ];
    }

    /** @return array<string, mixed> */
    private function cardPart(Request $request): array
    {
        $listings = $this->listings->where('stage', '!=', RadarListingStage::Purged)->sortBy('id')->values();
        $covered = app(RadarConsentCoverage::class)->coveredAmong($listings->pluck('id')->map(fn ($id) => (int) $id)->all());
        $neighborhoods = GeoNeighborhood::query()
            ->whereIn('id', $listings->map(fn ($l) => $l->extracted['neighborhood']['neighborhood_id'] ?? null)->filter()->all())
            ->pluck('name', 'id');

        $followUps = app(RadarFollowUps::class);
        $open = $followUps->open()->where('radar_outreaches.radar_advertiser_id', $this->id)->pluck('radar_outreaches.id')->all();

        return [
            // TCK-2395 — l'envoi par l'API du numéro du Radar est-il possible ici (le bouton de TCK-2426) : la configuration
            // seule ; la garde du numéro des notifications se juge à l'envoi.
            'whatsapp_api_available' => app(RadarWhatsappNumber::class)->available(),
            'nature_signals' => $this->whenHas('nature_signals', fn () => $this->nature_signals ?? []),
            'listings' => $listings->map(function ($listing) use ($covered, $neighborhoods): array {
                $values = RadarReviewFields::values($listing->extracted ?? []);
                $linked = $values['neighborhood_id'] === null ? null : ($neighborhoods[$values['neighborhood_id']] ?? null);

                return [
                    'id' => $listing->id,
                    'stage' => $this->enumValue($listing->stage),
                    'source_site' => $this->enumValue($listing->source_site),
                    'title' => $values['title'],
                    'price' => $values['price'],
                    'property_type' => $values['property_type'],
                    'contract' => $values['contract'],
                    'neighborhood' => $linked ?? $values['neighborhood'],
                    'bedrooms' => $values['bedrooms'],
                    'covered_by_consent' => in_array($listing->id, $covered, true),
                    'created_at' => $this->iso($listing->created_at),
                    // TCK-2413 — un code : pourquoi la publication de la réclamation a laissé l'annonce à l'opérateur.
                    'stage_reason' => $listing->stage_reason,
                    // L'échéance de purge d'une annonce jamais publiée (ADR-0077 §9) : la console la montre sur l'annonce laissée.
                    'purge_at' => $this->iso($listing->purge_at),
                ];
            })->all(),
            'outreaches' => $this->outreaches
                ->sortByDesc(fn ($o) => [$o->created_at, $o->id])
                ->values()
                // L'annonceur est déjà là : le lien `wa.me` lit son numéro sans requête de plus.
                ->each(fn ($outreach) => $outreach->setRelation('advertiser', $this->resource))
                ->map(fn ($outreach) => (new RadarOutreachResource($outreach))
                    ->withFollowUp(in_array($outreach->id, $open, true) ? [
                        'due_at' => $this->iso($followUps->dueAt($outreach)),
                        'propose_no_answer' => $followUps->proposesNoAnswer($outreach),
                    ] : null)
                    ->resolve($request))
                ->all(),
            // TCK-3063 (ADR-0143 §6) — les relances de réclamation envoyées, la plus récente d'abord : un type d'envoi distinct
            // des messages, avec son texte exact et sa version, pour l'historique de la fiche.
            'claim_reminders' => RadarClaimReminder::query()
                ->where('radar_advertiser_id', $this->resource->getKey())
                ->with('sender:id,first_name,last_name,username')
                ->orderByDesc('sent_at')
                ->orderByDesc('id')
                ->get()
                ->map(fn (RadarClaimReminder $reminder): array => [
                    'id' => $reminder->id,
                    'outreach_id' => $reminder->radar_outreach_id,
                    'version' => $reminder->version,
                    'locale' => $reminder->locale,
                    'message' => $reminder->message,
                    'channel' => $this->enumValue($reminder->channel),
                    'provider_status' => $reminder->provider_status,
                    // TCK-3119 — comme pour un message (TCK-2444) : le code de Meta, avec `failed` seulement.
                    'provider_error_code' => $reminder->provider_status === RadarWhatsappReceipts::STATUS_FAILED ? $reminder->provider_error_code : null,
                    'sent_at' => $this->iso($reminder->sent_at),
                    'sent_by' => $reminder->sender === null ? null : ['id' => $reminder->sender->id, 'name' => $reminder->sender->nameWithoutContact()],
                ])
                ->all(),
            'account' => $this->accountPart(),
            // TCK-3060 (décision 7a) — où il en est, depuis quand, le prochain geste (`publish` au seul niveau qui publie).
            'state' => app(RadarAdvertiserState::class)->of($this->resource, $request->user()),
            // TCK-3060 — la préparation résumée de la publication, sans rien du compte à créer : lisible au `support`.
            'publication_readiness' => app(RadarPublisher::class)->readiness($this->resource),
        ];
    }

    /**
     * TCK-2413 — le compte rattaché à l'annonceur : supprimé, il bloque la réclamation tant que le super-admin ne l'a pas
     * délié (`releasable`, {@see AdvertiserAccountRelease}). `claimed` : l'annonceur a réclamé avec ce compte ; sinon le Radar
     * l'a créé pour lui. `null` : aucun compte rattaché.
     *
     * @return array{user_id: int, deleted: bool, releasable: bool, claimed: bool}|null
     */
    private function accountPart(): ?array
    {
        if ($this->resource->user_id === null) {
            return null;
        }

        return [
            'user_id' => (int) $this->resource->user_id,
            'deleted' => AdvertiserAccountRelease::deletedAccount($this->resource),
            'releasable' => AdvertiserAccountRelease::releasable($this->resource),
            'claimed' => AdvertiserAccountRelease::claimedWith($this->resource),
        ];
    }
}
