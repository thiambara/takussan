<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\MessagesConversationRequest;
use App\Http\Requests\Api\SendMessageConversationRequest;
use App\Http\Requests\Api\StoreConversationRequest;
use App\Http\Requests\Api\ToggleMuteConversationRequest;
use App\Http\Requests\Api\UpdateConversationRequest;
use App\Http\Requests\Conversation\CreateGroupConversationRequest;
use App\Http\Requests\Conversation\ListConversationsRequest;
use App\Http\Requests\Conversation\MarkConversationReadRequest;
use App\Http\Resources\ConversationContextResource;
use App\Http\Resources\ConversationResource;
use App\Http\Resources\MessageResource;
use App\Jobs\NotifyNewMessageJob;
use App\Models\Conversation;
use App\Models\Enums\ConversationType;
use App\Models\Enums\MessageType;
use App\Models\Message;
use App\Models\User;
use App\Services\Media\AvatarReencode;
use App\Services\Messaging\ConversationAccess;
use App\Services\Messaging\ConversationThreadContext;
use App\Services\Messaging\ConversationWriter;
use App\Services\Messaging\Copilote\GardeDuCopilote;
use App\Services\Messaging\DirectConversationService;
use App\Services\Messaging\FaitsDesMessages;
use App\Services\Messaging\FileDuFil;
use App\Services\Messaging\GroupConversationService;
use App\Services\Messaging\LectureDuFil;
use App\Services\Messaging\NonLus;
use App\Services\Messaging\ObjetsDesMessages;
use App\Services\Property\EtatPublicDuBien;
use App\Support\CaseInsensitive;
use App\Support\Security\DroitsSousSuspension;
use App\Support\TempsReel\CodeDeSignal;
use App\Support\TempsReel\TempsReel;
use Closure;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Spatie\Image\Exceptions\CouldNotLoadImage;

class ConversationController extends Controller
{
    /** TCK-2630 — au-delà, la saisie est une phrase : on ne garde que les premiers mots. */
    private const SEARCH_TERMS = 6;

