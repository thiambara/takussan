<?php

namespace App\Services\Owners;

use App\Http\Requests\Api\Owners\UpdateOwnerProfileRequest;
use App\Models\Address;
use App\Models\Agency;
use App\Models\Document;
use App\Models\Enums\Capability;
use App\Models\Enums\DocumentType;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\OwnerProfileStatus;
use App\Models\Enums\PayeeRole;
use App\Models\Enums\PayoutStatus;
use App\Models\Invitation;
use App\Models\Lease;
use App\Models\Payout;
use App\Models\Profiles\OwnerProfile;
use App\Models\User;
use App\Policies\OwnerStatementPolicy;
use App\Rules\PersonnelDeLAgence;
use App\Services\Invitation\InvitationService;
use App\Services\Payments\AmountsByCurrency;
use App\Services\Payout\OwnerStatementService;
use App\Services\Payout\OwnerStatementSnapshots;
use App\Services\Payout\PayoutCalculator;
use App\Services\Payout\PayoutDay;
use App\Services\Payout\PiecesGardees;
use App\Services\Property\Occupation;
use App\Services\Reporting\OverdueInstalment;
use App\Sorts\OwnerLastPayoutSort;
use App\Support\Masking;
use App\Support\Search\CleDeQuartier;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * TCK-2640 — le bailleur tel que l'agence le lit : sa fiche, et les chiffres de sa ligne dans le
 * carnet (`GET /api/owners`).
 *
 * **Les montants ne sont jamais recalculés ici** : ils viennent du relevé de gérance servi
 * ({@see OwnerStatementSnapshots::served()} pour la fiche, {@see OwnerStatementSnapshots::servedTotals()}
 * pour une page de la liste) — la fiche, la liste et `GET /api/owner-statements` rendent le même
 * chiffre pour la même période, instantané envoyé compris.
 *
 * TCK-2760 (ADR-0100, amendement du 2026-11-12) — le RESTE À VERSER du carnet (la ligne, son filtre,
 * son tri, la somme de tête) et le `balance` de la fiche sont le solde cumulé au jour
 * ({@see OwnerStatementService::balances()}), le même que celui du relevé : jamais le reste du mois.
 *
 * **Comptes** : un bien compte au bailleur quand il en est le titulaire (`properties.user_id`) dans
 * cette agence, ou quand il a été saisi pour son profil encore sans compte (`pending_owner_profile_id`,
 * TCK-2906 — la règle de `filter[owner_profile_id]`), non supprimé ni archivé ; « occupé » suit {@see Occupation}.
 */
final class OwnerDirectory
{
    /** TCK-2760 (suivi) — l'attribut de requête qui garde les soldes déjà calculés ({@see self::soldesDeLaRequete()}). */
    public const SOLDES_DE_LA_REQUETE = 'owners.soldes_au_jour';

    public function __construct(
        private readonly OwnerStatementSnapshots $statements,
        // TCK-2760 — le solde cumulé au jour.
        private readonly OwnerStatementService $balances,
    ) {}

    /**
     * Vérification adverse de TCK-2640 — les chiffres d'argent du carnet (reste à verser, dernier
     * versement, et leurs filtre et tri) suivent la règle du relevé ({@see OwnerStatementPolicy::view()}) :
     * le super-admin, ou le personnel de l'agence active qui tient `payouts.create`. Un agent qui
     * lit le carnet sans cette capacité — que le relevé refuse en 403 — ne les lit pas par la liste.
     */
    public static function readsMoney(?User $viewer): bool
    {
        if ($viewer === null) {
            return false;
        }
        if ($viewer->agitEnConsole()) {
            return true;
        }
        $agencyId = $viewer->staffAgencyId();

        return $agencyId !== null && $viewer->canActAt(Capability::PayoutsCreate, Agency::lue($agencyId));
    }

    /** Le mois des chiffres de la liste : le mois courant, à Dakar. */
    public static function currentPeriod(): string
    {
        return now(OverdueInstalment::TIMEZONE)->format('Y-m');
    }

