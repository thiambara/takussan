<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Base\Controller;
use App\Http\Resources\Messaging\MessagingContactResource;
use App\Models\Conversation;
use App\Models\Enums\ConversationType;
use App\Models\User;
use App\Services\Messaging\MessagingReach;
use App\Services\Messaging\MessagingRelation;
use App\Sorts\CollatedNameSort;
use App\Sorts\LastExchangeSort;
use App\Sorts\SearchRelevanceSort;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Spatie\QueryBuilder\AllowedFilter;
use Spatie\QueryBuilder\AllowedSort;
use Spatie\QueryBuilder\QueryBuilder;

/**
 * TCK-565 — `GET /api/conversations/contacts` : les personnes qu'un utilisateur peut inviter dans
 * une conversation de groupe, cherchées par leur NOM.
 *
 * Retour testeur du 2026-09-23 (M12) : « Où un utilisateur verrait-il son ID ? ». L'assistant
 * « Nouveau groupe » demandait un identifiant numérique que personne ne connaît. Cet endpoint sert
 * le sélecteur qui le remplace.
 *
 * Le périmètre est {@see MessagingReach}, c'est-à-dire EXACTEMENT celui que la création d'un groupe
 * et l'ajout d'un participant acceptent : le sélecteur ne propose personne que le serveur refuse.
 * Pas de capacité dédiée : créer un groupe n'est pas un privilège catalogué (aucune
 * `Capability` ne la garde), c'est le périmètre de relation et d'agence qui borne qui l'on joint.
 *
 * Deux portes, une règle :
 *
 *  - `GET /api/conversations/contacts` — pour un NOUVEAU groupe ;
 *  - `GET /api/conversations/{conversation}/contacts` — pour compléter un groupe EXISTANT. Réservée
 *    à ceux qui peuvent y ajouter quelqu'un (`ConversationPolicy::addParticipant`, 403 sinon), elle
 *    lit la règle AVEC la conversation, exactement comme `AddParticipantsRequest`, et ne propose
 *    pas les membres actuels. Sans elle, le sélecteur de la feuille d'infos lisait la règle d'un
 *    nouveau groupe et divergeait de ce que l'ajout accepte (relevé du vérificateur, 2026-09-23).
 *
 * **La recherche ne porte QUE sur le nom** (réparation 2, relevé du vérificateur, 2026-09-23).
 * La première version passait par `User::buildQuery()` : `filter[search]` y interroge
 * `$requestSearchFields` — e-mail, identifiant et téléphone compris — et `sort=email` y est permis.
 * La ressource n'en rendait rien, mais la LISTE répondait : chercher un fragment d'adresse
 * renvoyait « Awa Sarr », une recherche témoin rien. C'est un oracle — on vérifie les coordonnées
 * d'un contact sans les lire — et `MessagingContactResource` pose précisément que les coordonnées
 * ne sont pas une donnée de la messagerie. Même raisonnement pour `filter[status]`,
 * `filter[added_by_id]`, `filter[role]` et `include=` : des questions d'administration sur un
 * compte, pas sur un contact.
 *
 * Cet endpoint déclare donc SA propre liste blanche, étroite : quatre filtres (`search`, sur
 * `first_name` et `last_name` seulement — `attributesToSearchOn` de Meilisearch ; `exclude`,
 * des identifiants que le sélecteur a déjà choisis, TCK-973 ; `id`, une personne précise,
 * TCK-2589 ; et `relation`, une section de « Nouvelle conversation », TCK-2745 — `autre` pour la dernière,
 * TCK-2830), trois tris (le
 * nom, et le dernier échange avec l'appelant, {@see LastExchangeSort}), trois colonnes. Chaque
 * personne porte sa relation avec l'appelant et une ligne de détail ({@see MessagingRelation}) :
 * des données lues dans le périmètre, jamais une coordonnée. Tout autre paramètre rend 400 (`InvalidQuery` de spatie). La recherche
 * reste celle de Scout, tolérante aux fautes et aux accents, et son ordre de pertinence est
 * restitué ({@see SearchRelevanceSort}) ; sans recherche, tri alphabétique — une liste de personnes.
 */
