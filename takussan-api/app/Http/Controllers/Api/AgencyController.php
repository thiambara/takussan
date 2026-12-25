<?php

namespace App\Http\Controllers\Api;

use App\Domain\Settings\AgencySettings;
use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Agency\RetirerUnMembreRequest;
use App\Http\Requests\AgencyUpdateRequest;
use App\Http\Requests\Api\ConfirmPayoutThresholdRequest;
use App\Http\Resources\AgencyResource;
use App\Http\Resources\UserResource;
use App\Models\Agency;
use App\Models\Customer;
use App\Models\Enums\CollaborationStatus;
use App\Models\User;
use App\Services\Agency\AgencyMemberRemovalService;
use App\Services\Agency\TracesDuPartant;
use App\Services\Lecture\ClientsLisibles;
use App\Services\Payout\PayoutApprovalThreshold;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class AgencyController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        // TCK-281 — `defaultSortsWithRelevance()` doit être évalué APRÈS
        // `buildQuery()`, qui est ce qui interroge Meilisearch.
        $query = Agency::buildQuery($this->visibleAgencyQuery($request->user()), $request);

        $paginator = $query
            ->defaultSorts(...Agency::defaultSortsWithRelevance('-created_at'))
            ->paginate();

        return $this->paginated($paginator, AgencyResource::collection($paginator)->toArray($request));
    }

    public function show(Request $request, Agency $agency): JsonResponse
    {
        abort_unless($this->canViewAgency($request->user(), $agency), 404);

        return $this->json(['data' => AgencyResource::make($agency)->commeFiche()->resolve($request)]);
    }

    public function update(AgencyUpdateRequest $request, Agency $agency): JsonResponse
    {
        // TCK-290 — la règle vit désormais dans `AgencyPolicy::update`, une
        // seule fois, partagée avec `MediaController::authorizeAttach` (upload
        // du logo). Elle était écrite ici et dans `authorizeAdmin()`, et nulle
        // part où une policy pouvait la lire.
        //
        // `abort_unless(can(), 403)` plutôt que `Gate::authorize()` : ce
        // dernier remplacerait le corps `{"message":""}` par
        // `{"message":"This action is unauthorized."}` — une phrase ANGLAISE
        // que le front affiche telle quelle (`ApiError::displayMessage`) dans
        // une UI française. Dédupliquer ne doit rien changer d'observable.
        // TCK-2024 (P116.02) — modifier la fiche, c'est CONFIGURER l'agence : `agency.update` en plus.
        abort_unless($request->user()->can('configure', $agency), 403);

        $data = $request->validated();

        // P268.04 (TCK-3232, ADR-0039) — la devise ne se change plus ; la valeur courante renvoyée
        // passe. Jugé avant toute écriture, le seuil compris.
        abort_code_if(
            isset($data['currency']) && $data['currency'] !== $agency->currency->value,
            422,
            'agency.currency_locked',
        );

        // TCK-594 (ADR-0039 §4) — le seuil ne passe jamais par `fill()` : il a sa propre capacité,
        // sa règle des deux approbateurs et sa trace. Jugé AVANT l'écriture du reste : un 422 sur le
        // seuil n'enregistre rien.
        // VERIF-594 M-2 — un relâchement attend un second détenteur : 202, le reste enregistré.
        $thresholdOutcome = null;
        if (array_key_exists('payout_approval_threshold', $data)) {
            abort_unless($request->user()->can('updatePayoutThreshold', $agency), 403);
            $thresholdOutcome = app(PayoutApprovalThreshold::class)->change($agency, $request->user(), $data['payout_approval_threshold']);
            unset($data['payout_approval_threshold']);
        }

        // TCK-593 — `settings` se FUSIONNE avec l'existant : le tableau validé remplaçait la
        // colonne, et l'écran de configuration, qui n'en envoie que trois clés, effaçait toutes les
        // autres (un filigrane désactivé revenait à son défaut). Une clé envoyée à `null` est
        // retirée, donc rendue au défaut écrit dans le code. TCK-589 en dépend aussi : poser
        // `require_team_two_factor` seul n'efface pas les autres réglages.
        //
        // P245.04 (TCK-2362) — la fusion se fait sur la ligne RELUE sous verrou : faite sur l'agence
        // liée à la route, elle effaçait le réglage qu'un autre administrateur venait d'enregistrer.
        DB::transaction(function () use ($agency, $data): void {
            /** @var Agency $locked */
            $locked = Agency::query()->whereKey($agency->getKey())->lockForUpdate()->firstOrFail();

            if (array_key_exists('settings', $data)) {
                // Revue de TCK-2487 — une clé `bool` du catalogue s'écrit en vrai booléen JSON.
                $data['settings'] = array_filter(
                    array_replace($locked->settings ?? [], AgencySettings::normalize($data['settings'])),
                    fn ($value) => $value !== null,
                );
            }

            // TCK-1004 (P49.04) — le changement unique du slug se marque ; renvoyer le slug courant
            // (le formulaire le fait) ne le consomme pas.
            if (array_key_exists('slug', $data)) {
                if ($data['slug'] === $locked->slug) {
                    unset($data['slug']);
                } else {
                    $locked->metadata = array_replace($locked->metadata ?? [], [Agency::SLUG_CHANGED_AT => $this->instant(now())]);
                }
            }

            $locked->fill($data)->save();
        });

        return $this->json(
            ['data' => AgencyResource::make($agency->refresh())->commeFiche()->resolve($request)],
            $thresholdOutcome === PayoutApprovalThreshold::PENDING ? 202 : 200,
        );
    }

    /**
     * TCK-594 (ADR-0039 §4, VERIF-594 M-2) — un second détenteur de `payouts.approve` confirme le
     * relâchement du seuil qu'un autre a demandé.
     */
    public function confirmPayoutThreshold(ConfirmPayoutThresholdRequest $request, Agency $agency): JsonResponse
    {
        // VERIF-594 passe 2, N-5 — la valeur lue et confirmée (`ConfirmPayoutThresholdRequest`).
        app(PayoutApprovalThreshold::class)->confirm($agency, $request->user(), $request->validated('expected_threshold'));

        return $this->json(['data' => AgencyResource::make($agency->refresh())->commeFiche()->resolve($request)]);
    }

    /**
     * List members of an agency. Supports spatie/laravel-query-builder
     * filters (role, assignable, search) and sparse fieldsets.
     *
     * P88.03 (TCK-1096) — `filter[role]` is resolved on the polymorphic
     * profiles held IN this agency (`User::buildAgencyMembersQuery`), and
     * `filter[assignable]=1` keeps only reachable active staff, for the
     * target pickers.
     */
    public function listMembers(Request $request, Agency $agency): JsonResponse
    {
        if (! $request->user()->can('update', $agency)) {
            return $this->listAssignableStaff($request, $agency);
        }

        // TCK-142 — "members" of an agency are users with any agency-scoped
        // profile at that agency, replacing the old direct foreign-key filter
        // on the user. P120.02 (TCK-1244) — administrators included: a member
        // promoted to `agency_admin` keeps only that profile.
        $base = User::query()->membreDe((int) $agency->id);
        // P88.03 (TCK-1096) — `filter[role]` juge le profil DANS cette agence, et
        // `filter[assignable]=1` ne garde que le personnel joignable (`User::buildAgencyMembersQuery`).
        // Le filtre de rôle était résolu ici, après coup, par un `whereHas` sans agence : un
        // bailleur de l'agence, agent ailleurs, sortait comme agent.
        $query = User::buildAgencyMembersQuery($base, $request, (int) $agency->id);
        // TCK-281 — la recherche des membres bascule sur Meilisearch avec ce
        // ticket (le front lui envoie déjà `filter[search]`) : elle hérite
        // donc du classement par pertinence, comme la liste des agences.
        $query->defaultSorts(...User::defaultSortsWithRelevance('-created_at'));

        $paginator = $query->paginate($this->tailleDePage($request, 20));

        // TCK-653 (piste P02.01) — `UserResource` lit, pour chaque membre, les profils (`roles`,
        // `agency_id`), le bail en cours (`tenant`) et l'avatar. Sans ce préchargement, environ
        // 11 requêtes par ligne, sparse fieldset compris. Chargé APRÈS la pagination : seules les
        // lignes de la page, et rien qui interfère avec le chemin Scout de `filter[search]`.
        $paginator->getCollection()->load([
            'ownerProfiles',
            'agentProfiles',
            'agencyAdminProfiles',
            'serviceProviderProfile',
            'platformProfile',
            'tenantLeases' => fn ($q) => $q->whereIn('leases.status', User::ACTIVE_TENANT_LEASE_STATUSES),
            'media',
        ]);

        $lit = $this->lecteursDeLaFiche($request, $agency, $paginator->getCollection());

        return $this->json([
            // TCK-2004 (P176.04) — `roles` rapporté à l'agence de la route, pas à toutes celles du membre.
            'data' => $paginator->getCollection()
                ->map(fn (User $user): array => UserResource::dansLAgence($user, (int) $agency->id)->resolve($request) + $lit($user))
                ->all(),
            'meta' => $this->paginationMeta($paginator),
        ]);
    }

    /**
     * P120.05 (TCK-1530) — `/members` pour qui n'administre pas l'agence mais y détient
     * `crm.assign` (`AgencyPolicy::listAssignableStaff`) : les seules cibles qu'une attribution
     * accepte (`filter[assignable]=1`, la règle de `PersonnelDeLAgence`), nom seul. Le filtre, les
     * colonnes et l'absence d'`include` sont IMPOSÉS : la requête ne choisit que le tri et la page.
     */
    private function listAssignableStaff(Request $request, Agency $agency): JsonResponse
    {
        $this->authorize('listAssignableStaff', $agency);

        $request->query->set('filter', ['assignable' => '1']);
        $request->query->set('fields', ['users' => 'id,first_name,last_name']);
        $request->query->remove('include');

        $query = User::buildAgencyMembersQuery(User::query()->membreDe((int) $agency->id), $request, (int) $agency->id);
        // Le tri collationné (ADR-0025), pas `AllowedSort::field('first_name')`, que spatie tire d'une chaîne :
        // l'ordre des octets plaçait « awa » et « Élodie » après « Zeynab ».
        $query->defaultSorts(...User::nameSorts());

        $paginator = $query->paginate($this->tailleDePage($request, 20));

        $lit = $this->lecteursDeLaFiche($request, $agency, $paginator->getCollection());

        return $this->paginated($paginator, $paginator->getCollection()->map(fn (User $user): array => [
            'id' => $user->id,
            'first_name' => $user->first_name,
            'last_name' => $user->last_name,
        ] + $lit($user))->all());
    }

    /**
     * TCK-3701 (P309.05) — `reads_customer=<id>` : chaque membre dit s'il lit cette fiche, pour signaler la personne à qui
     * l'on confierait une tâche sans qu'elle l'ouvre. Fiche inconnue, d'une autre agence ou fermée à l'appelant : pas de clé.
     *
     * @param  iterable<User>  $membres
     * @return \Closure(User): array{reads_customer?: bool}
     */
    private function lecteursDeLaFiche(Request $request, Agency $agency, iterable $membres): \Closure
    {
        $id = filter_var($request->query('reads_customer'), FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
        $fiche = $id === false ? null : Customer::query()->where('agency_id', $agency->id)->find($id);
        if ($fiche === null || ! $request->user()->can('view', $fiche)) {
            return fn (User $user): array => [];
        }
        $lecteurs = ClientsLisibles::lecteursParmi($fiche, $membres);

        return fn (User $user): array => ['reads_customer' => $lecteurs[(int) $user->id] ?? false];
    }

    /**
     * TCK-591 §8 — le retrait passe par {@see AgencyMemberRemovalService}, seul chemin (gardes,
     * journal, portefeuille, flux) ; il s'autorise par `team.remove` dans l'agence de la route.
     * `leave_unassigned=true` assume de laisser un portefeuille sans repreneur.
     *
     * TCK-612 — le drapeau se lit dans le CORPS seul, comme le front l'envoie
     * (`lib/queries/agent-crm.ts`) : `boolean()` lisait aussi la query, et une URL réécrite
     * (`…?leave_unassigned=1`) faisait retirer un membre sans passation que personne n'avait choisi.
     */
    public function removeAgent(RetirerUnMembreRequest $request, Agency $agency, User $user, AgencyMemberRemovalService $removal, TracesDuPartant $traces): JsonResponse
    {
        $this->authorize('removeMember', $agency);

        [$removed, $bilan] = DB::transaction(fn () => [
            $removal->remove($agency, $user, $request->user(), (bool) $request->validated('leave_unassigned')),
            $traces->solder($agency, $user, $request->user(), $request->validated('open_invitations'), (bool) $request->validated('revoke_share_links')),
        ]);

        return $this->json(['data' => ['user_id' => $user->id, 'removed' => true, 'removed_profiles' => $removed, 'traces' => $bilan]]);
    }

    /**
     * TCK-290 — troisième copie de la même expression, supprimée. La règle
     * (dont la correspondance STRICTE du profil actif, qui empêche un
     * `agency_admin` de Y d'administrer X au motif qu'il y est membre) est
     * dans `AgencyPolicy::update`.
     */
    protected function authorizeAdmin(Request $request, Agency $agency): void
    {
        abort_unless($request->user()->can('update', $agency), 403);
    }

    private function visibleAgencyQuery(User $user): Builder
    {
        $ids = $this->visibleAgencyIds($user);

        return Agency::query()->whereIn('id', $ids);
    }

    private function canViewAgency(User $user, Agency $agency): bool
    {
        return in_array($agency->id, $this->visibleAgencyIds($user), true);
    }

    /**
     * Agency visibility is profile-driven after TCK-142. Primary-admin links
     * are kept for agencies created before/profile-less onboarding flows.
     *
     * @return list<int>
     */
    private function visibleAgencyIds(User $user): array
    {
        $ids = collect([$user->agency_id])
            ->merge(Agency::query()->where('primary_admin_id', $user->id)->pluck('id'))
            ->merge($user->agentProfiles()->pluck('agency_id'))
            ->merge($user->ownerProfiles()->pluck('agency_id'))
            // `agencyAdminProfiles` manquait, et c'est le profil qui donne le plus de droits.
            //
            // La liste couvrait agent, owner et service_provider — mais pas l'admin
            // d'agence. Tant que `user.agency_id` résolvait, l'agence entrait par la première
            // ligne ; pour un compte MULTI-AGENCES, `ResolveActiveProfile` refuse la bascule
            // automatique, `agency_id` vaut `null`, et l'agence dont l'utilisateur est
            // administrateur devenait invisible pour lui : `show()` rendait 404.
            //
            // *Une liste de profils qui omet le plus privilégié ne se voit pas tant que l'autre
            // chemin fonctionne.*
            //
            // ⚠ PAS de filtre sur `status`, et c'est une décision, pas un oubli. La VISIBILITÉ
            // reste une question d'appartenance : un membre suspendu voit l'agence. Ce qu'il y
            // perd, ce sont les DROITS — et ceux-là sont filtrés depuis TCK-587 (ADR-0031 §3) :
            // `HasProfiles::isAgencyAdminAt()`, le résolveur de capacités et le prédicat de
            // personnel ne comptent plus que les profils actifs. Ce commentaire renvoyait la
            // décision à TCK-278, clos sans l'avoir prise ; un administrateur suspendu agissait
            // donc sur l'agence. La paire est désormais cohérente : lire sans agir.
            ->merge($user->agencyAdminProfiles()->pluck('agency_id'))
            ->merge(DB::table('service_provider_profiles')
                ->join('service_provider_agency_collaborations', 'service_provider_agency_collaborations.service_provider_profile_id', '=', 'service_provider_profiles.id')
                ->where('service_provider_profiles.user_id', $user->id)
                ->whereNull('service_provider_profiles.deleted_at')
                ->whereNull('service_provider_agency_collaborations.deleted_at')
                // TCK-592 (B13) — une collaboration `paused` ou `ended` n'ouvre plus l'agence.
                ->where('service_provider_agency_collaborations.status', CollaborationStatus::Active->value)
                ->pluck('service_provider_agency_collaborations.agency_id'));

        return $ids
            ->filter()
            ->map(fn ($id) => (int) $id)
            ->unique()
            ->values()
            ->all();
    }
}