    /**
     * Les colonnes calculées d'une ligne du carnet, en sous-requêtes : un nombre de requêtes qui ne
     * dépend pas de la taille de la page.
     *
     * - `properties_count`, `occupied_properties_count` ;
     * - `last_payout_at` : le dernier reversement AU BAILLEUR versé, dans l'agence du profil ;
     * - `contact_phone`, `contact_email` : ceux du compte, sinon ceux saisis à l'invitation
     *   (`metadata`) — le front ne lisait que `metadata.phone`, vide pour un compte déjà lié.
     *
     * @param  Builder<OwnerProfile>  $query
     */
    public function addListColumns(Builder $query): void
    {
        // TCK-2906 — les biens du profil au sens de `filter[owner_profile_id]` (TCK-2905) : ceux de son compte
        // dans son agence, OU ceux saisis pour lui avant qu'il n'ait de compte (`pending_owner_profile_id`).
        // Un bailleur invité comptait 0 bien quand la liste filtrée lui en rendait.
        $properties = fn (): QueryBuilder => DB::table('properties')
            ->selectRaw('COUNT(*)')
            ->where(fn (QueryBuilder $siens) => $siens
                ->whereColumn('properties.pending_owner_profile_id', 'owner_profiles.id')
                ->orWhere(fn (QueryBuilder $compte) => $compte
                    ->whereColumn('properties.user_id', 'owner_profiles.user_id')
                    ->whereColumn('properties.agency_id', 'owner_profiles.agency_id')
                    // TCK-3982 — un bien gardé par l'agence n'est à aucun bailleur.
                    ->where('properties.held_by_agency', false)))
            ->whereNull('properties.deleted_at')
            ->whereNull('properties.archived_at');

        $query->addSelect([
            'properties_count' => $properties(),
            'occupied_properties_count' => Occupation::whereOccupied($properties(), 'properties.id'),
            'last_payout_at' => self::lastPayoutAt(),
            'contact_phone' => DB::table('users')
                ->selectRaw("NULLIF(TRIM(users.phone), '')")
                ->whereColumn('users.id', 'owner_profiles.user_id'),
            'contact_email' => DB::table('users')
                ->selectRaw("NULLIF(TRIM(users.email), '')")
                ->whereColumn('users.id', 'owner_profiles.user_id'),
        ])->withCasts(['last_payout_at' => 'datetime', 'properties_count' => 'integer', 'occupied_properties_count' => 'integer']);
    }

    /**
     * TCK-2910 — le dernier reversement AU BAILLEUR versé, dans l'agence du profil : la colonne
     * `last_payout_at` de la ligne et le tri `sort=-last_payout_at` ({@see OwnerLastPayoutSort})
     * lisent la même sous-requête.
     */
    public static function lastPayoutAt(): QueryBuilder
    {
        // TCK-4104 — le plus récent d'abord, et l'on s'arrête au premier : `MAX()` jugeait les pièces de tous les versements du
        // bailleur. Le `OFFSET 0` retient le tri sous le jugement.
        $verses = DB::table('payouts')
            ->select(['payouts.id', 'payouts.landlord_id', 'payouts.agency_id', 'payouts.currency', 'payouts.processed_at'])
            ->whereColumn('payouts.landlord_id', 'owner_profiles.user_id')
            ->whereColumn('payouts.agency_id', 'owner_profiles.agency_id')
            ->where('payouts.payee_role', PayeeRole::Landlord->value)
            ->where('payouts.status', PayoutStatus::Completed->value)
            ->whereNotNull('payouts.processed_at')
            ->orderByDesc('payouts.processed_at')
            ->offset(0);

        return DB::query()->fromSub($verses, 'payouts')
            ->select('payouts.processed_at')
            ->limit(1)
            ->tap(fn (QueryBuilder $q) => PiecesGardees::horsReversementsGardes($q));
    }

    /**
     * Le repli des deux colonnes de contact sur ce que l'agence a saisi à l'invitation.
     *
     * @param  iterable<OwnerProfile>  $profiles
     */
    public function fillContactFallbacks(iterable $profiles): void
    {
        foreach ($profiles as $profile) {
            if (array_key_exists('contact_phone', $profile->getAttributes())) {
                $profile->setAttribute('contact_phone', $profile->getAttribute('contact_phone') ?? self::metadataString($profile, 'phone'));
                $profile->setAttribute('contact_email', $profile->getAttribute('contact_email') ?? self::metadataString($profile, 'email'));
            }
        }
    }