    public function index(ListConversationsRequest $request): JsonResponse
    {
        $user = $request->user();
        $includeArchived = (bool) $request->boolean('archived');

        // Reprise du 2026-09-24 — la liste ne rendait NI `participants` NI `unread_count`, que le
        // front lit tous deux (`useUnreadCount`, `ConversationList`) : la pastille des messages non
        // lus restait à 0, l'icône « sourdine » et le compte des membres d'un groupe n'apparaissaient
        // jamais. Est non lu, pour le lecteur, tout message d'un AUTRE postérieur à son
        // `last_read_at` — hors avis système (« X a rejoint le groupe ») : on ne les attend pas.
        // TCK-671 (P06.02) — `lastMessage` : le front dérive l'aperçu d'un avis système de son `metadata.event`.
        // TCK-861 (P38.07) — les membres ACTUELS seuls, comme `show()` : le nom et l'avatar d'un
        // ancien membre partaient dans la liste de chacun.
        // TCK-2959 (ADR-0128 § 5) — « quels messages comptent » est défini UNE fois, dans `NonLus`
        // (que `markAsUnread` appelle aussi) : un `event` ne compte que pour qui figure dans son
        // `action_for`. Le curseur de lecture, lui, reste ici.
        // TCK-2965 (ADR-0128 § 6) — une note d'équipe ne compte que pour qui la lit
        // (`ConversationAccess::messagesLisiblesPar`) : ni `unread_count`, ni `unread_total`, ni la puce.
        $nonLus = function ($q) use ($user) {
            app(ConversationAccess::class)->messagesLisiblesPar($user, $q);
            NonLus::comptentPour($q, $user)
                ->whereExists(fn ($p) => $p->selectRaw('1')
                    ->from('conversation_participants as lecteur')
                    ->whereColumn('lecteur.conversation_id', 'messages.conversation_id')
                    ->where('lecteur.user_id', $user->id)
                    ->where(fn ($l) => $l->whereNull('lecteur.last_read_at')
                        ->orWhereColumn('lecteur.last_read_at', '<', 'messages.created_at')));
        };

        // TCK-2630 — le cloisonnement est posé UNE fois, sur une base commune : la liste (archives
        // ou non) et les compteurs des puces (`meta.counts`, toujours hors archives) en dérivent.
        // Le rappeler pour chacune rejouerait `answeredPropertyIds()` (une requête par appel).
        $cloisonne = Conversation::query()
            // TCK-592 (verif-592, B2) — un fil d'intervention inaccessible n'apparaît pas.
            ->tap(fn ($q) => app(ConversationAccess::class)->constrainListing($q, $user));
        // `$archives` : `true` les seuls archivés, `false` les seuls actifs, `null` les deux.
        $ou = fn (?bool $archives) => (clone $cloisonne)
            ->whereHas('participants', function ($q) use ($user, $archives) {
                $q->where('user_id', $user->id);
                // TCK-085 — participants who left a group no longer see it.
                $q->whereNull('conversation_participants.left_at');
                if ($archives === true) {
                    $q->whereNotNull('conversation_participants.archived_at');
                } elseif ($archives === false) {
                    $q->whereNull('conversation_participants.archived_at');
                }
            });
        $liste = $ou($includeArchived);
        // TCK-2632 (décision b) — `filter[participant]` cherche LE fil qu'on a avec une personne
        // (« Nouvelle conversation ») : archivé ou non, il est rendu, pour être rouvert plutôt que
        // doublé. La page seule s'élargit ; `unread_total` et `meta.counts` gardent leur base.
        $page = $request->validated('filter.participant') !== null ? $ou(null) : $liste;

        // TCK-2967 (ADR-0128 § 7) — la file de chaque fil pour le lecteur, dérivée en SQL (`FileDuFil`) :
        // une jointure latérale partagée par la page, `filter[file]`, l'ordre et les comptes.
        $boite = new FileDuFil($user);

        $paginator = (clone $page)
            // TCK-2967 — la file, ses dates et ses attendus, sous des alias `boite_*`.
            ->tap(fn ($q) => $boite->selectionner($q))
            // TCK-2630 — les filtres ne portent que sur la page : ni `unread_total` ni `meta.counts`.
            ->tap(fn ($q) => $this->filtrerLaListe($q, $request, $user, $nonLus, $boite))
            ->with([
                'property.media',
                'participants' => fn ($q) => $q->wherePivotNull('left_at')->with('media'),
                'lastMessage',
                // TCK-2967 — `assigned_to` : `{id, name}`, sans contact.
                'assignedTo',
            ])
            ->withCount(['messages as unread_count' => $nonLus])
            // TCK-1389 (P135.06) — départage par `id` : deux fils de même horodatage changeaient de
            // page d'une requête à l'autre, ce que le défilement infini de la liste rend visible.
            // TCK-2960 — NULLS LAST : un fil sans message (une salle pas encore ouverte à l'échange) vient
            // après ceux qui ont parlé ; un ordre décroissant met les NULL en tête sous PostgreSQL.
            // TCK-2967 — un rappel échu compte comme un échange à son échéance : il revient en tête. Sous
            // `filter[file]=vous`, celui qui attend depuis le plus longtemps d'abord (`attend_depuis` croissant).
            ->tap(fn ($q) => $boite->ordonner($q, $request->validated('filter.file')))
            ->orderByDesc('conversations.id')
            ->paginate($this->tailleDePage($request, 20));

        // TCK-1387 (P135.02) — le total des non-lus de TOUTE la liste, et non de la page : la pastille
        // additionnait les `unread_count` des 30 premiers fils, et un non-lu plus ancien ne comptait
        // pas. Hors fils en sourdine, la règle que `useUnreadCount` appliquait à la page.
        $unreadTotal = Message::query()
            ->whereIn('messages.conversation_id', (clone $liste)
                ->whereHas('participants', fn ($q) => $q
                    ->where('conversation_participants.user_id', $user->id)
                    ->where('conversation_participants.is_muted', false))
                ->select('conversations.id'))
            ->tap($nonLus)
            ->count();

        // TCK-2630 — les compteurs des puces, sur tout le cloisonné hors archives et SANS les
        // filtres : `all` et `group` en une requête, `unread` par la définition même du compte de
        // la liste (`$nonLus`). `unread` compte des FILS, sourdine comprise — la puce « Non lus »
        // filtre par `filter[unread]`, qui ne regarde pas la sourdine ; `unread_total` compte des
        // MESSAGES hors sourdine (la pastille).
        $actifs = $ou(false);
        $parType = (clone $actifs)->toBase()
            ->selectRaw('count(*) as tous, count(*) filter (where conversations.type = ?) as groupes', [ConversationType::Group->value])
            // TCK-2967 — `vous`, `attente`, `rappel` et `gestes` dans la même requête, sur la même base.
            ->tap(fn ($q) => $boite->joindre($q))
            ->tap(fn ($q) => $boite->selectionnerLesComptes($q))
            ->first();
        $counts = [
            'all' => (int) $parType->tous,
            'unread' => (clone $actifs)->whereHas('messages', $nonLus)->count(),
            'group' => (int) $parType->groupes,
            // TCK-2967 (ADR-0128 § 7)
            'vous' => (int) $parType->vous,
            'attente' => (int) $parType->attente,
            'rappel' => (int) $parType->rappel,
            'retard' => (int) $parType->retard, // TCK-2971 (ADR-0130 § 5)
        ];

        // TCK-2974 (ADR-0131 § 3) — `copilote`, en lot pour la page : une capacité jugée une fois, une requête.
        $this->poserLeCopilote($user, $paginator->getCollection());
        // TCK-4064 (P364.02) — « Voir le bien » ne s'offre que si la page publique s'ouvre : une requête pour la page.
        app(EtatPublicDuBien::class)->marquer($paginator->getCollection()->pluck('property'));

        return $this->paginated(
            $paginator,
            ConversationResource::collection($paginator)->toArray($request),
            // TCK-2967 — `gestes` : la pastille, les fils `vous` hors sourdine et hors archives (décision 4a).
            // TCK-2971 — et les fils `retard` : chaque fil une fois. Sans les filtres de la requête.
            ['unread_total' => $unreadTotal, 'counts' => $counts, 'gestes' => (int) $parType->gestes],
        );
    }

