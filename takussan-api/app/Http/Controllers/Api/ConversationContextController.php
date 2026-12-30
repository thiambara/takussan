<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Conversation\ListGroupContextLeasesRequest;
use App\Http\Requests\Conversation\ListGroupContextPropertiesRequest;
use App\Http\Resources\Messaging\GroupContextLeaseResource;
use App\Http\Resources\Messaging\GroupContextPropertyResource;
use App\Models\Conversation;
use App\Models\Enums\PropertyStatus;
use App\Models\Lease;
use App\Models\Property;
use App\Models\User;
use App\Policies\LeasePolicy;
use App\Policies\PropertyPolicy;
use App\Services\Messaging\ConversationAccess;
use App\Services\Messaging\ConversationThreadContext;
use App\Services\Property\BailleurDuBien;
use App\Support\CaseInsensitive;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Spatie\QueryBuilder\AllowedFilter;
use Spatie\QueryBuilder\QueryBuilder;

/**
 * TCK-576 — le bien et le bail auxquels on rattache une conversation de groupe, cherchés par leur
 * NOM : `GET /api/conversations/context/properties` et `GET /api/conversations/context/leases`.
 *
 * **Pourquoi ces deux routes, et pas `/api/properties` et `/api/leases`.** TCK-565 alimentait les
 * deux listes de « Nouveau groupe » par ces endpoints, plafonnés à 100 lignes et sans recherche :
 * mesuré le 2026-09-24, 106 des 206 biens que voit un agent de démo ne pouvaient pas être choisis,
 * et 46 de ses 146 baux. Leur `filter[search]` ne suffit pas à lever le plafond, et c'est mesuré
 * aussi :
 *
 *  - sur les biens, il passe par Meilisearch (`HasQueryBuilder`, TCK-280), dont l'index ne porte
 *    QUE les biens publics et publiés (`Property::shouldBeSearchable()`). Un brouillon, un bien
 *    privé, un bien en attente de modération sont introuvables : « Espace de bureau à Mbour »
 *    (privé, loué) rendait huit biens publics et pas lui. Or ce sont précisément des biens dont
 *    une équipe parle entre elle ;
 *  - sur les baux, il n'existe pas (`Lease` ne déclare aucun champ de recherche).
 *
 * La recherche est donc SQL, sur le périmètre de l'acteur, repliée en casse des deux côtés
 * ({@see CaseInsensitive}, ADR-0025) : chaque mot saisi doit apparaître dans le titre ou la
 * référence (du bien, ou du bien du bail). Elle ne replie PAS les accents (ADR-0020 §2 refuse
 * `unaccent` sans ticket) : « amitie » ne trouve pas « Amitié », « amiti » si.
 * `scripts/check-filtering-single-mechanism.mjs` ne s'y oppose pas : il interdit un SCOPE
 * réutilisable, pas le filtrage propre à un contrôleur (même choix que `PublicAgentController`).
 *
 * **Le périmètre est celui que la création d'un groupe accepte**, écrit en requête :
 * `CreateGroupConversationRequest` refuse un bien ou un bail que l'acteur ne peut pas `view`
 * ({@see PropertyPolicy::view()}, {@see LeasePolicy::view()}). Les prédicats ci-dessous en sont la
 * traduction ligne à ligne, et `ConversationContextTest` vérifie que TOUT ce qui est listé passe la
 * policy — dans un monde où d'autres agences, d'autres propriétaires et d'autres locataires
 * existent. Un bien ARCHIVÉ n'est pas proposé (comme dans la liste des biens de la console), même
 * si la policy l'accepterait : la liste est incluse dans ce que le serveur accepte, jamais
 * l'inverse.
 *
 * **Une liste blanche propre**, comme `MessagingContactController` : trois colonnes, un tri, et
 * pour les baux le seul `include=property`. Tout autre paramètre rend 400.
 */