    /**
     * TCK-2760 — le reste à verser de chaque profil, ceux d'une page ou d'un périmètre entier : le
     * SOLDE CUMULÉ AU JOUR du bailleur dans l'agence du profil
     * ({@see OwnerStatementService::balances()}, une passe par agence), jamais le reste du mois. Il
     * est vivant : un relevé envoyé ne le fige pas. Négatif s'il a été trop versé. Un profil sans
     * compte (brouillon d'invitation) n'a pas de relevé : `null`.
     *
     * P268.01 — le solde est celui de la devise de l'agence ; les autres suivent dans `other_currencies`.
     *
     * @param  Collection<int, OwnerProfile>  $profiles  avec `id`, `user_id`, `agency_id`
     * @return array<int, array{remaining_to_pay: float, as_of: string, other_currencies?: list<array{currency: string, remaining_to_pay: float}>}|null> par id de profil
     */
    public function balances(Collection $profiles): array
    {
        return $this->byAgency($profiles, fn (Agency $agency, array $landlordIds): array => $this->soldesDeLaRequete($agency, $landlordIds));
    }

    /**
     * TCK-2760 (suivi) — un seul calcul des soldes par agence et par REQUÊTE HTTP : le tri, le filtre
     * `has_remaining`, la ligne et la somme de tête de `GET /api/owners` lisent les mêmes soldes, et chacun
     * repassait la fenêtre cumulée de l'agence (mesuré : 3 passes, 4 avec le filtre). Les soldes déjà
     * calculés se gardent dans les attributs de la requête courante, par agence et par bailleur ; seuls
     * les bailleurs absents se calculent, en une passe.
     *
     * Bornée à la requête HTTP : un attribut de requête meurt avec elle, et chaque appel d'un test en
     * est une neuve (épinglé : « la requête suivante recalcule »). Une instance `scoped` aurait vécu
     * d'une requête à l'autre d'un même test. Une requête qui ÉCRIRAIT un reversement puis relirait
     * le carnet lirait le solde d'avant : le carnet n'est servi que par des `GET`.
     *
     * ⚠ Hors HTTP, c'est l'inverse (réserve r2 de la vérification de 5f26092e4) : la requête factice
     * d'une commande ou d'un worker de file vit tout le processus, ses attributs avec elle — alors
     * que le worker oublie les instances `scoped` entre deux jobs (`QueueServiceProvider`,
     * `forgetScopedInstances()`). Un job ou une commande qui appellerait un jour `balances()`,
     * `balancesIn()` ou `monthFigures()` relirait les soldes du job précédent. Aujourd'hui,
     * seuls `OwnerProfileController` (`GET /api/owners`) et le filtre `has_remaining` du modèle
     * les appellent.
     *
     * @param  list<int>  $landlordIds
     * @return array<int, array{remaining_to_pay: float, as_of: string, other_currencies?: list<array{currency: string, remaining_to_pay: float}>}> par bailleur
     */
    private function soldesDeLaRequete(Agency $agency, array $landlordIds): array
    {
        $attributes = request()->attributes;
        /** @var array<int, array<int, array{remaining_to_pay: float, as_of: string}|null>> $memo */
        $memo = $attributes->get(self::SOLDES_DE_LA_REQUETE, []);
        $connus = $memo[(int) $agency->id] ?? [];

        $manquants = array_values(array_filter($landlordIds, fn (int $id): bool => ! array_key_exists($id, $connus)));
        if ($manquants !== []) {
            $calcules = $this->balances->balances($agency, $manquants);
            foreach ($manquants as $id) {
                $connus[$id] = $calcules[$id] ?? null;
            }
            $memo[(int) $agency->id] = $connus;
            $attributes->set(self::SOLDES_DE_LA_REQUETE, $memo);
        }

        return array_filter(
            array_intersect_key($connus, array_flip($landlordIds)),
            fn (?array $balance): bool => $balance !== null,
        );
    }

    /**
     * Une valeur par profil, calculée une fois par agence pour tous ses bailleurs : `$compute` reçoit
     * l'agence et les ids de ses bailleurs, et rend une valeur par bailleur. Un profil sans compte,
     * ou dont le bailleur n'a pas de valeur, reçoit `null`.
     *
     * @param  Collection<int, OwnerProfile>  $profiles
     * @param  callable(Agency, list<int>): array<int, mixed>  $compute
     * @return array<int, mixed> par id de profil
     */
    private function byAgency(Collection $profiles, callable $compute): array
    {
        $values = [];
        $agencies = Agency::query()->whereIn('id', $profiles->pluck('agency_id')->filter()->unique()->values())->get()->keyBy('id');

        foreach ($profiles->groupBy('agency_id') as $agencyId => $rows) {
            $agency = $agencies->get((int) $agencyId);
            $landlordIds = $rows->pluck('user_id')->filter()->map(fn ($id) => (int) $id)->unique()->values()->all();
            $byLandlord = $agency !== null && $landlordIds !== [] ? $compute($agency, $landlordIds) : [];
            foreach ($rows as $profile) {
                $values[(int) $profile->id] = $profile->user_id !== null ? ($byLandlord[(int) $profile->user_id] ?? null) : null;
            }
        }

        return $values;
    }