    /**
     * TCK-2630 — `filter[search]`, `filter[unread]`, `filter[type]`, cumulables, typés par
     * {@see ListConversationsRequest}.
     *
     * La recherche : chaque mot (au plus {@see self::SEARCH_TERMS}) doit trouver le prénom ou le nom
     * d'un membre ACTUEL autre que l'appelant, le titre ou la référence du bien, ou le sujet du fil.
     * La casse se replie par `CaseInsensitive` (ADR-0025 : `lower()` nu ne replie que l'ASCII sous
     * `--locale=C`) ; les accents ne se replient pas (ADR-0020 §2, pas d'`unaccent` sans ticket) —
     * la règle de la recherche de biens de `ConversationContextController`. `%` et `_` sont pris au
     * pied de la lettre. Moins de 2 caractères : ignorée. Une condition de plus, jamais une requête
     * par fil.
     *
     * @param  Builder<Conversation>  $query
     */
    private function filtrerLaListe(Builder $query, ListConversationsRequest $request, User $user, Closure $nonLus, FileDuFil $boite): void
    {
        $filtres = $request->validated('filter') ?? [];

        // TCK-2967 (ADR-0128 § 7) — la file dérivée, jointe par `FileDuFil::selectionner()`.
        if (($filtres['file'] ?? null) !== null) {
            $boite->filtrer($query, $filtres['file']);
        }

        if (($filtres['type'] ?? null) !== null) {
            $query->where('conversations.type', $filtres['type']);
        }

        if (in_array($filtres['unread'] ?? null, ['1', 'true'], true)) {
            $query->whereHas('messages', $nonLus);
        }

        // TCK-2632 — les fils où cette personne est membre ACTUEL. Le filtre RESTREINT la liste
        // de l'appelant, déjà cloisonnée et limitée à ses propres fils : il n'ouvre jamais le fil
        // de deux tiers, quel que soit l'identifiant demandé.
        if (($filtres['participant'] ?? null) !== null) {
            $query->whereHas('participants', fn (Builder $m) => $m
                ->where('users.id', (int) $filtres['participant'])
                ->whereNull('conversation_participants.left_at'));
        }

        $saisie = trim((string) ($filtres['search'] ?? ''));
        if (mb_strlen($saisie) < 2) {
            return;
        }

        $mots = array_slice(preg_split('/\s+/u', $saisie, -1, PREG_SPLIT_NO_EMPTY) ?: [], 0, self::SEARCH_TERMS);
        foreach ($mots as $mot) {
            $motif = '%'.addcslashes(CaseInsensitive::fold($mot), '\\%_').'%';
            $query->where(fn (Builder $q) => $q
                ->whereRaw(CaseInsensitive::sql('conversations.subject').' LIKE ?', [$motif])
                ->orWhereHas('property', fn (Builder $p) => $p
                    ->whereRaw(CaseInsensitive::sql('properties.title').' LIKE ?', [$motif])
                    ->orWhereRaw(CaseInsensitive::sql('properties.reference_number').' LIKE ?', [$motif]))
                ->orWhereHas('participants', fn (Builder $m) => $m
                    ->whereNull('conversation_participants.left_at')
                    ->where('users.id', '!=', $user->id)
                    ->where(fn (Builder $n) => $n
                        ->whereRaw(CaseInsensitive::sql('users.first_name').' LIKE ?', [$motif])
                        ->orWhereRaw(CaseInsensitive::sql('users.last_name').' LIKE ?', [$motif]))));
        }
    }

