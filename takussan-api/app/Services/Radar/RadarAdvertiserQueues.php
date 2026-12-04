<?php

namespace App\Services\Radar;

use App\Models\Enums\RadarListingStage;
use App\Models\RadarAdvertiser;
use App\Models\RadarConsent;
use App\Models\RadarOutreach;
use Carbon\CarbonImmutable;
use DateTimeInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Query\Builder as QueryBuilder;

/**
 * TCK-3060 (ADR-0077, audit 12, décisions 1a, 3a, 7a) — LES files du démarchage, définies ici et nulle part ailleurs :
 * la liste (`filter[queue]`), le compte par file (`queue-counts`), le tableau de bord, l'état de la fiche et l'accueil
 * les lisent toutes par {@see self::apply()}. Une file inconnue ne rend rien : elle ne dit pas « tout ».
 *
 * L'ordre de {@see self::QUEUES} est celui des onglets. Exclusivité : un annonceur de `replied` sort d'`awaiting` et de
 * `follow_up` ({@see RadarFollowUps::due()}, {@see RadarFollowUps::awaiting()}) ; `to_contact` et `left_to_operator` n'en
 * dépendent pas.
 *
 * **Le lien de réclamation d'un annonceur d'`consented`** : celui du DERNIER message porteur d'un accord valide (le plus
 * récent `created_at` parmi les messages dont une réponse est confirmée et non révoquée) — c'est son `created_at` qui signe
 * le lien ({@see ConsentMessageComposer::claimUrlFor()}), et un lien plus récent expire plus tard. L'échéance se calcule
 * par {@see ClaimLinks::expiresAt()}, jamais recomptée.
 */
final class RadarAdvertiserQueues
{
    public const REPLIED = 'replied';

    public const TO_CONTACT = 'to_contact';

    public const FOLLOW_UP = 'follow_up';

    public const CONSENTED = 'consented';

    public const LEFT_TO_OPERATOR = 'left_to_operator';

    public const AWAITING = 'awaiting';

    /** L'ordre des onglets, et celui de la réponse de `queue-counts`. */
    public const QUEUES = [self::REPLIED, self::TO_CONTACT, self::FOLLOW_UP, self::CONSENTED, self::LEFT_TO_OPERATOR, self::AWAITING];

    public function __construct(private readonly RadarFollowUps $followUps, private readonly ClaimLinks $claimLinks) {}

    /**
     * Restreint une requête d'annonceurs à la file. Aucun tri ici : un `count()` garde l'`ORDER BY` d'un constructeur, et
     * PostgreSQL refuse un tri corrélé sous un agrégat. Le tri de la file est {@see self::order()}.
     *
     * @param  Builder<RadarAdvertiser>  $query
     * @return Builder<RadarAdvertiser>
     */
    public function apply(Builder $query, ?string $queue): Builder
    {
        return match ($queue) {
            self::REPLIED => $query->whereIn('radar_advertisers.id', $this->followUps->pendingReplies()->select('radar_consents.radar_advertiser_id')),
            self::TO_CONTACT => $query->whereNull('radar_advertisers.do_not_contact_at')
                ->whereHas('listings', fn (Builder $q) => $q->where('stage', RadarListingStage::Reviewed->value)),
            self::AWAITING => $query->whereIn('radar_advertisers.id', $this->followUps->awaiting()->select('radar_outreaches.radar_advertiser_id')),
            self::FOLLOW_UP => $query->whereIn('radar_advertisers.id', $this->followUps->due()->select('radar_outreaches.radar_advertiser_id')),
            // Un accord valide, et au moins une annonce `consented` que rien n'a publiée et que la publication automatique n'a
            // pas laissée (sans `stage_reason` ; avec, c'est `left_to_operator`). Pas de STOP.
            self::CONSENTED => $query->whereNull('radar_advertisers.do_not_contact_at')
                ->whereIn('radar_advertisers.id', RadarConsent::query()->valid()->select('radar_consents.radar_advertiser_id'))
                ->whereHas('listings', fn (Builder $q) => $q->where('stage', RadarListingStage::Consented->value)->whereNull('stage_reason')),
            // TCK-2413 — une annonce réclamée que la publication a laissée à l'opérateur : `consented`, avec le code de la
            // raison (`PublishClaimedRadarListings`) ; celle que le job n'a pas encore vue n'en a pas.
            self::LEFT_TO_OPERATOR => $query->whereNull('radar_advertisers.do_not_contact_at')
                ->whereHas('listings', fn (Builder $q) => $q->where('stage', RadarListingStage::Consented->value)->whereNotNull('stage_reason')),
            default => $query->whereRaw('1 = 0'),
        };
    }