class ConversationContextController extends Controller
{
    /** Au-delà, la saisie est une phrase, pas une recherche : on ne garde que les premiers mots. */
    private const MAX_TERMS = 6;

    /**
     * TCK-3894 (P332.06) — `filter[conversation_id]`, demandé par la seule feuille « Proposer un créneau » :
     * les biens que l'agence DU FIL gère, et où l'acteur est personnel. Sans lui, la liste rend aussi les
     * biens dont l'acteur est le bailleur : une visite y naissait à son nom, sans la fiche du client.
     */
    public function properties(ListGroupContextPropertiesRequest $request): JsonResponse
    {
        $user = $request->user();

        $base = Property::query()->where('properties.status', '!=', PropertyStatus::Archived->value);
        $this->visiblePropertiesOnly($base, $user);
        // TCK-2753 (r1 de 8d4d0f5f9) — ni le bien d'une agence fermée au bailleur parti ou suspendu :
        // la règle que la création applique (`GuardsConversationScope::guardContext()`).
        app(ConversationAccess::class)->restreindreAuxContextesOuverts($base, $user);

        $paginator = QueryBuilder::for($base, $request)
            ->allowedFields('id', 'title', 'reference_number')
            ->allowedFilters(
                AllowedFilter::callback('conversation_id', fn (Builder $q, mixed $value) => $this->duFil($q, $user, (int) $value)),
                AllowedFilter::callback('search', function (Builder $q, mixed $value) {
                    $this->matchEveryTerm($q, $value, fn (Builder $inner, string $motif) => $inner
                        ->whereRaw(CaseInsensitive::sql('properties.title').' LIKE ?', [$motif])
                        ->orWhereRaw(CaseInsensitive::sql('properties.reference_number').' LIKE ?', [$motif]));
                }),
            )
            ->allowedSorts('title')
            ->allowedIncludes()
            ->defaultSort('title')
            // Ordre TOTAL : onze titres de la démo sont portés par plusieurs biens, et une page ne
            // doit jamais rendre deux fois le même.
            ->orderBy('properties.id')
            ->paginate();

        return $this->paginated($paginator, GroupContextPropertyResource::collection($paginator)->toArray($request));
    }

    /**
     * `filter[property_id]` est typé par {@see ListGroupContextLeasesRequest} (réparation 1 :
     * `abc` rendait 500, `SQLSTATE[22P02]`).
     */
    public function leases(ListGroupContextLeasesRequest $request): JsonResponse
    {
        $user = $request->user();

        $base = Lease::query();
        // {@see LeasePolicy::view()} : bailleur, personnel de l'agence, ou locataire.
        $base->where(function (Builder $q) use ($user) {
            // TCK-2240 (P232.04) — le bailleur au sens de la policy (`BailleurDuBien`), pas le seul
            // `landlord_id` : il désigne aussi l'agent qui a saisi le bail, que la policy juge
            // par la branche du personnel une fois suspendu ou retiré.
            $q->where(fn (Builder $b) => BailleurDuBien::restreindre($b, $user, 'leases.landlord_id', 'leases.agency_id'))
                ->orWhereHas('tenant', fn (Builder $t) => $t->where('user_id', $user->id));
            // TCK-587 — le personnel de l'agence, comme la policy (ADR-0031) : un bailleur de l'agence
            // se voyait proposer les baux des autres comme contexte de conversation.
            if (($staffAgencyId = $user->staffAgencyId()) !== null) {
                $q->orWhere('leases.agency_id', $staffAgencyId);
            }
        });

        // TCK-2753 (r1 de 8d4d0f5f9) — ni le bail d'une agence fermée au bailleur parti ou suspendu,
        // sauf celui dont il est le locataire : la règle que la création applique.
        app(ConversationAccess::class)->restreindreAuxContextesOuverts($base, $user);

        $paginator = QueryBuilder::for($base, $request)
            ->allowedFields(
                'id', 'reference_number', 'property_id',
                'properties.id', 'properties.title', 'properties.reference_number',
            )
            ->allowedFilters(
                AllowedFilter::exact('property_id'),
                AllowedFilter::callback('search', function (Builder $q, mixed $value) {
                    $this->matchEveryTerm($q, $value, fn (Builder $inner, string $motif) => $inner
                        ->whereRaw(CaseInsensitive::sql('leases.reference_number').' LIKE ?', [$motif])
                        ->orWhereHas('property', fn (Builder $p) => $p->where(fn (Builder $col) => $col
                            ->whereRaw(CaseInsensitive::sql('properties.title').' LIKE ?', [$motif])
                            ->orWhereRaw(CaseInsensitive::sql('properties.reference_number').' LIKE ?', [$motif]))));
                }),
            )
            ->allowedSorts('created_at', 'reference_number')
            ->allowedIncludes('property')
            ->defaultSort('-created_at')
            ->orderBy('leases.id', 'desc')
            ->paginate();

        return $this->paginated($paginator, GroupContextLeaseResource::collection($paginator)->toArray($request));
    }