    /**
     * TCK-2630 — `GET /api/conversations/{conversation}/context` : le bien, le bail, l'intervention
     * et, pour le personnel de l'agence du fil, la fiche CRM de l'autre participant d'une directe.
     *
     * La garde est celle de `show` (`ensureParticipant` → `ConversationAccess::allows`) : 403 pour
     * un non-participant, un ancien membre ou un fil d'intervention devenu inaccessible. Chaque
     * bloc se juge ensuite seul ({@see ConversationThreadContext}) et vaut `null` s'il est interdit.
     */
    public function context(Request $request, Conversation $conversation): JsonResponse
    {
        $this->ensureParticipant($request, $conversation);

        return $this->json([
            'data' => ConversationContextResource::make(ConversationThreadContext::for($request->user(), $conversation))->resolve($request),
        ]);
    }

    public function store(StoreConversationRequest $request, GroupConversationService $groups, DirectConversationService $directes, ConversationWriter $writer): JsonResponse
    {
        // TCK-085 — group requests get the dedicated FormRequest
        // (subject required, 3..20 total participants).
        $type = $request->input('type', ConversationType::Direct->value);
        if ($type === ConversationType::Group->value) {
            return $this->storeGroup($request, $groups, $writer);
        }

        $data = $request->validated();

        $user = $request->user();

        $participantIds = array_values(array_unique(array_filter(
            $data['participants'],
            fn ($id) => (int) $id !== (int) $user->id
        )));
        abort_code_if(count($participantIds) === 0, 422, 'conversation.participant_required');
        $data['participants'] = $participantIds;

        $creee = false;

        // Contre-vérification de TCK-2632 — une directe n'est PAS recréée : la directe existante
        // entre les deux mêmes personnes, dans le même contexte, est rendue (200), son message
        // initial y est posté. Une directe relie l'acteur et UNE autre personne
        // (`StoreConversationRequest`), jamais un bien (TCK-888). Le verrou de la paire ferme la course.
        //
        // TCK-2782 — le message initial passe par `ConversationWriter`, jugé comme un envoi
        // (`ConversationAccess::allowsWriting`) : une directe REPRISE où l'auteur lit sans écrire rend
        // 403, sans message ni notification ; une directe neuve refusée est annulée avec lui.
        $conversation = DB::transaction(function () use ($data, $user, $directes, $writer, &$creee) {
            [$conversation, $creee] = $directes->firstOrCreate(
                $user,
                (int) $data['participants'][0],
                isset($data['lease_id']) ? (int) $data['lease_id'] : null,
                $data['subject'] ?? null,
            );

            if (! empty($data['initial_message'])) {
                // TCK-805 (P38.03) — notifié comme tout message, après le COMMIT (`ConversationWriter`).
                $writer->post($user, $conversation, [
                    'content' => $data['initial_message'],
                    'type' => MessageType::Text->value,
                ]);
            }

            return $conversation;
        });

        $conversation->refresh()->loadMissing('property');

        return $this->json([
            'data' => ConversationResource::make($conversation)->resolve($request),
        ], $creee ? 201 : 200);
    }