class MessagingContactController extends Controller
{
    public function index(Request $request, MessagingReach $reach): JsonResponse
    {
        return $this->contacts($request, $reach->query($request->user()), $reach);
    }

    public function forConversation(Request $request, Conversation $conversation, MessagingReach $reach): JsonResponse
    {
        // TCK-2859 (ADR-0114 § 3) — sur un fil direct, l'ajout crée un groupe : le sélecteur s'ouvre
        // sous la même capacité que l'ajout, pour ne lister que ce qu'il accepte.
        if ($conversation->type === ConversationType::Direct) {
            abort_unless($request->user()->can('addToDirect', $conversation), 403);
        } else {
            abort_code_unless($request->user()->can('addParticipant', $conversation), 403, 'messaging.admin_only');
        }

        $base = $reach->query($request->user(), $conversation)
            ->whereDoesntHave('conversations', fn (Builder $c) => $c
                ->whereKey($conversation->getKey())
                ->whereNull('conversation_participants.left_at'));

        return $this->contacts($request, $base, $reach);
    }

    /** Les seuls attributs de l'index `users` qu'une recherche de contact interroge. */
    private const SEARCHABLE_NAME = ['first_name', 'last_name'];

    /** Même plafond que `HasQueryBuilder::SEARCH_ID_CAP`, pris DANS le périmètre (P51.04). */
    protected const SEARCH_ID_CAP = 5000;

