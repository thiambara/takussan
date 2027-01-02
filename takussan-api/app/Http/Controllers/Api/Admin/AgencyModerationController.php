<?php

namespace App\Http\Controllers\Api\Admin;

use App\Domain\Notifications\NotificationCode;
use App\Http\Controllers\Base\Controller;
use App\Http\Filters\DateBoundaryFilter;
use App\Http\Requests\Admin\NameAgencyAdministratorRequest;
use App\Http\Requests\Admin\ReinstateAgencyRequest;
use App\Http\Requests\Admin\ReopenAgencyRequest;
use App\Http\Requests\Admin\SuspendAgencyRequest;
use App\Http\Resources\Api\Admin\AgencyResource;
use App\Jobs\Notifications\PrevenirLesTiersDeLaSuspension;
use App\Models\Address;
use App\Models\Agency;
use App\Models\Enums\AgencyStatus;
use App\Models\Enums\AgencySubscriptionStatus;
use App\Models\Enums\AgencyUpgradeRequestStatus;
use App\Models\Enums\KycDossierStatus;
use App\Models\Enums\PlatformAbility;
use App\Models\User;
use App\Services\Admin\NominationDAdministrateur;
use App\Services\Agency\AgencyAttention;
use App\Services\Agency\TempsDeSuspension;
use App\Services\Dashboard\AgencyRevenue;
use App\Services\Kyc\AgencyKycState;
use App\Services\Lead\ContactLeadService;
use App\Services\Model\NotificationService;
use App\Services\Payout\PayoutCalculator;
use App\Sorts\CollatedNameSort;
use App\Support\CaseInsensitive;
use App\Support\Http\ParametreUnique;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * TCK-144 — Agency moderation (super-admin only), mapped onto `AgencyStatus`.
 *
 *   suspend   → status=Suspended  (verification flag preserved)
 *   reinstate → status=Active     (TCK-600 : suspended seulement, vérification intacte)
 *   reopen    → status=Active     (TCK-3738 : inactive seulement, au dossier encore vérifié)
 *
 * TCK-3080 (audit 09, décision 1a) — `verify` et `unverify` sont RETIRÉS : la vérification d'une agence
 * n'a qu'une porte, la décision KYC (`KycWorkflowService::verify` pose `is_verified`), et l'échéance la
 * retire (`KycExpiryService`). Retirer la vérification hors échéance passe par `suspend`, avec motif.
 * Les activités passées `super_admin_agency_verified` / `…_unverified` restent lisibles au journal.
 *
 * TCK-600 (ADR-0048) — suspendre et lever exigent un MOTIF, journalisé et adressé aux admins
 * de l'agence. Les effets de la suspension ne sont pas ici : ils sont LUS en aval, par la
 * visibilité publique (`Property::scopePublic`), le verrou d'écriture (`EnsureAgencyWritable`),
 * le résolveur de capacités et l'index (`AgencyObserver`).
 *
 * Each transition writes a `super_admin_agency_*` activity log entry tied to
 * the actor and the target agency.
 */