    /**
     * TCK-085 — `POST /conversations` with `type = group`.
     *
     * The body is validated by `CreateGroupConversationRequest` (subject
     * required, 2..19 *other* participants → 3..20 total). The creator is
     * promoted to admin automatically by the service.
     */
    protected function storeGroup(Request $request, GroupConversationService $groups, ConversationWriter $writer): JsonResponse
    {
        // Re-validate via the dedicated FormRequest. We instantiate it
        // manually because we branched off `Request` after the route hit
        // — Laravel's container resolution already happened.
        $form = CreateGroupConversationRequest::createFrom($request);
        $form->setContainer(app())->setRedirector(app('redirect'));
        $form->validateResolved();
        $data = $form->validated();

        $user = $request->user();

        // TCK-2782 — le message initial s'écrit dans la transaction de création, AVANT les invitations,
        // par `ConversationWriter` (jugé comme un envoi) : un refus (403) ne laisse ni groupe vide ni
        // invitation. TCK-805 (P38.03) : notifié comme tout message, après le COMMIT.
        $initial = $data['initial_message'] ?? null;
        $conversation = $groups->create(
            $user,
            $data['subject'],
            array_map('intval', $data['participants']),
            $data['property_id'] ?? null,
            $data['lease_id'] ?? null,
            avantLesInvitations: empty($initial) ? null : function (Conversation $groupe) use ($writer, $user, $initial): void {
                $writer->post($user, $groupe, ['content' => $initial, 'type' => MessageType::Text->value]);
            },
        );

        $conversation->loadMissing('property');

        return $this->json([
            'data' => ConversationResource::make($conversation)->resolve($request),
        ], 201);
    }

    /**
     * TCK-085 — `PATCH /conversations/{conversation}` for admin-only
     * rename. Body: `{ subject }`. Per-participant mute is handled by
     * the dedicated `toggleMute` route.
     */
    public function update(UpdateConversationRequest $request, Conversation $conversation, GroupConversationService $groups): JsonResponse
    {

        $user = $request->user();

        $data = $request->validated();

        $groups->rename($conversation, $user, $data['subject']);

        $fresh = $conversation->fresh()?->loadForDetail();

        return $this->json([
            'data' => ConversationResource::make($fresh)->resolve($request),
        ]);
    }

    /**
     * TCK-085 — Toggle per-participant mute. Stored on
     * `ConversationParticipant.is_muted`. Notifications honour this
     * flag at fan-out time (see {@see NotifyNewMessageJob}).
     */
    public function toggleMute(ToggleMuteConversationRequest $request, Conversation $conversation, GroupConversationService $groups): JsonResponse
    {

        $data = $request->validated();

        $user = $request->user();
        $groups->setMute($conversation, $user, (bool) $data['is_muted']);

        return $this->json([
            'data' => [
                'conversation_id' => $conversation->id,
                'is_muted' => (bool) $data['is_muted'],
            ],
        ]);
    }

    public function show(Request $request, Conversation $conversation): JsonResponse
    {
        $this->ensureParticipant($request, $conversation);

        // TCK-576 (restes de TCK-565) — les membres ACTUELS : la feuille d'infos d'un groupe en
        // dérive la liste, le rôle de l'utilisateur, et donc l'invitation par nom.
        $conversation->loadForDetail();
        // TCK-2974 (ADR-0131 § 3) — `copilote`, par le même calcul en lot que la liste.
        $this->poserLeCopilote($request->user(), collect([$conversation]));

        return $this->json([
            'data' => [
                ...ConversationResource::make($conversation)->resolve($request),
                // P248.01 (TCK-2374) — le front cache la saisie quand l'API refuserait l'envoi : le
                // demandeur au bail fini lit le fil d'une intervention sans y écrire.
                'abilities' => [
                    'can_send_message' => app(DroitsSousSuspension::class)->rendu(
                        $conversation, app(ConversationAccess::class)->allowsWriting($request->user(), $conversation)),
                ],
                'agency_suspension' => app(DroitsSousSuspension::class)->avis($request->user(), $conversation),
            ],
        ]);
    }