    /** @param  Builder<User>  $base */
    private function contacts(Request $request, Builder $base, MessagingReach $reach): JsonResponse
    {
        $relevance = [];
        // TCK-2745 — la relation de chaque personne avec l'appelant, sa ligne de détail, la section
        // (`filter[relation]`) et l'ordre « récent » (`sort=-last_exchange_at`).
        $relation = new MessagingRelation($request->user(), $reach);

        // TCK-973 (P51.06) — la ressource ne lit que l'avatar : les autres collections du compte
        // (`documents`, `photos`…) ne se chargent pas.
        $base->with(['media' => fn ($media) => $media->where('collection_name', 'avatar')]);

        // P51.05 — les noms se trient en `COLLATE "und-x-icu"` (ADR-0025, amendement du
        // 2026-10-19), au défaut comme sur demande : sous `--locale=C`, l'ordre des octets
        // rejetait minuscules et initiales accentuées après « Z ».
        $prenom = AllowedSort::custom('first_name', new CollatedNameSort, 'users.first_name');
        $nom = AllowedSort::custom('last_name', new CollatedNameSort, 'users.last_name');

        $query = QueryBuilder::for($base, $request)
            ->allowedFields('id', 'first_name', 'last_name')
            ->allowedFilters(
                // TCK-973 (P51.06) — les personnes déjà choisies dans le sélecteur, retirées AVANT
                // la pagination : `meta.total` et la page ne comptent que les personnes proposables.
                // Un identifiant illisible n'exclut rien.
                AllowedFilter::callback('exclude', function (Builder $q, mixed $value) {
                    $ids = array_values(array_filter(
                        array_map('intval', is_array($value) ? $value : explode(',', (string) $value)),
                        fn (int $id) => $id > 0,
                    ));
                    if ($ids !== []) {
                        $q->whereNotIn('users.id', $ids);
                    }
                }),
                // TCK-2589 — « Écrire » de la fiche client : CETTE personne est-elle joignable ? Le geste
                // ne paraît que si la directe serait acceptée (`StoreConversationRequest` lit la même
                // règle). Aucun oracle de plus : la liste sans filtre énumère déjà tout le périmètre.
                // Un identifiant illisible, ou plusieurs, ne rendent personne (au contraire
                // d'`exclude`, qui n'exclut alors rien).
                AllowedFilter::callback('id', function (Builder $q, mixed $value) {
                    $brut = is_array($value) ? '' : trim((string) $value);
                    if (preg_match('/^[1-9]\d{0,17}$/', $brut) !== 1) {
                        $q->whereRaw('1 = 0');

                        return;
                    }
                    $q->where('users.id', (int) $brut);
                    // Contre-vérification de TCK-2589 — `nullable()` : vide ou fait d'espaces, la valeur
                    // arrive `null` (`TrimStrings`, `ConvertEmptyStringsToNull`), et spatie n'applique
                    // pas un filtre non `nullable` à `null` : la LISTE ENTIÈRE revenait, au lieu de
                    // personne comme le dit l'en-tête. Le filtre posé décide, quelle que soit sa valeur.
                })->nullable(),
                // TCK-2745 — une section de « Nouvelle conversation » : la relation EXACTE (après priorité).
                // Restreint le périmètre, ne l'élargit jamais ; un code inconnu, vide ou en tableau ne
                // rend personne (`nullable()`, la leçon de TCK-2589).
                AllowedFilter::callback('relation', fn (Builder $q, mixed $value) => $relation->filtre($q, $value))->nullable(),
                AllowedFilter::callback('search', function (Builder $q, mixed $value) use (&$relevance) {
                    $terms = trim(is_array($value) ? implode(' ', $value) : (string) $value);
                    if ($terms === '') {
                        return;
                    }
                    // TCK-3551 (P301.05) — hors UTF-8, personne n'est trouvé.
                    if (! mb_check_encoding($terms, 'UTF-8')) {
                        $q->whereRaw('1 = 0');

                        return;
                    }

                    // P51.04 — le périmètre d'abord, en SQL, puis passé à Meilisearch en filtre sur
                    // `id` (filtrable dans `config/scout.php`) : le plafond se prend sur les seules
                    // personnes joignables, et non sur tous les comptes de la plateforme, où un
                    // contact classé après N homonymes d'ailleurs disparaissait sans signal.
                    $perimetre = (clone $q)->reorder()->pluck('users.id')->map(fn ($id) => (int) $id)->all();
                    if ($perimetre === []) {
                        $q->whereRaw('1 = 0');

                        return;
                    }

                    $relevance = User::search($terms)
                        ->options(['attributesToSearchOn' => self::SEARCHABLE_NAME])
                        ->whereIn('id', $perimetre)
                        ->take(static::SEARCH_ID_CAP)
                        ->keys()
                        ->all();

                    $q->whereIn('users.id', $relevance);
                }),
            )
            ->allowedSorts($prenom, $nom, AllowedSort::custom('last_exchange_at', new LastExchangeSort($relation)))
            // Aucune relation : l'appel VIDE est ce qui fait refuser un `include=` (400), qu'on
            // ignorerait sinon en silence.
            ->allowedIncludes();

        // P51.03 — `fields[users]` restreint le SELECT aux colonnes demandées ; le repli du nom
        // (`User::nameWithoutContact()`) lit aussi `username`, qui ne sort jamais en tant que tel.
        if ($query->getQuery()->columns !== null) {
            $query->addSelect('users.username');
        }

        $defaults = [$prenom, $nom, 'id'];
        if (count($relevance) > 1 && SearchRelevanceSort::supports($relevance)) {
            array_unshift($defaults, AllowedSort::custom('search_relevance', new SearchRelevanceSort($relevance)));
        }
        $query->defaultSorts(...$defaults);

        $paginator = $query->paginate();

        $ids = $paginator->getCollection()->map(fn (User $u) => (int) $u->id)->all();
        $relations = $relation->relations($ids);
        $details = $relation->details($relations);

        return $this->paginated($paginator, $paginator->getCollection()
            ->map(fn (User $u) => (new MessagingContactResource($u))
                ->avecRelation($relations[(int) $u->id] ?? null, $details[(int) $u->id] ?? null)
                ->resolve($request))
            ->all());
    }
}