    /**
     * TCK-2641 — les deux chiffres d'une ligne du carnet :
     *
     * - `collected` : l'encaissé DU MOIS (`gross` du relevé servi de `$period`, le mois courant par
     *   défaut ; celui que la fiche rend en `figures.collected`) ;
     * - `remaining_to_pay` : TCK-2760 — le solde cumulé AU JOUR ({@see self::balances()}),
     *   que `$period` ne change pas ; plus le reste du mois.
     *
     * P268.01 — dans la devise de l'agence ; `other_currencies` porte ceux de chaque autre devise.
     *
     * Le relevé est celui de l'agence du profil : un loyer encaissé par une autre agence n'y entre
     * pas. Un profil sans compte (brouillon d'invitation) n'a pas de relevé : `null`.
     *
     * @param  Collection<int, OwnerProfile>  $profiles  avec `id`, `user_id`, `agency_id`
     * @return array<int, array{remaining_to_pay: float, collected: float, other_currencies?: list<array<string, string|float>>}|null> par id de profil
     */
    public function monthFigures(Collection $profiles, ?string $period = null): array
    {
        $period ??= self::currentPeriod();
        $collected = $this->byAgency($profiles, fn (Agency $agency, array $landlordIds): array => array_map(
            fn (array $totals): array => ['collected' => (float) ($totals['gross'] ?? 0)] + AmountsByCurrency::only($totals, ['gross' => 'collected_this_month']),
            $this->statements->servedTotals($agency, $landlordIds, $period),
        ));
        $remaining = $this->balances($profiles);

        $figures = [];
        foreach ($profiles as $profile) {
            $id = (int) $profile->id;
            $figures[$id] = $remaining[$id] === null || $collected[$id] === null ? null : [
                'remaining_to_pay' => (float) $remaining[$id]['remaining_to_pay'],
                'collected' => $collected[$id]['collected'],
                ...AmountsByCurrency::merge(['remaining_to_pay', 'collected_this_month'], $remaining[$id], $collected[$id]),
            ];
        }

        return $figures;
    }

    /**
     * Le même calcul — TCK-2760 : le solde cumulé au jour — pour tout un périmètre de requête (le tri
     * `remaining_to_pay`, le filtre `has_remaining`, la somme de tête : ils jugent tous les profils,
     * pas la page).
     *
     * @param  Builder<OwnerProfile>  $scope
     * @return array<int, array{remaining_to_pay: float, as_of: string, other_currencies?: list<array{currency: string, remaining_to_pay: float}>}|null>
     */
    public function balancesIn(Builder $scope): array
    {
        $ids = (clone $scope)->reorder()->select('owner_profiles.id');
        $profiles = OwnerProfile::query()->whereIn('id', $ids)->get(['id', 'user_id', 'agency_id']);

        return $this->balances($profiles);
    }