    public function messages(MessagesConversationRequest $request, Conversation $conversation): JsonResponse
    {

        // TCK — cursor pagination. The history is paged via `before_id` (load
        // older messages on scroll-up); `after_id` is used by the live-polling
        // query to fetch only messages newer than the latest one already in
        // the client cache, so polling never re-downloads loaded history.
        $data = $request->validated();

        $perPage = (int) ($data['per_page'] ?? 30);
        $access = app(ConversationAccess::class);

        if (isset($data['after_id'])) {
            // TCK-2965 (ADR-0128 § 6) — les notes d'équipe, pour qui les lit seulement : dans la requête.
            $messages = $access->messagesLisiblesPar($request->user(), $conversation->messages(), $conversation)
                ->where('id', '>', (int) $data['after_id'])
                ->oldest()
                ->orderBy('id')
                // Safety cap if the client missed many ticks (e.g. tab hidden
                // for a long time). The client re-polls so anything beyond
                // this cap will be fetched on the next call.
                ->limit(200)
                // TCK-2013 (P175.04) — `MessageResource` rend l'auteur.
                ->with(['media', 'sender'])
                ->get();

            return $this->json([
                // TCK-2858 — la lecture et le rôle de l'auteur, calculés une fois pour la page ; rien à
                // calculer quand le relevé ne rapporte aucun message (le cas de presque chaque tic).
                // TCK-2958 — et les objets des cartes et événements, relus pour le lecteur en lot.
                'data' => $messages->isEmpty() ? [] : MessageResource::page($messages, FaitsDesMessages::pour($request->user(), $conversation), $request, ObjetsDesMessages::pour($request->user(), $messages, $request)),
                'meta' => ['has_more' => false],
            ]);
        }

        // Départage par `id` (reprise du 2026-09-24) : `latest()` seul trie sur `created_at`, et des
        // messages de la même seconde revenaient dans un ordre quelconque sous PostgreSQL — mesuré :
        // `ConversationMessagesPaginationTest::test_initial_load…` rouge, selon les classes jouées
        // avant lui. Le curseur (`before_id`, `after_id`) est un `id` : le départage suit le curseur.
        // TCK-2965 (ADR-0128 § 6) — le filtre est dans la requête : une note sautée chez un client ne fait
        // ni page courte ni `has_more` faux.
        $query = $access->messagesLisiblesPar($request->user(), $conversation->messages(), $conversation)->latest()->orderByDesc('id');
        if (isset($data['before_id'])) {
            $query->where('id', '<', (int) $data['before_id']);
        }

        // TCK-592 — `MessageResource` rend `attachments` : les médias chargés d'un coup ;
        // TCK-2013 (P175.04) — et `sender`, l'auteur.
        $messages = $query->limit($perPage)->with(['media', 'sender'])->get();

        return $this->json([
            // TCK-2858 — la lecture et le rôle de l'auteur, calculés une fois pour la page.
            // TCK-2958 (ADR-0128 § 3) — et les objets des cartes et événements, relus pour le lecteur :
            // une requête par type d'objet pour la page, jamais une par message.
            'data' => MessageResource::page($messages, FaitsDesMessages::pour($request->user(), $conversation), $request, ObjetsDesMessages::pour($request->user(), $messages, $request)),
            'meta' => ['has_more' => $messages->count() === $perPage],
        ]);
    }

    public function sendMessage(SendMessageConversationRequest $request, Conversation $conversation, ConversationWriter $writer): JsonResponse
    {
        $data = $request->validated();

        $sender = $request->user();

        // TCK-592 — ADR-0038 : une note vocale porte son fichier (collection privée `attachments`)
        // et sa durée déclarée ; son texte est un aperçu neutre pour la liste des conversations.
        $isAudio = ($data['type'] ?? null) === MessageType::Audio->value;
        $audio = $isAudio ? $request->file('audio') : null;
        // TCK-2631 (ADR-0038, amendement du 2026-11-10) — une photo ou un PDF, préparés AVANT la
        // transaction : une photo illisible est refusée sans message ni fichier.
        $piece = $this->pieceJointe($request);

        // TCK-2782 — LE point d'écriture (`ConversationWriter`) : message, pointeur du fil, lecture de
        // l'auteur et désarchivage en une transaction, puis `NotifyNewMessageJob` après le COMMIT. La
        // pièce est rangée dans la transaction, avant le pointeur ; `authorize()` a déjà jugé
        // `allowsWriting`, que le service rejoue (la même règle pour le message initial).
        $message = $writer->post($sender, $conversation, [
            // TCK-2631 — la légende d'une pièce est facultative ; `content` n'est pas nullable, et
            // une pièce sans légende porte une chaîne vide (son aperçu est `neutralPreview()`).
            'content' => $isAudio ? __('messaging.audio_preview') : ($data['content'] ?? ''),
            'type' => $data['type'] ?? MessageType::Text->value,
            'metadata' => $isAudio ? ['duration' => (int) $data['duration']] : null,
            // TCK-2965 (ADR-0128 § 6) — `team` : une note d'équipe, jugée par le service.
            'visibility' => $data['visibility'] ?? null,
            // TCK-2966 (ADR-0128 § 6) — les @mentions, rangées dans `metadata.mentions` par le service.
            'mentions' => $data['mentions'] ?? [],
            // P252.04 (TCK-3106) — répondre lit jusqu'au dernier message affiché, pas au-delà.
            'last_seen_message_id' => $data['last_seen_message_id'] ?? null,
        ], function (Message $message) use ($audio, $piece): void {
            if ($audio !== null) {
                $message->addMedia($audio)->toMediaCollection('attachments');
            }

            if ($piece !== null) {
                $message->addMedia($piece['path'])
                    ->usingName($piece['name'])
                    ->usingFileName($piece['file_name'])
                    ->toMediaCollection('attachments');
            }
        });

        return $this->json([
            // TCK-2858 — le message envoyé porte déjà sa coche (fausse) et le rôle de son auteur.
            'data' => MessageResource::make($message)->avecFaits(FaitsDesMessages::pour($sender, $conversation))->resolve($request),
        ], 201);
    }