    /**
     * {@see PropertyPolicy::view()} en requête : le bien dont l'acteur est le bailleur, ou un bien de l'agence dont il est personnel.
     *
     * @param  Builder<Property>  $base
     */
    private function visiblePropertiesOnly(Builder $base, User $user): void
    {
        $base->where(function (Builder $q) use ($user) {
            // TCK-2240 (P232.04) — le bailleur au sens de la policy (`BailleurDuBien`) : `user_id`
            // est aussi l'agent qui a saisi le bien. L'auteur encore personnel ACTIF de l'agence est
            // couvert par la branche du personnel ci-dessous.
            $q->where(fn (Builder $b) => BailleurDuBien::restreindre($b, $user, 'properties.user_id', 'properties.agency_id'));
            // TCK-587 — le personnel de l'agence, comme la policy (ADR-0031) : un bailleur de l'agence
            // se voyait proposer les biens des autres comme contexte de conversation.
            if (($staffAgencyId = $user->staffAgencyId()) !== null) {
                $q->orWhere('properties.agency_id', $staffAgencyId);
            }
        });
    }

    /**
     * Les biens de l'agence du fil ({@see ConversationThreadContext::agence()}). Rien pour un fil que l'acteur
     * ne lit pas, ni quand il n'est pas personnel de cette agence : la visite n'y serait pas la sienne à poser.
     *
     * @param  Builder<Property>  $q
     */
    private function duFil(Builder $q, User $user, int $conversationId): void
    {
        $fil = Conversation::query()->find($conversationId);
        $agence = $fil !== null && app(ConversationAccess::class)->allows($user, $fil)
            ? ConversationThreadContext::agence($user, $fil)
            : null;

        if ($agence === null || $agence !== $user->staffAgencyId()) {
            $q->whereRaw('1 = 0');

            return;
        }
        $q->where('properties.agency_id', $agence);
    }

    /**
     * Chaque mot saisi doit apparaître quelque part (ET entre les mots, OU entre les colonnes) :
     * « bureau mbour » trouve « Espace de bureau à Mbour ». Les jokers de `LIKE` saisis par
     * l'utilisateur sont échappés — `%` cherche un pourcentage, pas « tout ».
     *
     * @param  callable(Builder, string): mixed  $anyColumn
     */
    private function matchEveryTerm(Builder $q, mixed $value, callable $anyColumn): void
    {
        $saisie = is_array($value) ? implode(' ', array_filter($value, 'is_string')) : (string) $value;
        $mots = array_slice(preg_split('/\s+/u', trim($saisie), -1, PREG_SPLIT_NO_EMPTY) ?: [], 0, self::MAX_TERMS);

        foreach ($mots as $mot) {
            $motif = '%'.addcslashes(CaseInsensitive::fold($mot), '\\%_').'%';
            $q->where(fn (Builder $inner) => $anyColumn($inner, $motif));
        }
    }
}