    /**
     * TCK-2641 (décision 4a) — le résumé du carnet (`meta.summary` de `GET /api/owners`), sur un
     * périmètre que ni la recherche, ni une vue, ni la page ne restreignent :
     *
     * - `owners` : les bailleurs (tout profil hors brouillon et hors départ — TCK-2753, ADR-0108 : un
     *   profil `inactive` a quitté l'agence), `invitations` : les brouillons ;
     * - `properties` : la somme des `properties_count` des lignes (biens ni archivés ni supprimés
     *   du bailleur, dans l'agence du profil) ;
     * - `remaining_to_pay` : la somme des restes à verser POSITIFS — TCK-2760 : les soldes cumulés au
     *   jour ({@see self::balances()}), plus les restes du mois — (un trop-versé ne diminue
     *   pas ce qui reste à verser aux autres), `with_remaining` : le nombre de bailleurs qui en ont
     *   un — la règle de `filter[has_remaining]=1`. Tous deux `null` pour qui ne lit pas le
     *   relevé ({@see self::readsMoney()}), comme les chiffres de la ligne. P268.01 — la somme est par
     *   devise (`other_currencies`), et un bailleur à qui il reste l'une d'elles compte une fois.
     *
     * @param  Builder<OwnerProfile>  $perimeter
     * @return array{owners: int, properties: int, remaining_to_pay: float|null, with_remaining: int|null, invitations: int, other_currencies?: list<array{currency: string, remaining_to_pay: float}>}
     */
    public function summary(Builder $perimeter, bool $readsMoney): array
    {
        $draft = OwnerProfileStatus::Draft->value;
        $counts = (clone $perimeter)->reorder()->toBase()
            ->selectRaw('COUNT(*) FILTER (WHERE owner_profiles.status NOT IN (?, ?)) AS owners', [$draft, OwnerProfileStatus::Inactive->value])
            ->selectRaw('COUNT(*) FILTER (WHERE owner_profiles.status = ?) AS invitations', [$draft])
            ->first();

        $holders = (clone $perimeter)->reorder()->toBase()
            ->select(['owner_profiles.user_id', 'owner_profiles.agency_id'])
            ->whereNotNull('owner_profiles.user_id');
        // TCK-2906 — et les biens saisis pour un profil encore sans compte, comme `properties_count` de la ligne.
        $profils = (clone $perimeter)->reorder()->toBase()->select('owner_profiles.id');
        $properties = DB::table('properties')
            ->whereNull('properties.deleted_at')
            ->whereNull('properties.archived_at')
            ->where(fn (QueryBuilder $siens) => $siens
                ->where(fn (QueryBuilder $comptes) => $comptes->where('properties.held_by_agency', false)
                    ->whereExists(fn (QueryBuilder $q) => $q->fromSub($holders, 'holders')
                        ->whereColumn('holders.user_id', 'properties.user_id')
                        ->whereColumn('holders.agency_id', 'properties.agency_id')))
                ->orWhereIn('properties.pending_owner_profile_id', $profils))
            ->count();

        $remaining = null;
        $withRemaining = null;
        $others = [];
        if ($readsMoney) {
            $due = array_filter($this->balancesIn($perimeter), OwnerStatementService::owes(...));
            $remaining = round(array_sum(array_map(fn (array $balance): float => max(0.0, $balance['remaining_to_pay']), $due)), 2);
            $withRemaining = count($due);
            foreach ($due as $balance) {
                foreach ($balance['other_currencies'] ?? [] as $other) {
                    $others[$other['currency']]['remaining_to_pay'] = ($others[$other['currency']]['remaining_to_pay'] ?? 0.0) + max(0.0, $other['remaining_to_pay']);
                }
            }
        }

        return [
            'owners' => (int) ($counts->owners ?? 0),
            'properties' => $properties,
            'remaining_to_pay' => $remaining,
            'with_remaining' => $withRemaining,
            'invitations' => (int) ($counts->invitations ?? 0),
            ...AmountsByCurrency::others($others, '', ['remaining_to_pay']),
        ];
    }

    /**
     * TCK-2641 (décision 5a) — la date du dernier ENVOI de l'invitation en cours d'un profil, en
     * sous-requête à côté de `pending_invitation_id` (même invitation, même contrainte d'agence).
     *
     * La table n'a pas de colonne d'envoi, et `updated_at` n'en est pas une : le rappel de J+2
     * (`invitations:remind`) réécrit la ligne (`last_reminded_at`). L'envoi et le renvoi posent tous
     * deux `expires_at = now() + DEFAULT_TTL_DAYS` : l'envoi se relit donc `expires_at − TTL`,
     * la lecture que le service fait déjà pour son rappel ({@see InvitationService::REMINDER_OFFSET_DAYS}).
     *
     * @return Builder<Invitation>
     */
    public static function pendingInvitationSentAt(): Builder
    {
        return Invitation::idEnvoyeePour(new OwnerProfile)
            ->whereColumn('invitations.agency_id', 'owner_profiles.agency_id')
            ->select(DB::raw('invitations.expires_at - make_interval(days => '.(int) InvitationService::DEFAULT_TTL_DAYS.')'));
    }