    /**
     * TCK-2631 (ADR-0038, amendement du 2026-11-10) — la pièce jointe à ranger, ou `null`.
     *
     * Une photo est RÉENCODÉE (`AvatarReencode`, le même geste que l'avatar) : GD n'écrit aucune
     * métadonnée, la position GPS d'une photo prise chez le locataire ne survit pas, et l'orientation
     * EXIF est appliquée aux pixels avant de disparaître. Ses pixels sont déjà bornés par la requête
     * (`PixelsAuPlus`). Un en-tête lisible sur une image que GD ne décode pas rend 422
     * `media.file_rejected`. Un PDF n'est pas réécrit (ses métadonnées restent, comme dans un
     * courriel) ; aucun antivirus ne l'analyse (dette D-73).
     *
     * @return array{path: string|UploadedFile, name: string, file_name: string}|null
     */
    private function pieceJointe(SendMessageConversationRequest $request): ?array
    {
        $type = $request->validated('type');
        $file = $request->file('file');
        if (! $file instanceof UploadedFile || ! in_array($type, [MessageType::Image->value, MessageType::Document->value], true)) {
            return null;
        }

        $name = pathinfo($file->getClientOriginalName(), PATHINFO_FILENAME);
        if ($type === MessageType::Document->value) {
            return ['path' => $file, 'name' => $name, 'file_name' => $name.'.pdf'];
        }

        try {
            $path = AvatarReencode::sansMetadonnees($file);
        } catch (CouldNotLoadImage) {
            abort_code(422, 'media.file_rejected');
        }

        return ['path' => $path, 'name' => $name, 'file_name' => AvatarReencode::nomDeFichier($file)];
    }

    public function markAsRead(MarkConversationReadRequest $request, Conversation $conversation): JsonResponse
    {
        $user = $request->user();
        $dernierAffiche = $request->validated('last_seen_message_id');

        // P252.04 (TCK-3106) — la lecture va jusqu'au dernier message AFFICHÉ ; sans lui, jusqu'à maintenant.
        if ($dernierAffiche === null) {
            $conversation->participants()->updateExistingPivot($user->id, ['last_read_at' => now()]);
            $avance = true;
        } else {
            $avance = LectureDuFil::avancer($conversation, $user, (int) $dernierAffiche);
        }
        if ($avance) {
            $this->signalerLaLecture($conversation, $user);
        }

        $lecture = $conversation->participants()->where('users.id', $user->id)->first()?->pivot?->last_read_at;

        return $this->json([
            'data' => [
                'conversation_id' => $conversation->id,
                'last_read_at' => $this->instant($lecture !== null ? Carbon::parse($lecture) : null),
            ],
        ]);
    }