    /**
     * Le tri propre à une file, posé AVANT le tri par défaut de la liste : `replied`, la réponse la plus ancienne d'abord ;
     * `consented`, l'échéance du lien la plus proche d'abord. Les autres files gardent le tri de la liste.
     *
     * @param  Builder<RadarAdvertiser>  $query
     * @return Builder<RadarAdvertiser>
     */
    public function order(Builder $query, ?string $queue): Builder
    {
        return match ($queue) {
            self::REPLIED => $query->orderBy($this->oldestPendingReplyAt()),
            self::CONSENTED => $query->orderBy($this->claimLinkIssuedAt()),
            default => $query,
        };
    }

    /** @return array<string, int> le compte de chaque file, dans l'ordre des onglets : une requête par file. */
    public function counts(): array
    {
        $counts = [];
        foreach (self::QUEUES as $queue) {
            $counts[$queue] = $this->apply(RadarAdvertiser::query(), $queue)->count();
        }

        return $counts;
    }

    /** L'annonceur est-il dans cette file — la même définition que la liste. */
    public function contains(RadarAdvertiser $advertiser, string $queue): bool
    {
        return $this->apply(RadarAdvertiser::query()->whereKey($advertiser->getKey()), $queue)->exists();
    }

    /**
     * Sous-requête corrélée : la réception de la plus ancienne réponse à lire de l'annonceur.
     *
     * @return Builder<RadarConsent>
     */
    public function oldestPendingReplyAt(): Builder
    {
        return $this->followUps->pendingReplies()
            ->selectRaw('min(radar_consents.created_at)')
            ->whereColumn('radar_consents.radar_advertiser_id', 'radar_advertisers.id');
    }

    /**
     * Sous-requête corrélée : l'émission du lien de réclamation de l'annonceur (le `created_at` du dernier message porteur
     * d'un accord valide). L'échéance en découle par {@see ClaimLinks::expiresAt()}.
     */
    public function claimLinkIssuedAt(): QueryBuilder
    {
        return RadarOutreach::query()->toBase()
            ->selectRaw('max(radar_outreaches.created_at)')
            ->whereIn('radar_outreaches.id', RadarConsent::query()->valid()->select('radar_consents.radar_outreach_id'))
            ->whereColumn('radar_outreaches.radar_advertiser_id', 'radar_advertisers.id');
    }

    /**
     * Sous-requête corrélée : la confirmation la plus récente d'un accord valide de l'annonceur.
     *
     * @return Builder<RadarConsent>
     */
    public function latestConfirmedAt(): Builder
    {
        return RadarConsent::query()->valid()
            ->selectRaw('max(radar_consents.confirmed_at)')
            ->whereColumn('radar_consents.radar_advertiser_id', 'radar_advertisers.id');
    }

    /**
     * Les annonceurs d'`consented` dont le lien expire à `$by` ou avant (déjà expiré compris : il attend toujours un geste).
     *
     * @return Builder<RadarAdvertiser>
     */
    public function consentedWithLinkExpiringBy(DateTimeInterface $by): Builder
    {
        $issuedBy = $this->claimLinks->issuedAtFor(CarbonImmutable::instance($by));

        return $this->apply(RadarAdvertiser::query(), self::CONSENTED)
            ->where($this->claimLinkIssuedAt(), '<=', $issuedBy);
    }
}