    /**
     * TCK-2640 (AC5) — la recherche du carnet : nom, téléphone, e-mail (du compte, sinon de
     * l'invitation), raison sociale et employeur, sans casse NI ACCENTS (« sene » trouve
     * « Mouhamed SÈNE »).
     *
     * ⚠ Le repli d'accents est calculé en PHP, sur le périmètre de la requête (le carnet d'UNE
     * agence) : la base n'a pas `unaccent`, et ADR-0020 §2 / ADR-0025 refusent de l'installer sans
     * un ticket qui le porte. `CaseInsensitive` — que cite l'AC — ne replie que la casse
     * (`lower('SÈNE' COLLATE "und-x-icu")` rend `sène`, qui ne contient pas `sene`). Même voie que
     * {@see CleDeQuartier} et `ProspectMatcher`. Le téléphone se compare sur ses
     * seuls chiffres (« 77 123 45 67 » trouve « +221771234567 »).
     *
     * @param  Builder<OwnerProfile>  $query
     */
    public function search(Builder $query, string $term): void
    {
        $needle = self::fold($term);
        $digits = preg_replace('/\D+/', '', $term) ?? '';
        if ($needle === '') {
            return;
        }

        $candidates = OwnerProfile::query()
            ->whereIn('id', (clone $query)->reorder()->select('owner_profiles.id'))
            ->with('user:id,first_name,last_name,email,phone,username')
            ->get(['id', 'user_id', 'metadata', 'employer']);

        $ids = $candidates->filter(function (OwnerProfile $profile) use ($needle, $digits): bool {
            $user = $profile->user;
            $texts = [
                $user?->first_name, $user?->last_name, $user?->email, $user?->username,
                trim(($user?->first_name ?? '').' '.($user?->last_name ?? '')),
                self::metadataString($profile, 'first_name'), self::metadataString($profile, 'last_name'),
                trim((self::metadataString($profile, 'first_name') ?? '').' '.(self::metadataString($profile, 'last_name') ?? '')),
                self::metadataString($profile, 'email'), self::metadataString($profile, 'company_name'),
                $profile->employer,
            ];
            foreach ($texts as $text) {
                if (is_string($text) && $text !== '' && str_contains(self::fold($text), $needle)) {
                    return true;
                }
            }
            if (strlen($digits) >= 4) {
                foreach ([$user?->phone, self::metadataString($profile, 'phone')] as $phone) {
                    if (is_string($phone) && str_contains(preg_replace('/\D+/', '', $phone) ?? '', $digits)) {
                        return true;
                    }
                }
            }

            return false;
        })->pluck('id')->all();

        $query->whereIn('owner_profiles.id', $ids);
    }

    /** Minuscules, sans accent, espaces ramenées à une : la forme sous laquelle on compare. */
    public static function fold(string $text): string
    {
        return trim((string) preg_replace('/\s+/', ' ', Str::ascii(mb_strtolower($text))));
    }