    /**
     * TCK-2859 (ADR-0114 § 1) — `PUT /conversations/{conversation}/unread` : le `last_read_at` du
     * lecteur passe une seconde avant le dernier message qui compte comme non lu — le prédicat de
     * `index()` ({@see NonLus}, TCK-2959) : d'un autre, hors avis système, non supprimé ; un `event`
     * seulement si le lecteur est dans son `action_for`. Idempotent (la valeur ne
     * dépend que de ce message) ; jamais AVANCÉ (un `last_read_at` nul ou plus ancien reste) ; sans
     * message d'un autre, rien ne change.
     */
    public function markAsUnread(Request $request, Conversation $conversation): JsonResponse
    {
        $this->ensureParticipant($request, $conversation);

        $user = $request->user();
        $dernier = Message::query()
            ->where('conversation_id', $conversation->id)
            // TCK-2959 — la définition de `index()`, et non plus sa copie.
            ->tap(fn ($q) => NonLus::comptentPour($q, $user))
            // TCK-2965 — le dernier message LISIBLE : une note ne recule pas la lecture d'un client.
            ->tap(fn ($q) => app(ConversationAccess::class)->messagesLisiblesPar($user, $q, $conversation))
            ->max('messages.created_at');

        $lecture = $conversation->participants()->where('users.id', $user->id)->first()?->pivot?->last_read_at;
        $lecture = $lecture !== null ? Carbon::parse($lecture) : null;

        if ($dernier !== null) {
            $avant = Carbon::parse($dernier)->subSecond();
            if ($lecture !== null && $lecture->greaterThan($avant)) {
                $conversation->participants()->updateExistingPivot($user->id, ['last_read_at' => $avant]);
                $lecture = $avant;
                $this->signalerLaLecture($conversation, $user);
            }
        }

        return $this->json([
            'data' => [
                'conversation_id' => $conversation->id,
                'last_read_at' => $this->instant($lecture),
            ],
        ]);
    }

    /**
     * TCK-2955 (ADR-0129 § 2) — une lecture (ou son retrait) change les accusés de lecture que voient les
     * autres (TCK-2858) : `conversation.read` sur le fil ; et la liste et le compteur du lecteur :
     * `boite.updated` à lui seul. Rien d'autre — `last_read_at` n'est pas la composition du fil, et le
     * pivot n'émet pas `participants.updated` pour lui (`ConversationParticipant::signauxTempsReel()`).
     */
    private function signalerLaLecture(Conversation $conversation, User $lecteur): void
    {
        TempsReel::signaler($conversation, CodeDeSignal::ConversationRead);
        TempsReel::signalerA($lecteur, CodeDeSignal::BoiteUpdated, $conversation);
    }

    public function archive(Request $request, Conversation $conversation): JsonResponse
    {
        $this->ensureParticipant($request, $conversation);

        $user = $request->user();
        $conversation->participants()->updateExistingPivot($user->id, [
            'archived_at' => now(),
        ]);

        return $this->json([
            'data' => [
                'conversation_id' => $conversation->id,
                'archived_at' => $this->instant(now()),
            ],
        ]);
    }

    public function unarchive(Request $request, Conversation $conversation): JsonResponse
    {
        $this->ensureParticipant($request, $conversation);

        $user = $request->user();
        $conversation->participants()->updateExistingPivot($user->id, [
            'archived_at' => null,
        ]);

        return $this->json([
            'data' => [
                'conversation_id' => $conversation->id,
                'archived_at' => null,
            ],
        ]);
    }

    protected function ensureParticipant(Request $request, Conversation $conversation): void
    {
        // TCK-085 (groupe quitté) et TCK-592 (fil d'intervention jugé par la demande) : une seule
        // garde, `ConversationAccess`.
        abort_unless(app(ConversationAccess::class)->allows($request->user(), $conversation), 403);
    }

    /**
     * TCK-2974 (ADR-0131 § 3) — pose `copilote` sur chaque fil ({@see GardeDuCopilote::disponiblesParmi()}) : le
     * front le lit avant toute requête au copilote ; la raison d'une indisponibilité n'est jamais rendue.
     *
     * @param  Collection<int, Conversation>  $fils
     */
    private function poserLeCopilote(User $user, Collection $fils): void
    {
        $dispos = app(GardeDuCopilote::class)->disponiblesParmi($user, $fils->map(fn (Conversation $c): int => (int) $c->id)->values()->all());
        $fils->each(fn (Conversation $c) => $c->setAttribute('copilote', $dispos[(int) $c->id] ?? false));
    }
}