class AgencyModerationController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        // TCK-3080 — ce que chaque niveau lit (ADR-0047 § 1) : le KYC complet au seul geste `platform.kyc.view`,
        // le passage en agence au seul `super_admin` (la page des passages lui est réservée).
        $user = $request->user();
        $litKyc = $user instanceof User && $user->hasPlatformAbility(PlatformAbility::KycView);
        $superAdmin = $user instanceof User && $user->agitEnConsole();

        // TCK-3080 — filtres neufs et tri lus en LISTE BLANCHE avant tout accès au modèle : une valeur hors liste,
        // ou réservée à un geste que l'appelant n'a pas, rend 422 (jamais un filtre ignoré qui révélerait l'état).
        $filtreKyc = $this->chaine($request, 'filter.kyc');
        $this->exigerParmi('filter.kyc', $filtreKyc, $litKyc ? ['to_review', 'expiring', 'missing'] : ['expiring']);
        $filtreUpgrade = $this->chaine($request, 'filter.upgrade');
        $this->exigerParmi('filter.upgrade', $filtreUpgrade, $superAdmin ? ['pending'] : []);
        $filtrePlan = $this->chaine($request, 'filter.plan');
        $filtreEssai = $this->chaine($request, 'filter.trial_ending');
        if ($filtreEssai !== '' && (! ctype_digit($filtreEssai) || (int) $filtreEssai < 1 || (int) $filtreEssai > 90)) {
            $this->refuser('filter.trial_ending');
        }

        $sort = $this->chaine($request, 'sort', 'attention');
        $direction = str_starts_with($sort, '-') ? 'desc' : 'asc';
        $field = ltrim($sort, '-');
        $sorts = [
            'created_at' => 'agencies.created_at',
            'name' => 'agencies.name',
            'members_count' => 'members_count',
            // Le nom PUBLIC du tri ne change pas — c'est un contrat d'API ; seule la
            // colonne visée est désormais désignée sans ambiguïté.
            'properties_count' => 'live_properties_count',
            // TCK-3080 — le revenu des 30 jours et la dernière activité.
            'revenue_30d' => 'revenue_30d',
            'last_activity_at' => 'last_activity_at',
        ];
        if ($field !== 'attention' && ! isset($sorts[$field])) {
            $this->refuser('sort');
        }

        $query = Agency::query()
            ->select('agencies.*')
            // ⚠ ALIAS EXPLICITE, et ce n'est pas de la cosmétique : `agencies` porte une
            // VRAIE colonne `properties_count`, dénormalisée et maintenue par
            // `PropertyObserver` (increment/decrement). Un `withCount('properties')` nu en
            // ajoutait une SECONDE du même nom, si bien que la requête rendait deux
            // colonnes homonymes — et que la valeur servie par l'API dépendait de quelle
            // colonne le moteur choisissait.
            //
            // PostgreSQL a refusé de choisir (« ORDER BY "properties_count" is ambiguous »),
            // ce qui a rendu le défaut visible ; MySQL et SQLite choisissaient en silence.
            // Le tri `sort=-properties_count` s'appliquait donc à une colonne que personne
            // n'avait décidée, et rien ne pouvait le signaler.
            //
            // On garde le compte VIVANT — c'est ce que le code demandait explicitement, et
            // lui seul exclut les biens supprimés en douceur (`deleted_at is null`), là où
            // le compteur dénormalisé dépend de la bonne tenue de l'observateur.
            ->withCount('properties as live_properties_count')
            ->selectSub($this->memberCountSubquery(), 'members_count')
            ->selectSub($this->lastActivitySubquery(), 'last_activity_at')
            // TCK-3080 — le revenu des 30 jours, par la fonction de la tuile de la fiche ({@see AgencyRevenue}),
            // et la ville de l'adresse principale (la première, comme la fiche).
            ->selectSub(AgencyRevenue::since(now()->subDays(30)), 'revenue_30d')
            ->selectSub(
                Address::query()
                    ->select('addresses.city')
                    ->where('addresses.addressable_type', (new Agency)->getMorphClass())
                    ->whereColumn('addresses.addressable_id', 'agencies.id')
                    ->orderBy('addresses.id')
                    ->limit(1),
                'city',
            );
        // TCK-3080 — le dossier KYC (un par agence, unique en base) par jointure : ni N+1 ni sous-requête par clé.
        $this->joindreLeKyc($query)
            ->addSelect([
                'kyc.id as kyc_dossier_id',
                'kyc.status as kyc_status',
                'kyc.submitted_at as kyc_submitted_at',
                'kyc.expires_at as kyc_expires_at',
            ]);

        if ($status = $this->chaine($request, 'filter.status')) {
            if ($enum = AgencyStatus::tryFrom($status)) {
                $query->where('agencies.status', $enum);
            }
        }

        $search = $this->chaine($request, 'filter.search');
        $this->chercher($query, $search);

        // TCK-390 — `is_verified` figure bien dans `Agency::$requestFilterable`, mais cette
        // liste n'ouvre un filtre que pour les contrôleurs qui empruntent `HasQueryBuilder`.
        // Celui-ci lit ses filtres À LA MAIN : le paramètre partait donc à la poubelle en
        // silence, et la tuile « Vérifiées » de l'accueil ne pouvait pas mener à une vue
        // filtrée — elle pointait sur le même href que « Agences (total) ».
        //
        // Une valeur non booléenne ne filtre PAS (même repli que `filter.status`, dont un
        // `AgencyStatus::tryFrom()` raté laisse la requête intacte) : filtrer sur du vide
        // rendrait une liste que rien dans l'écran n'expliquerait.
        $rawVerified = $this->chaine($request, 'filter.is_verified');
        if ($rawVerified !== '') {
            $isVerified = filter_var($rawVerified, FILTER_VALIDATE_BOOL, FILTER_NULL_ON_FAILURE);
            if ($isVerified !== null) {
                $query->where('agencies.is_verified', $isVerified);
            }
        }

        if ($createdFrom = $this->chaine($request, 'filter.created_from')) {
            DateBoundaryFilter::exiger($createdFrom, 'created_from');
            $query->whereDate('agencies.created_at', '>=', $createdFrom);
        }

        if ($createdTo = $this->chaine($request, 'filter.created_to')) {
            DateBoundaryFilter::exiger($createdTo, 'created_to');
            $query->whereDate('agencies.created_at', '<=', $createdTo);
        }

        // TCK-3080 — les filtres d'attention.
        match ($filtreKyc) {
            'to_review' => $query->where('kyc.status', KycDossierStatus::Submitted->value),
            'missing' => $query->where(fn (Builder $q) => $q->whereNull('kyc.id')->orWhere('kyc.status', KycDossierStatus::Pending->value)),
            'expiring' => $this->kycQuiExpire($query, $litKyc),
            default => null,
        };
        if ($filtreUpgrade === 'pending') {
            $query->whereExists($this->passageEnCours());
        }
        if ($filtrePlan !== '') {
            $query->whereExists($this->abonnementOuvert()
                ->join('plans', 'plans.id', '=', 'agency_subscriptions.plan_id')
                ->where('plans.code', $filtrePlan));
        }
        if ($filtreEssai !== '') {
            $query->whereExists($this->essaiQuiFinit((int) $filtreEssai));
        }

        // TCK-1138 (P87.05) — `name` en `COLLATE "und-x-icu"` (ADR-0025, amendement du 2026-10-19),
        // et `id` en départage de tout tri : deux agences de même nom ne changent plus de page.
        if ($field === 'attention') {
            $this->trierParAttention($query, $superAdmin, $litKyc);
        } elseif ($field === 'name') {
            (new CollatedNameSort)($query, $direction === 'desc', 'agencies.name');
        } else {
            $query->orderByRaw($sorts[$field].' '.$direction.' NULLS LAST');
        }
        $query->orderBy('agencies.id');

        $agencies = $query->paginate($this->tailleDePage($request, 15));

        return $this->paginated(
            $agencies,
            $this->lignes($agencies->getCollection(), $request, $litKyc, $superAdmin),
            ['counts' => $this->comptes($search, $litKyc, $superAdmin)],
        );
    }

    /**
     * TCK-3080 — chaque ligne : la ressource d'admin, plus `kyc` (complet ou réduit), `plan`, `revenue_30d` et sa `currency`, `city`,
     * et `pending_upgrade` au seul `super_admin` (clé ABSENTE sinon). Abonnements et passages chargés par lot.
     *
     * @param  Collection<int, Agency>  $agencies
     * @return list<array<string, mixed>>
     */
    private function lignes(Collection $agencies, Request $request, bool $litKyc, bool $superAdmin): array
    {
        $ids = $agencies->pluck('id')->all();
        $agencies->loadMissing('media');
        $abonnements = AgencyAttention::currentSubscriptions($ids);
        // P268.06 — le revenu des autres devises, en une requête pour la page.
        $autresDevises = AgencyRevenue::otherCurrencies($ids, now()->subDays(30), 'revenue_30d');
        $passages = $superAdmin ? AgencyAttention::pendingUpgrades($ids) : collect();

        return $agencies->map(function (Agency $agency) use ($request, $litKyc, $superAdmin, $abonnements, $passages, $autresDevises): array {
            $ligne = (new AgencyResource($agency))->resolve($request) + [
                'kyc' => $litKyc
                    ? AgencyKycState::full($agency->kyc_dossier_id, $agency->kyc_status, $agency->kyc_submitted_at, $agency->kyc_expires_at)
                    : AgencyKycState::reduced((bool) $agency->is_verified, $agency->kyc_expires_at),
                'plan' => AgencyAttention::plan($abonnements->get($agency->id)),
                'revenue_30d' => AgencyRevenue::decimal($agency->revenue_30d),
                // P328.01 — la devise de `revenue_30d` : sans elle, l'écran lit des francs et tait les autres devises.
                'currency' => PayoutCalculator::agencyCurrency($agency)->value,
                ...($autresDevises[$agency->id] ?? []),
                'city' => $agency->city,
            ];
            if ($superAdmin) {
                $passage = $passages->get($agency->id);
                $ligne['pending_upgrade'] = $passage ? [
                    'id' => (int) $passage->id,
                    'submitted_at' => $this->instant($passage->submitted_at),
                ] : null;
            }

            return $ligne;
        })->values()->all();
    }

    /**
     * TCK-3080 — `meta.counts` : chaque compte ignore les filtres d'attention et garde la recherche. `kyc_to_review`
     * est ABSENT sans `platform.kyc.view`, `upgrade_pending` hors `super_admin`.
     *
     * @return array<string, int>
     */
    private function comptes(string $search, bool $litKyc, bool $superAdmin): array
    {
        $base = Agency::query();
        $this->joindreLeKyc($base);
        $this->chercher($base, $search);

        $comptes = [];
        if ($litKyc) {
            $comptes['kyc_to_review'] = (clone $base)->where('kyc.status', KycDossierStatus::Submitted->value)->count();
        }
        $comptes['kyc_expiring'] = $this->kycQuiExpire(clone $base, $litKyc)->count();
        if ($superAdmin) {
            $comptes['upgrade_pending'] = (clone $base)->whereExists($this->passageEnCours())->count();
        }
        $comptes['suspended'] = (clone $base)->where('agencies.status', AgencyStatus::Suspended->value)->count();
        $comptes['trial_ending'] = (clone $base)->whereExists($this->essaiQuiFinit(AgencyAttention::TRIAL_ENDING_DAYS))->count();

        return $comptes;
    }

    private function joindreLeKyc(Builder $query): Builder
    {
        return $query->leftJoin('kyc_dossiers as kyc', function ($join): void {
            $join->on('kyc.subject_id', '=', 'agencies.id')
                ->where('kyc.subject_type', '=', (new Agency)->getMorphClass());
        });
    }

    /** La recherche : nom, slug, courriel, et (TCK-3080) NINEA et RCCM — insensible à la casse, motif échappé. */
    private function chercher(Builder $query, string $search): void
    {
        if ($search === '') {
            return;
        }
        $query->where(function ($q) use ($search): void {
            // TCK-600 — insensible à la casse ET aux majuscules accentuées : « keur » trouve
            // « Keur Immo », « café » trouve « CAFÉ IMMO » (`CaseInsensitive`, ADR-0025).
            $motif = '%'.addcslashes(CaseInsensitive::fold($search), '\\%_').'%';
            $q->whereRaw(CaseInsensitive::sql('agencies.name').' like ?', [$motif])
                ->orWhereRaw(CaseInsensitive::sql('agencies.slug').' like ?', [$motif])
                ->orWhereRaw(CaseInsensitive::sql('agencies.email').' like ?', [$motif])
                ->orWhereRaw(CaseInsensitive::sql('agencies.ninea').' like ?', [$motif])
                ->orWhereRaw(CaseInsensitive::sql('agencies.rccm').' like ?', [$motif]);
        });
    }

    /**
     * « Expire sous 30 j » : au niveau qui lit le KYC, un dossier vérifié à échéance proche ; en dessous, la forme
     * réduite ({@see AgencyKycState::reduced()}) — une agence vérifiée dont le dossier échoit bientôt.
     */
    private function kycQuiExpire(Builder $query, bool $litKyc): Builder
    {
        $litKyc
            ? $query->where('kyc.status', KycDossierStatus::Verified->value)
            : $query->where('agencies.is_verified', true);

        return $query->whereNotNull('kyc.expires_at')
            ->where('kyc.expires_at', '<=', now()->addDays(AgencyKycState::EXPIRING_DAYS));
    }

    private function passageEnCours(): QueryBuilder
    {
        return DB::table('agency_upgrade_requests')
            ->whereColumn('agency_upgrade_requests.agency_id', 'agencies.id')
            ->where('agency_upgrade_requests.status', AgencyUpgradeRequestStatus::Pending->value);
    }

    private function abonnementOuvert(): QueryBuilder
    {
        return DB::table('agency_subscriptions')
            ->whereColumn('agency_subscriptions.agency_id', 'agencies.id')
            ->whereNull('agency_subscriptions.ended_at');
    }

    private function essaiQuiFinit(int $jours): QueryBuilder
    {
        return $this->abonnementOuvert()
            ->where('agency_subscriptions.status', AgencySubscriptionStatus::Trialing->value)
            ->whereNotNull('agency_subscriptions.trial_ends_at')
            ->whereBetween('agency_subscriptions.trial_ends_at', [now(), now()->addDays($jours)]);
    }

    /**
     * TCK-3080 — le tri par défaut « attention » : KYC soumis, puis passage en cours, puis essai qui finit (7 j),
     * puis la dernière activité ; départagé par `id`. Ses deux premiers rangs ne valent qu'au niveau qui lit la donnée :
     * un ordre qui rangerait en tête les KYC soumis la révélerait à un `viewer` (ADR-0047 § 1).
     */
    private function trierParAttention(Builder $query, bool $superAdmin, bool $litKyc): void
    {
        $rangs = [];
        $liaisons = [];
        if ($litKyc) {
            $rangs[] = 'WHEN kyc.status = ? THEN 0';
            $liaisons[] = KycDossierStatus::Submitted->value;
        }
        if ($superAdmin) {
            $passage = $this->passageEnCours()->selectRaw('1');
            $rangs[] = "WHEN EXISTS ({$passage->toSql()}) THEN 1";
            $liaisons = [...$liaisons, ...$passage->getBindings()];
        }
        $essai = $this->essaiQuiFinit(AgencyAttention::TRIAL_ENDING_DAYS)->selectRaw('1');
        $rangs[] = "WHEN EXISTS ({$essai->toSql()}) THEN 2";
        $liaisons = [...$liaisons, ...$essai->getBindings()];

        $query->orderByRaw('CASE '.implode(' ', $rangs).' ELSE 3 END', $liaisons)
            ->orderByRaw('last_activity_at DESC NULLS LAST');
    }

    /** @param  list<string>  $permises */
    private function exigerParmi(string $cle, string $valeur, array $permises): void
    {
        if ($valeur !== '' && ! in_array($valeur, $permises, true)) {
            $this->refuser($cle);
        }
    }

    private function refuser(string $cle): never
    {
        throw ValidationException::withMessages([$cle => __('validation.in', ['attribute' => $cle])]);
    }

    /**
     * P328.05 (TCK-3800) — les personnes de {@see User::scopeMembreDe()}, celles que l'onglet Équipe montre : agent,
     * bailleur ou administrateur, sans regard au statut du profil, une fois chacune, compte supprimé exclu. Écrit par
     * `agency_id` et non par la portée : corrélée à chaque agence, elle relirait tous les comptes.
     * `AgencyModerationTest` compare les deux nombres.
     */
    private function memberCountSubquery(): string
    {
        return <<<'SQL'
            select count(*) from (
                select owner_profiles.user_id
                from owner_profiles
                where owner_profiles.agency_id = agencies.id
                    and owner_profiles.deleted_at is null
                union
                select agent_profiles.user_id
                from agent_profiles
                where agent_profiles.agency_id = agencies.id
                    and agent_profiles.deleted_at is null
                union
                select agency_admin_profiles.user_id
                from agency_admin_profiles
                where agency_admin_profiles.agency_id = agencies.id
                    and agency_admin_profiles.deleted_at is null
            ) as agency_member_users
            inner join users on users.id = agency_member_users.user_id
                and users.deleted_at is null
        SQL;
    }

    private function lastActivitySubquery(): string
    {
        return <<<'SQL'
            select max(last_at) from (
                select agencies.updated_at as last_at
                union all
                select max(properties.updated_at)
                from properties
                where properties.agency_id = agencies.id
                    and properties.deleted_at is null
                union all
                select max(owner_profiles.updated_at)
                from owner_profiles
                where owner_profiles.agency_id = agencies.id
                    and owner_profiles.deleted_at is null
                union all
                select max(agent_profiles.updated_at)
                from agent_profiles
                where agent_profiles.agency_id = agencies.id
                    and agent_profiles.deleted_at is null
            ) as agency_activity
        SQL;
    }

    public function suspend(SuspendAgencyRequest $request, Agency $agency): JsonResponse
    {
        $reason = (string) $request->validated('reason');
        $response = $this->transition($request, $agency, AgencyStatus::Suspended, 'super_admin_agency_suspended', [], $reason);
        app(TempsDeSuspension::class)->enCours($agency)?->update(['reason' => $reason]);
        $this->notifyAdmins($agency, NotificationCode::AgencySuspended, $reason);
        // TCK-3617 (P295.05) — et ses locataires et clients, en file, sans le motif.
        PrevenirLesTiersDeLaSuspension::dispatch((int) $agency->id);

        return $response;
    }

    /** TCK-600 (ADR-0048 §6) — la seule sortie de `suspended` qui ne touche pas à la vérification. */
    public function reinstate(ReinstateAgencyRequest $request, Agency $agency): JsonResponse
    {
        abort_code_unless($agency->status === AgencyStatus::Suspended, 422, 'agency.not_suspended');

        $reason = (string) $request->validated('reason');
        // P211.07 (TCK-2195) — la condition `status = suspended` se juge en base, dans la
        // transaction, sur la ligne verrouillée : deux réintégrations ensemble journalisaient et
        // prévenaient deux fois. L'écriture passe par le modèle : `AgencyObserver` réindexe les biens.
        $response = DB::transaction(function () use ($request, $agency, $reason): ?JsonResponse {
            $ligne = Agency::query()
                ->whereKey($agency->getKey())
                ->where('status', AgencyStatus::Suspended->value)
                ->lockForUpdate()
                ->first();

            return $ligne === null
                ? null
                : $this->transition($request, $ligne, AgencyStatus::Active, 'super_admin_agency_reinstated', [], $reason);
        });
        abort_code_if($response === null, 422, 'agency.not_suspended');
        $this->notifyAdmins($agency, NotificationCode::AgencyReinstated, $reason);

        return $response;
    }

    /**
     * TCK-3738 (P318.06 ; ADR-0048, amendement du 2026-12-25, point 6) — rouvrir une agence fermée, au dossier encore
     * vérifié : `inactive` n'était pas une sanction, personne d'autre n'en est donc avisé. La vérification ne change pas ;
     * un dossier qui ne l'est plus repasse par la décision KYC.
     */
    public function reopen(ReopenAgencyRequest $request, Agency $agency): JsonResponse
    {
        return DB::transaction(function () use ($request, $agency): JsonResponse {
            $ligne = Agency::query()->whereKey($agency->getKey())->lockForUpdate()->firstOrFail();
            abort_code_unless($ligne->status === AgencyStatus::Inactive, 422, 'agency.not_closed');

            $dossier = $ligne->kycDossier;
            abort_code_unless(
                $ligne->is_verified && $dossier?->status === KycDossierStatus::Verified && $dossier->expires_at?->isPast() !== true,
                422,
                'agency.reopen_kyc_not_verified',
            );

            return $this->transition($request, $ligne, AgencyStatus::Active, 'super_admin_agency_reopened', [], (string) $request->validated('reason'));
        });
    }

    /** TCK-3738 (P318.06) — donner un administrateur à l'agence qui n'en a plus. */
    public function administrator(NameAgencyAdministratorRequest $request, Agency $agency, NominationDAdministrateur $nomination): JsonResponse
    {
        $saisie = $request->validated();
        $membre = isset($saisie['user_id']) ? User::query()->findOrFail($saisie['user_id']) : null;

        $membre !== null
            ? $nomination->membre($agency, $membre, $request->user(), $saisie['reason'])
            : $nomination->dehors($agency, Arr::only($saisie, ['email', 'first_name', 'last_name']), $request->user(), $saisie['reason']);

        return $this->json(['data' => [
            'outcome' => $membre !== null ? NominationDAdministrateur::NOMME : NominationDAdministrateur::INVITE,
            'user_id' => $membre?->id,
        ]]);
    }

    private function transition(
        Request $request,
        Agency $agency,
        AgencyStatus $next,
        string $event,
        array $extra = [],
        ?string $reason = null,
    ): JsonResponse {
        $previous = $agency->status?->value;
        $agency->fill(['status' => $next] + $extra)->save();

        activity('Agency')
            ->performedOn($agency)
            ->causedBy($request->user())
            ->withProperties(array_filter(
                ['old_status' => $previous, 'new_status' => $next->value, 'reason' => $reason],
                fn ($value) => $value !== null,
            ))
            ->event($event)
            ->log("Agency {$event}");

        return $this->json([
            'data' => (new AgencyResource($agency->refresh()))->resolve($request),
        ]);
    }

    private function notifyAdmins(Agency $agency, NotificationCode $code, string $reason): void
    {
        foreach (app(ContactLeadService::class)->agencyAdmins($agency->id) as $admin) {
            app(NotificationService::class)->send($admin, $code, [
                'agency' => (string) $agency->name,
                'reason' => $reason,
            ]);
        }
    }

    /**
     * P216.01 (TCK-2120) — une valeur en liste est lue comme une valeur absente (TCK-1407,
     * TCK-1866), et non castée : `$request->string()` rendait 500 « Array to string conversion ».
     */
    private function chaine(Request $request, string $cle, string $defaut = ''): string
    {
        $valeur = $request->input($cle, $defaut);

        // ADR-0075 — une liste vaut le défaut ; une chaîne vide (devenue `null`) reste vide.
        return $valeur === null ? '' : trim(ParametreUnique::valeur($valeur) ?? $defaut);
    }
}