    /**
     * La fiche (`GET /api/owners/{id}`, et la réponse de son `PATCH`).
     *
     * Vérification adverse de TCK-2641 (d1) — les chiffres du mois, le dernier et le prochain
     * versement suivent la règle d'argent de la liste et du relevé ({@see self::readsMoney()}) : sans
     * elle (`$readsMoney` faux), ils sont `null` et ne sont pas calculés. L'admin d'agence à rôle
     * restreint, à qui le relevé répond 403, les lisait par la fiche.
     *
     * @return array<string, mixed>
     */
    public function detail(OwnerProfile $profile, string $period, bool $readsMoney): array
    {
        $profile->loadMissing('agency');
        $agency = $profile->agency;
        $landlord = $profile->user_id !== null ? User::withTrashed()->find($profile->user_id) : null;

        $statement = $readsMoney && $agency !== null && $landlord !== null ? $this->statements->served($agency, $landlord, $period) : null;
        $totals = $statement['totals'] ?? null;

        $counts = OwnerProfile::query()->whereKey($profile->id)->select('owner_profiles.id');
        $this->addListColumns($counts);
        $row = $counts->first();

        $lastPayout = ! $readsMoney || $landlord === null ? null : Payout::query()
            ->where('agency_id', $profile->agency_id)
            ->where('landlord_id', $landlord->id)
            ->where('payee_role', PayeeRole::Landlord->value)
            ->where('status', PayoutStatus::Completed->value)
            ->whereNotNull('processed_at')
            ->tap(fn (Builder $q) => PiecesGardees::horsReversementsGardes($q))
            ->orderByDesc('processed_at')
            ->orderByDesc('id')
            ->first(['id', 'processed_at', 'net_amount', 'currency', 'payment_method']);

        $agencyRate = $agency?->commission_rate !== null ? (float) $agency->commission_rate : null;
        $leaseRates = $landlord === null ? [] : Lease::query()
            ->where('agency_id', $profile->agency_id)
            ->where('landlord_id', $landlord->id)
            ->where('held_by_agency', false)
            ->whereIn('status', [LeaseStatus::Active->value, LeaseStatus::Terminating->value])
            ->whereNotNull('commission_rate')
            ->distinct()
            ->orderBy('commission_rate')
            ->pluck('commission_rate')
            ->map(fn ($rate) => (float) $rate)
            ->filter(fn (float $rate) => $rate !== $agencyRate)
            ->values()
            ->all();

        $firstName = $landlord?->first_name ?? self::metadataString($profile, 'first_name');
        $lastName = $landlord?->last_name ?? self::metadataString($profile, 'last_name');

        return [
            'id' => $profile->id,
            'user_id' => $profile->user_id,
            'agency_id' => $profile->agency_id,
            'status' => $profile->status?->value,
            'joined_at' => $profile->created_at,
            // TCK-2753 (ADR-0108 § 7) — la date du départ, `null` tant qu'il n'est pas parti.
            'departed_at' => OwnerDepartureService::departedAt($profile),
            'owner_type' => self::metadataString($profile, 'owner_type') ?? 'individual',
            'company_name' => $profile->companyName(),
            'contact' => [
                'first_name' => $firstName,
                'last_name' => $lastName,
                'full_name' => $profile->display_name !== '' ? $profile->display_name : null,
                'email' => (is_string($landlord?->email) && trim($landlord->email) !== '' ? $landlord->email : null) ?? self::metadataString($profile, 'email'),
                'phone' => (is_string($landlord?->phone) && trim($landlord->phone) !== '' ? $landlord->phone : null) ?? self::metadataString($profile, 'phone'),
                // TCK-2909 — l'adresse du compte (sa dernière adresse), `null` sans compte ni adresse.
                'address' => self::addressOf($landlord),
            ],
            'pending_invitation_id' => OwnerProfile::query()->whereKey($profile->id)
                ->select(['pending_invitation_id' => Invitation::idEnvoyeePour(new OwnerProfile)
                    ->whereColumn('invitations.agency_id', 'owner_profiles.agency_id')])
                ->value('pending_invitation_id'),
            'properties_count' => (int) ($row?->properties_count ?? 0),
            'occupied_properties_count' => (int) ($row?->occupied_properties_count ?? 0),
            'figures' => $totals === null ? null : [
                'period' => $period,
                'currency' => $statement['currency'] ?? null,
                'collected' => (float) ($totals['gross'] ?? 0),
                'commission' => (float) ($totals['commission'] ?? 0),
                'fees' => (float) ($totals['fees'] ?? 0),
                'net' => (float) ($totals['net'] ?? 0),
                'paid_out' => (float) ($totals['paid_out'] ?? 0),
                // TCK-2909 — les encaissements du mois : les lignes de loyer et d'acompte du MÊME relevé
                // que `collected` (les pénalités de retard, portées par une ligne de loyer, n'en sont pas).
                'collections_count' => count($statement['lines']['lease_payments'] ?? []) + count($statement['lines']['booking_payments'] ?? []),
                // L'écart DU MOIS (`net − paid_out` de la période) : le reste à verser est `balance`.
                'remaining_to_pay' => (float) ($totals['remaining_to_pay'] ?? 0),
                ...AmountsByCurrency::only($statement, ['gross' => 'collected', 'commission', 'fees', 'net', 'paid_out', 'remaining_to_pay']),
                'from_snapshot' => ($statement['snapshot'] ?? null) !== null,
            ],
            // TCK-2760 — le solde cumulé au jour, le même que le relevé et la ligne du carnet ;
            // `null` sans la règle d'argent, comme `figures`.
            'balance' => $statement['balance'] ?? null,
            'last_payout' => $lastPayout === null ? null : [
                'id' => $lastPayout->id,
                'processed_at' => $lastPayout->processed_at,
                'net_amount' => (float) $lastPayout->net_amount,
                'currency' => $lastPayout->currency?->value,
                'payment_method' => $lastPayout->payment_method?->value,
            ],
            'next_payout' => $statement['next_payout'] ?? null,
            // P328.07 — la devise de l'agence, celle du plafond ; `figures` peut manquer.
            'currency' => $agency === null ? null : PayoutCalculator::agencyCurrency($agency)->value,
            'works_approval_threshold' => $profile->works_approval_threshold !== null ? (float) $profile->works_approval_threshold : null,
            // TCK-2909 — les termes du mandat, et la pièce « mandat de gestion » déposée sur le profil.
            'mandate' => $this->mandateOf($profile),
            'mandate_document' => self::mandateDocumentOf($profile),
            'agency_commission_rate' => $agencyRate,
            // TCK-2641 — les identifiants sensibles, MASQUÉS seulement (ADR-0044 § 1), comme sur une
            // ligne du carnet ({@see OwnerProfileResource}) : la fiche porte « Afficher », qui passe par
            // `GET /api/owners/{id}/sensitive`, journalisé.
            'rib_masked' => self::masked($profile->rib, Masking::iban(...)),
            'tax_id_masked' => self::masked($profile->tax_id, Masking::tail(...)),
            'id_document_number_masked' => self::masked($profile->id_document_number, Masking::tail(...)),
            // Le taux d'un bail peut différer de celui de l'agence : les taux propres des baux en cours.
            'lease_commission_rates' => $leaseRates,
        ];
    }

