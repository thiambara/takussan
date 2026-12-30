<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Base\Controller;
use App\Http\Resources\Api\Admin\RadarAdvertiserResource;
use App\Models\Enums\RadarListingStage;
use App\Models\RadarAdvertiser;
use App\Services\Radar\AdvertiserClaim;
use App\Services\Radar\RadarAdvertiserQueues;
use App\Services\Radar\RadarClaimReminders;
use App\Services\Radar\RadarFollowUps;
use App\Support\Http\ParametreUnique;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

/**
 * TCK-2388 (ADR-0077 §3, §4, §11) — les annonceurs du Radar : les files du démarchage, la fiche, et la prise en
 * charge. Toutes les routes sont gardées par `super-admin` + `platform-can:platform.radar.operate`
 * (`routes/api/admin-radar.php`). Lire ne demande pas de prise en charge ; les écritures du démarchage l'exigent
 * (`AdvertiserClaim::assertHeld()`).
 */
class RadarAdvertiserController extends Controller
{
    /**
     * Les files : `filter[queue]=` une de {@see RadarAdvertiserQueues::QUEUES}, `filter[search]`, `filter[nature]`.
     * TCK-3060 : chaque file ne charge que la colonne qu'elle montre ({@see self::queueColumns()}).
     */
    public function index(Request $request, RadarFollowUps $followUps, RadarAdvertiserQueues $queues): JsonResponse
    {
        $query = RadarAdvertiser::buildQuery(null, $request);

        // Les colonnes de la prise en charge ne sont pas demandables par `fields[]` (hors `$queryFields`) ; la
        // ressource en calcule `claim`. Sous un sparse fieldset elles sont chargées ici — sans elles la colonne
        // « prise en charge » de la file ne se calculerait jamais (même motif que TCK-601 / TCK-953).
        if ($query->getQuery()->columns !== null) {
            $query->addSelect(['radar_advertisers.claimed_by_id', 'radar_advertisers.claim_expires_at']);
        }

        $paginator = $query
            // Comptes aliasés : un `withCount` sans alias nomme la colonne d'après la relation (piège n° 7).
            ->withCount([
                'listings as reviewed_count' => fn ($q) => $q->where('stage', RadarListingStage::Reviewed->value),
                'listings as contacted_count' => fn ($q) => $q->where('stage', RadarListingStage::Contacted->value),
                'listings as consented_count' => fn ($q) => $q->where('stage', RadarListingStage::Consented->value),
            ])
            // TCK-2413 — la file « À reprendre » : la première annonce laissée par la publication s'efface à cette date
            // (`purge_at`, 90 jours après la saisie, ADR-0077 §9) si personne ne la publie.
            ->withMin([
                'listings as left_purge_at' => fn ($q) => $q->where('stage', RadarListingStage::Consented->value)->whereNotNull('stage_reason'),
            ], 'purge_at')
            ->with([
                'claimer:id,first_name,last_name,username',
                // Le message ouvert : celui de la file « à relancer », jamais un second calcul de la définition.
                'outreaches' => fn ($q) => $followUps->constrainOpen($q),
            ])
            ->tap(fn (Builder $q) => $this->queueColumns($q, ParametreUnique::valeur($request->input('filter.queue')), $followUps, $queues))
            ->defaultSort('-updated_at')
            ->paginate()
            ->withQueryString();

        return $this->paginated($paginator, RadarAdvertiserResource::collection($paginator)->toArray($request));
    }

    /**
     * TCK-3060 — le compte de chaque file, dans l'ordre des onglets : chacun égal au `total` de `index` sous la même
     * `filter[queue]` (une seule définition, {@see RadarAdvertiserQueues::apply()}).
     */
    public function queueCounts(RadarAdvertiserQueues $queues): JsonResponse
    {
        return $this->json(['data' => $queues->counts()]);
    }

    /**
     * TCK-3060 (« la liste ne calcule pas ce qu'elle ne montre pas ») — la colonne propre à la file : la réponse à lire
     * (`replied`), la plus ancienne annonce relue (`to_contact`), l'accord et l'émission du lien (`consented`). Une requête
     * de plus au plus, quelle que soit la page.
     *
     * @param  Builder<RadarAdvertiser>  $query
     */
    private function queueColumns(Builder $query, ?string $queue, RadarFollowUps $followUps, RadarAdvertiserQueues $queues): void
    {
        match ($queue) {
            RadarAdvertiserQueues::REPLIED => $query->with([
                'consents' => fn ($q) => $q->whereIn('radar_consents.id', $followUps->pendingReplies()->select('radar_consents.id')),
                // TCK-3061 (clôture) — qui a déposé les captures, et l'annonce du message (« Duplex 4 chambres · Ouakam ») :
                // deux chargements groupés, quel que soit le nombre de lignes.
                'consents.depositor:id,first_name,last_name,username',
                'consents.outreach:id',
                'consents.outreach.listings:id,stage,extracted',
            ]),
            RadarAdvertiserQueues::TO_CONTACT => $query->withMin([
                'listings as oldest_reviewed_at' => fn ($q) => $q->where('stage', RadarListingStage::Reviewed->value),
            ], 'created_at'),
            RadarAdvertiserQueues::CONSENTED => $query
                ->addSelect(['claim_link_issued_at' => $queues->claimLinkIssuedAt(), 'consent_confirmed_at' => $queues->latestConfirmedAt()])
                // TCK-3063 — les relances de réclamation de l'accord dont le lien court (`claim_reminders` de la ressource).
                ->addSelect(RadarClaimReminders::listColumns())
                ->withCount([
                    'listings as consented_open_count' => fn ($q) => $q->where('stage', RadarListingStage::Consented->value)->whereNull('stage_reason'),
                ]),
            default => null,
        };
    }

    public function show(Request $request, RadarAdvertiser $advertiser): JsonResponse
    {
        $advertiser->load([
            'claimer:id,first_name,last_name,username',
            'listings',
            'outreaches.listings:id,radar_advertiser_id,stage',
            'outreaches.followUpOf:id,outcome',
            'outreaches.creator:id,first_name,last_name,username',
            'outreaches.consents.confirmer:id,first_name,last_name,username',
            'outreaches.consents.settler:id,first_name,last_name,username',
            'outreaches.consents.media',
        ]);

        return $this->json(['data' => (new RadarAdvertiserResource($advertiser))->asCard()->resolve($request)]);
    }

    public function claim(Request $request, RadarAdvertiser $advertiser, AdvertiserClaim $claim): JsonResponse
    {
        $held = $claim->claim($advertiser, $request->user());

        return $this->json(['data' => ['claim' => RadarAdvertiserResource::claimOf($held, $request->user()->id)]]);
    }

    public function release(Request $request, RadarAdvertiser $advertiser, AdvertiserClaim $claim): Response
    {
        $claim->release($advertiser, $request->user());

        return response()->noContent();
    }
}