    /**
     * TCK-2909 — les termes du mandat ({@see UpdateOwnerProfileRequest}) :
     * dates (jours calendaires), moyen et jour de versement, et le référent nommé ; `is_active` faux
     * quand il n'est plus personnel actif de l'agence (la valeur reste écrite, l'écran le signale).
     *
     * @return array<string, mixed>
     */
    private function mandateOf(OwnerProfile $profile): array
    {
        $referent = $profile->referent_agent_id !== null ? User::withTrashed()->find($profile->referent_agent_id) : null;

        return [
            'starts_on' => $profile->mandate_starts_on?->toDateString(),
            'ends_on' => $profile->mandate_ends_on?->toDateString(),
            'payout_method' => $profile->payout_method?->value,
            'payout_day' => $profile->payout_day,
            // TCK-3865 — le jour qui s'applique et d'où il vient, comme le bailleur le lit ; `payout_day` reste la
            // valeur propre au mandat, celle que l'édition relit.
            'payout_rule' => PayoutDay::ofProfile($profile),
            'referent' => $referent === null ? null : [
                'id' => $referent->id,
                'first_name' => $referent->first_name,
                'last_name' => $referent->last_name,
                'is_active' => PersonnelDeLAgence::estPersonnel($referent, $profile->agency_id),
            ],
        ];
    }

    /**
     * TCK-2909 — la dernière pièce `management_mandate` déposée sur le profil : nom, date, taille et
     * type du fichier qui fait foi, et le chemin de sa fiche (`GET /api/documents/{id}`, qui juge la
     * lecture). `null` sans pièce.
     *
     * @return array<string, mixed>|null
     */
    private static function mandateDocumentOf(OwnerProfile $profile): ?array
    {
        $document = Document::query()
            ->where('documentable_type', OwnerProfile::class)
            ->where('documentable_id', $profile->id)
            ->where('type', DocumentType::ManagementMandate->value)
            ->with('media')
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->first();
        if ($document === null) {
            return null;
        }
        $file = $document->currentFile();

        return [
            'id' => $document->id,
            'name' => $document->name,
            'created_at' => $document->created_at,
            'file_size' => $file?->size,
            'mime_type' => $file?->mime_type,
            'download_path' => route('documents.show', ['document' => $document->id], false),
        ];
    }

    /** TCK-2909 — l'adresse lisible de la dernière adresse du compte. */
    private static function addressOf(?User $landlord): ?string
    {
        if ($landlord === null) {
            return null;
        }

        return Address::query()
            ->where('addressable_type', $landlord->getMorphClass())
            ->where('addressable_id', $landlord->id)
            ->orderByDesc('id')
            ->first()?->full_address;
    }

    /** @param  callable(string): string  $mask */
    private static function masked(mixed $value, callable $mask): ?string
    {
        return is_string($value) && $value !== '' ? $mask($value) : null;
    }

    private static function metadataString(OwnerProfile $profile, string $key): ?string
    {
        $value = data_get($profile->metadata, $key);

        return is_string($value) && trim($value) !== '' ? trim($value) : null;
    }
}
