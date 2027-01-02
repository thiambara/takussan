<?php

namespace App\Services\Lease;

use App\Events\Lease\LeaseRenewed;
use App\Exceptions\ApiError;
use App\Jobs\GenerateLeasePaymentSchedule;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\LeaseType;
use App\Models\Enums\OwnerProfileStatus;
use App\Models\Enums\PaymentStatus;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\Profiles\OwnerProfile;
use App\Models\Property;
use App\Models\User;
use App\Services\Admin\PlatformSettingService;
use App\Services\Messaging\FilDeLObjet;
use App\Services\Model\ReferenceNumberGenerator;
use App\Services\Payments\PaymentGatewayService;
use App\Support\ScopedSetting;
use Carbon\Carbon;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * TCK-089 — Renouvellement / avenant de bail.
 *
 * Crée un Lease enfant chaîné via `renewed_from_lease_id` (nom canonique
 * du spec models-spec §14 ; le ticket utilise l'alias `parent_lease_id`).
 * Cette implémentation conserve le nom du spec — les inclusions Spatie
 * sont également exposées sous `renewedFrom` / `renewals`.
 *
 * Les invariants stricts sont validés ici (et non dans le FormRequest)
 * parce qu'ils dépendent de l'état persistant de la chaîne (pas du seul
 * payload entrant) : profondeur de chaîne, status du parent, absence
 * d'enfant actif. Le FormRequest gère uniquement les bornes de payload
 * et l'immutabilité tenant/property.
 */
class LeaseRenewalService
{
    public const MAX_CHAIN_DEPTH = 10;

    /** VERIF-596 passe 5 (M-E) — les échéances ouvertes sans aucun règlement, annulables. */
    public const CANCELLABLE_DUE_STATUSES = [PaymentStatus::Pending, PaymentStatus::Late, PaymentStatus::Failed];

    /**
     * Statuts du parent autorisant un renouvellement.
     *
     * `EndingSoon` n'existe pas dans l'enum LeaseStatus actuel — on
     * s'aligne sur ce qui est implémenté côté domaine. Le ticket le
     * mentionne mais c'est une feature future ; quand l'enum sera étendu
     * il suffira d'ajouter le case ici.
     */
    public const RENEWABLE_PARENT_STATUSES = [
        LeaseStatus::Active,
        LeaseStatus::Expired,
    ];

    /**
     * @param  array<string,mixed>  $data
     */
    public function renew(Lease $parent, array $data, ?User $actor = null): Lease
    {
        // L'immutabilité tenant/property/landlord est purement payload :
        // pas besoin de la base, donc inutile d'attendre la transaction.
        $this->guardImmutableFields($data);

        return DB::transaction(function () use ($parent, $data, $actor) {
            // ADR-0148 (TCK-3479) — le bien avant le bail : un enfant qui naît `active` se juge sous son verrou.
            Property::query()->whereKey($parent->property_id)->lockForUpdate()->first();

            // Verrou ligne sur le parent pour serialiser les renew()
            // concurrents : sans ça, deux requêtes simultanées peuvent
            // toutes deux passer guardNoActiveChild() et créer deux
            // enfants. Le lock est levé automatiquement à la sortie
            // de la transaction.
            //
            // VERIF-596 passe 6 (m-j) — `FOR NO KEY UPDATE`, pas `FOR UPDATE` : il sérialise de même
            // les `renew` et les autres écritures du bail, mais ne bloque pas le `FOR KEY SHARE` du
            // contrôle de clé étrangère qu'un webhook pose en mettant à jour une échéance qu'il tient
            // déjà. Avec `FOR UPDATE`, les deux ordres (bail → échéances, échéance → bail) formaient un
            // cycle : 3 interblocages sur 8 en course réelle.
            $parent = Lease::query()->lock('for no key update')->findOrFail($parent->id);

            $this->guardParentStatus($parent);
            $this->guardParties($parent);
            $this->guardNoActiveChild($parent);
            $this->guardMaxChainDepth($parent);

            $parentEnd = $parent->end_date ? Carbon::parse($parent->end_date) : null;

            $startDate = isset($data['start_date'])
                ? Carbon::parse($data['start_date'])
                : ($parentEnd?->copy()->addDay() ?? Carbon::today());

            $endDate = isset($data['end_date']) ? Carbon::parse($data['end_date']) : null;

            // Invariant chronologie : si end_date est fourni, il doit être
            // strictement après start_date (qu'il soit explicite ou hérité
            // de parent.end_date+1). Le FormRequest ne couvre que le cas
            // où start_date est dans le payload.
            if ($endDate !== null && $endDate->lte($startDate)) {
                throw ValidationException::withMessages([
                    'end_date' => [__('messages.lease_renewal_end_after_start')],
                ])->status(422);
            }

            // TCK-4092 (P392.01) — une location saisonnière renouvelée garde un terme ; un loyer, un montant (la règle de la création).
            if (CoherenceDuContrat::saisonnierSansFin($parent->type, $endDate)) {
                throw ValidationException::withMessages(['end_date' => [__('errors.lease.seasonal_end_required')]]);
            }

            $child = new Lease([
                'property_id' => $parent->property_id,
                'landlord_id' => $parent->landlord_id,
                'held_by_agency' => $parent->held_by_agency,
                'tenant_id' => $parent->tenant_id,
                'agency_id' => $parent->agency_id,
                // TCK-595 (ADR-0049 §1) — le négociateur suit le bail. Aucune ligne de commission ne
                // naît d'un renouvellement, même signé plus tard (`CommissionLedgerService`).
                'agent_id' => $parent->agent_id,
                // P231.01 (TCK-2316) — le bail renouvelé naît sans garant : une caution signée pour
                // le bail précédent n'engage pas d'office le suivant (le cautionnement ne se présume
                // pas). Ni le pivot ni l'ancienne colonne ne passent ; la réponse dit combien de
                // garants restent au parent ({@see self::guarantorsNotCarriedOver()}), et les
                // rattacher ensuite défige le contrat (ADR-0042 §1).
                'guarantor_id' => null,
                'renewed_from_lease_id' => $parent->id,
                'reference_number' => ReferenceNumberGenerator::lease(),
                'type' => $parent->type,
                'start_date' => $startDate,
                'end_date' => $endDate,
                'monthly_rent' => $data['monthly_rent'] ?? $parent->monthly_rent,
                // TCK-2679 — les charges, terme imprimé : héritées du parent, renégociables (0 les retire,
                // comme `null` laisse hériter les autres termes).
                'monthly_charges' => $data['monthly_charges'] ?? $parent->monthly_charges,
                'sale_price' => $parent->sale_price,
                'currency' => $parent->currency,
                'deposit_amount' => $data['deposit_amount'] ?? $parent->deposit_amount,
                'commission_rate' => $data['commission_rate'] ?? $parent->commission_rate,
                'payment_frequency' => $parent->payment_frequency,
                'payment_day' => $parent->payment_day,
                // ADR-0176 § 4 — `entry_month_billing` reste nul : personne n'entre, et la règle d'avant complète exactement le
                // dernier mois du parent (dû si son jour de paiement tombe avant sa fin, sinon à l'enfant).
                'late_fee_percent' => $data['late_fee_percent'] ?? $parent->late_fee_percent,
                'late_fee_grace_days' => $data['late_fee_grace_days'] ?? $parent->late_fee_grace_days,
                // VERIF-596 passe 3 (N1', ADR-0042 §1) — les termes d'exécution figés avec le contrat
                // du parent passent à l'enfant comme les autres termes imprimés. Sans eux, un enfant
                // né `active` (sans signature) exécutait le réglage (de l'agence, sinon global) relu au jour J, à l'encontre
                // du contrat signé. Un parent antérieur (colonnes nulles) donne un enfant nul.
                'early_termination_penalty_months' => $data['early_termination_penalty_months'] ?? $parent->early_termination_penalty_months,
                'rent_review_max_pct' => $data['rent_review_max_pct'] ?? $parent->rent_review_max_pct,
                // TCK-2906 — le préavis saisi à la création passe à l'enfant comme les autres termes imprimés.
                'notice_period_days' => $parent->notice_period_days,
                'terms' => $data['terms'] ?? $parent->terms,
                'special_conditions' => $data['special_conditions'] ?? $parent->special_conditions,
            ]);

            // VERIF-596 passe 4 (m-d, ADR-0042 §1) — un renouvellement qui CHANGE un terme qu'un
            // contrat figé a fait signer est un avenant : il naît `pending_signature`, quel que soit
            // le réglage, et ne s'exécute qu'une fois signé (par code ou sur papier). Sans cela, un
            // renouvellement à J+1 portait le loyer à +50 % (ou l'indemnité à 12 mois) dès le
            // lendemain, sans le locataire. Sans changement de terme, ou sur un parent antérieur,
            // le réglage décide comme avant.
            $requireSignature = $this->requireSignatureFlag($parent->agency_id) // TCK-600 (verif-600 H1)
                || ($this->isFrozen($parent) && $this->changesSignedTerms($parent, $child));
            $childStatus = $requireSignature ? LeaseStatus::PendingSignature : LeaseStatus::Active;
            // VERIF-596 passe 5 (M-E) — une échéance du parent déjà réglée dans le chevauchement
            // refuse le renouvellement, avant toute écriture (rejoué à l'activation d'un enfant en
            // attente : un règlement a pu arriver entre-temps).
            $this->assertNoSettledOverlap($parent, $startDate);
            if ($childStatus === LeaseStatus::Active) {
                BauxEnCours::refuserUnSecond($child);
            }

            $child->forceFill([
                'status' => $childStatus,
                'signed_at' => $childStatus === LeaseStatus::Active ? now() : null,
            ])->save();

            // VERIF-596 passe 5 (M-E) — le parent ne cède sa place qu'à un enfant EN VIGUEUR. Un
            // enfant `pending_signature` laisse le parent `active`, avec sa fin et son échéancier :
            // un locataire qui ne signe pas garde son bail. La relève se fait à l'activation
            // ({@see self::completeHandOver()}).
            if ($childStatus === LeaseStatus::Active) {
                $this->handOver($parent, $child, $actor);
            }

            $changes = $this->diffChanges($parent, $child);

            activity('Lease')
                ->performedOn($parent)
                ->causedBy($actor)
                ->withProperties(['child_id' => $child->id, 'changes' => $changes])
                ->event('lease_renewed')
                ->log('lease_renewed');

            activity('Lease')
                ->performedOn($child)
                ->causedBy($actor)
                ->withProperties(['parent_lease_id' => $parent->id, 'renewed_from_lease_id' => $parent->id])
                ->event('lease_created')
                ->log('lease_created');

            LeaseRenewed::dispatch($parent->fresh(), $child->fresh(), $changes, $actor);

            // TCK-596 — un enfant qui naît `active` produit son échéancier, comme une activation,
            // après validation de la transaction : sans lui, ni relance ni pénalité tant que
            // personne ne cliquait « générer l'échéancier ». Un enfant `pending_signature` le reçoit
            // à son activation par signature. Pas de `LeaseActivated` ici (coordination TCK-595).
            if ($childStatus === LeaseStatus::Active) {
                GenerateLeasePaymentSchedule::dispatch($child->fresh())->afterCommit();
                // TCK-3606 — comme toute activation : les séjours confirmés sur les nouvelles dates se disent.
                DB::afterCommit(fn () => app(SejoursSousBail::class)->prevenir($child));
                // P140.01 (TCK-1788) — sans signature à recueillir, le contrat se fige ici, comme
                // la voie papier : en dernier, pour qu'aucune étape ne puisse encore refuser après
                // l'écriture du fichier (M-F). Seulement quand l'enfant a ses termes d'exécution
                // (hérités d'un parent figé, ou renégociés) : celui d'un parent antérieur reste nul
                // et suit le réglage (ADR-0042 §1), son contrat reste rendu à la volée.
                if ($child->early_termination_penalty_months !== null && $child->rent_review_max_pct !== null) {
                    app(LeaseSignatureService::class)->freezeRenewal($child);
                }
            }

            return $child->fresh();
        });
    }

    /**
     * P231.01 (TCK-2316) — les garants du bail précédent que le renouvellement ne reporte pas : ceux
     * du pivot, plus l'ancienne colonne quand elle en désigne un autre.
     */
    public function guarantorsNotCarriedOver(Lease $parent): int
    {
        return $parent->guarantors()->pluck('guarantors.id')
            ->push($parent->guarantor_id)
            ->filter()
            ->unique()
            ->count();
    }

    /**
     * VERIF-596 passe 5 (M-E) — le parent qu'un enfant né `pending_signature` relèvera à son activation,
     * jugé et verrouillé ; `null` s'il n'y a rien à relever. Un seul juge, lu avant le code de signature
     * comme à l'activation (`LeaseService::jugerLActivation()`, TCK-3636). À l'activation, l'appelant tient
     * le verrou de la ligne de l'enfant ; le parent est verrouillé ici (enfant puis parent : aucune voie ne prend l'ordre inverse, `renew` refusant
     * un second enfant ouvert).
     *
     * VERIF-596 passe 6 (M-F) — un parent qui n'est plus relevable (en préavis, résilié) REFUSE
     * l'activation : 409 `lease.renewal_parent_not_renewable`, la règle même de `renew`. L'activer
     * quand même faisait facturer chaque mois restant deux fois, par le parent et par l'enfant. Le
     * recours est de résilier ce renouvellement, puis d'en créer un autre si besoin ; le préavis et
     * la résiliation du parent restent ouverts (le locataire doit pouvoir partir). Seul un parent
     * déjà `renewed` passe sans relève : il l'a été par cet enfant lui-même, à sa création, avant
     * cette règle (`renew` refuse un second enfant ouvert).
     */
    public function parentARelever(Lease $child): ?Lease
    {
        if ($child->renewed_from_lease_id === null) {
            return null;
        }
        // TCK-3778 (P326.05) — un renouvellement de vente né avant la règle ne prend plus effet.
        abort_code_if($child->type === LeaseType::Sale, 409, 'lease.sale_not_renewable');

        // `FOR NO KEY UPDATE` : même raison que dans `renew` (m-j).
        $parent = Lease::query()->whereKey($child->renewed_from_lease_id)->lock('for no key update')->firstOrFail();
        if ($parent->status === LeaseStatus::Renewed) {
            return null;
        }
        abort_code_unless(
            in_array($parent->status, self::RENEWABLE_PARENT_STATUSES, true),
            409,
            'lease.renewal_parent_not_renewable',
        );
        $this->assertNoSettledOverlap($parent, Carbon::parse($child->start_date));

        return $parent;
    }

    /** La relève que `renew` a reportée, d'un parent que {@see self::parentARelever()} vient de juger. */
    public function completeHandOver(Lease $parent, Lease $child): void
    {
        $this->handOver($parent, $child, null);
    }

    /**
     * La relève du parent par un enfant en vigueur, sous le verrou du parent :
     * - continuité des dates (TCK-089) : un chevauchement ramène la fin du parent à la veille du
     *   début de l'enfant ; un parent sans date de fin reçoit la même (TCK-4072), sinon il compterait
     *   le bien occupé pour toujours ;
     * - VERIF-596 passe 5 (M-E) : les échéances de loyer du parent encore dues à partir du début
     *   de l'enfant passent `cancelled`, tracées ; l'échéancier de l'enfant les remplace. Avant,
     *   chaque mois du chevauchement était facturé deux fois, pénalités de retard comprises ;
     * - le parent passe `renewed`.
     */
    protected function handOver(Lease $parent, Lease $child, ?User $actor): void
    {
        $startDate = Carbon::parse($child->start_date);
        $parentStart = $parent->start_date ? Carbon::parse($parent->start_date) : null;
        $parentEnd = $parent->end_date ? Carbon::parse($parent->end_date) : null;

        $attributes = ['status' => LeaseStatus::Renewed];
        if ($parentEnd === null || $startDate->lt($parentEnd)) {
            $adjusted = $startDate->copy()->subDay();
            if ($parentStart !== null && $adjusted->lt($parentStart)) {
                $adjusted = $parentStart->copy();
            }
            $attributes['end_date'] = $adjusted;
        }

        $cancelled = [];
        foreach ($this->overlappingRentDues($parent, $startDate) as $due) {
            if (in_array($due->status, self::CANCELLABLE_DUE_STATUSES, true)) {
                $due->update(['status' => PaymentStatus::Cancelled]);
                $cancelled[] = $due;
            }
        }

        $parent->forceFill($attributes)->save();

        // TCK-2961 (ADR-0128 § 3) — le parent PASSE à `renewed` ici, et seulement ici : au renouvellement
        // d'un enfant né en vigueur comme à l'activation d'un enfant né `pending_signature`. `LeaseRenewed`
        // part aussi pour ce dernier, parent encore `active` : « renouvelé » y serait faux. Écrit dans la
        // salle du PARENT, après le COMMIT (une transaction annulée n'écrit rien) ; le nouveau bail a la
        // sienne (TCK-2960).
        // TCK-3743 (P321.02) — d'abord les échéances que le fil avait annoncées et que l'enfant reprend.
        app(FilDeLObjet::class)->clorePourLesEcheances($parent, $cancelled);
        app(FilDeLObjet::class)->parler($parent, 'lease.renewed', [
            'renewed_lease_id' => (int) $child->getKey(),
            'start_date' => $startDate->toDateString(),
        ]);

        if ($cancelled !== []) {
            activity('Lease')
                ->performedOn($parent)
                ->causedBy($actor)
                ->withProperties(['child_id' => $child->id, 'cancelled' => array_column($cancelled, 'reference_number')])
                ->event('lease_renewal_schedule_cancelled')
                ->log('lease_renewal_schedule_cancelled');
        }
    }

    /**
     * VERIF-596 passe 5 (M-E) — une échéance du chevauchement déjà engagée ne s'annule pas en
     * silence : réglée, en partie réglée, pénalité payée, ou paiement en ligne en cours. 409, avec
     * les échéances en cause ; le remboursement reste un geste humain.
     */
    protected function assertNoSettledOverlap(Lease $parent, CarbonInterface $startDate): void
    {
        $engaged = $this->overlappingRentDues($parent, $startDate)
            ->filter(fn (LeasePayment $due) => $this->isEngaged($due))
            ->map(fn (LeasePayment $due) => [
                'id' => $due->id,
                'reference_number' => $due->reference_number,
                'due_date' => $due->due_date?->toDateString(),
                'status' => $due->status instanceof PaymentStatus ? $due->status->value : $due->status,
            ])
            ->values()
            ->all();

        if ($engaged !== []) {
            throw (new ApiError(409, 'lease.renewal_overlaps_paid_schedule'))->with(['payments' => $engaged]);
        }
    }

    /**
     * Les échéances de loyer du parent dues à partir du début de l'enfant : celles que l'échéancier
     * de l'enfant (premier terme ≥ son début) facture à nouveau. Vaut pour un parent sans fin.
     * TCK-2679 — et ses échéances de charges, que l'échéancier de l'enfant appelle aussi : jugées sur
     * leur PÉRIODE (qui commence au début de l'enfant ou après), jamais sur leur date d'échéance —
     * une régularisation saisie à la main pour une période passée, mais échue plus tard, reste due
     * au parent (vérification adverse de TCK-2679). Sans période, une ligne de charges ne bouge pas.
     *
     * @return Collection<int, LeasePayment>
     */
    protected function overlappingRentDues(Lease $parent, CarbonInterface $startDate): Collection
    {
        $start = $startDate->toDateString();

        return LeasePayment::query()
            ->where('lease_id', $parent->id)
            ->where(fn (Builder $q) => $q
                ->where(fn (Builder $rent) => $rent
                    ->where('payment_type', LeasePaymentType::Rent->value)
                    ->whereDate('due_date', '>=', $start))
                ->orWhere(fn (Builder $charges) => $charges
                    ->where('payment_type', LeasePaymentType::Charges->value)
                    ->whereNotNull('period_start')
                    ->whereDate('period_start', '>=', $start)))
            ->orderBy('due_date')
            ->lockForUpdate()
            ->get();
    }

    /**
     * Réglée, en partie réglée, pénalité payée, ou paiement en ligne ouvert. Public pour la sortie
     * du locataire (TCK-1151), qui refuse comme la relève.
     */
    public function isEngaged(LeasePayment $due): bool
    {
        if (in_array($due->status, [PaymentStatus::Paid, PaymentStatus::PartiallyPaid], true)
            || (float) $due->paid_amount > 0
            || $due->late_fee_paid_at !== null) {
            return true;
        }

        // Un paiement en ligne OUVERT sur l'échéance (la définition du dépôt : TCK-593) : le
        // locataire est en train de payer. Confirmé après coup sur une échéance annulée, un
        // règlement est marqué double encaissement, à rembourser (`PaymentGatewayService`).
        return app(PaymentGatewayService::class)->openCheckout($due) !== null;
    }

    /**
     * Chaîne complète depuis la racine jusqu'au plus récent. Bornée par
     * MAX_CHAIN_DEPTH * 2 pour éviter une boucle infinie sur des données
     * corrompues — la limite logique (10) n'est imposée qu'à la création.
     */
    public function chain(Lease $node): Collection
    {
        $root = $this->root($node);
        $items = collect([$root]);
        $current = $root;
        $hops = 0;

        while ($hops < self::MAX_CHAIN_DEPTH * 2) {
            $next = Lease::query()
                ->where('renewed_from_lease_id', $current->id)
                ->orderBy('created_at')
                ->first();

            if ($next === null) {
                break;
            }

            $items->push($next);
            $current = $next;
            $hops++;
        }

        return $items;
    }

    public function root(Lease $node): Lease
    {
        $current = $node;
        $hops = 0;
        while ($current->renewed_from_lease_id !== null && $hops < self::MAX_CHAIN_DEPTH * 2) {
            $parent = Lease::find($current->renewed_from_lease_id);
            if ($parent === null) {
                break;
            }
            $current = $parent;
            $hops++;
        }

        return $current;
    }

    public function depth(Lease $node): int
    {
        $depth = 1;
        $current = $node;
        $hops = 0;
        while ($current->renewed_from_lease_id !== null && $hops < self::MAX_CHAIN_DEPTH * 2) {
            $parent = Lease::find($current->renewed_from_lease_id);
            if ($parent === null) {
                break;
            }
            $depth++;
            $current = $parent;
            $hops++;
        }

        return $depth;
    }

    /**
     * TCK-2753 (r0, ADR-0108) — un bail échu se renouvelle encore après le départ de son bailleur : sans
     * cette garde, l'admin créait un bail au nom d'un propriétaire parti, sur un bien supprimé. Le bien
     * supprimé (`lease.renewal_property_deleted`), puis le bailleur dont le profil de l'agence est sans
     * écriture, parti ou bloqué (`lease.renewal_owner_departed`). Le profil est relu sous `FOR SHARE` (`sharedLock()`) :
     * un départ concurrent (qui le prend `FOR UPDATE`) attend ce renouvellement, dont il voit ensuite le
     * bail enfant ; ou ce renouvellement attend le départ, et lit le profil devenu inactif.
     */
    protected function guardParties(Lease $parent): void
    {
        $bien = Property::withTrashed()->find($parent->property_id);
        abort_code_if($bien === null || $bien->trashed(), 422, 'lease.renewal_property_deleted');

        // TCK-3982 — un bail gardé par l'agence n'a pas de bailleur dont le départ compterait.
        if ($parent->agency_id === null || $parent->landlord_id === null || $parent->held_by_agency) {
            return;
        }

        $parti = OwnerProfile::query()
            ->where('agency_id', $parent->agency_id)
            ->where('user_id', $parent->landlord_id)
            ->sharedLock()
            ->get(['id', 'status'])
            ->contains(fn (OwnerProfile $p): bool => in_array($p->status, OwnerProfileStatus::sansEcriture(), true));
        abort_code_if($parti, 422, 'lease.renewal_owner_departed');
    }

    protected function guardParentStatus(Lease $parent): void
    {
        abort_code_if($parent->type === LeaseType::Sale, 422, 'lease.sale_not_renewable');
        if (! GestesDuBail::renouvelable($parent)) {
            throw ValidationException::withMessages([
                'status' => [__('messages.lease_renewal_status_not_renewable')],
            ])->status(422);
        }
    }

    /**
     * @param  array<string,mixed>  $data
     */
    protected function guardImmutableFields(array $data): void
    {
        $forbidden = array_intersect_key($data, array_flip(['tenant_id', 'property_id', 'landlord_id']));
        if ($forbidden !== []) {
            $field = array_key_first($forbidden);
            throw ValidationException::withMessages([
                $field => [__('messages.lease_renewal_field_immutable', ['field' => $field])],
            ])->status(422);
        }
    }

    /**
     * TCK-1804 (P162.07) — un renouvellement encore ouvert arrête le suivant : les baux « en cours »
     * de `Lease::OPEN_STATUSES` (préavis compris, le loyer y reste dû), plus le brouillon. Sans
     * `terminating`, un second renouvellement d'un parent `expired` passait pendant le préavis du
     * premier, et deux baux couraient sur le même bien.
     */
    protected function guardNoActiveChild(Lease $parent): void
    {
        if (GestesDuBail::renouvellementOuvert($parent)) {
            throw ValidationException::withMessages([
                'parent' => [__('messages.lease_renewal_active_child_exists')],
            ])->status(422);
        }
    }

    protected function guardMaxChainDepth(Lease $parent): void
    {
        if ($this->depth($parent) >= self::MAX_CHAIN_DEPTH) {
            throw ValidationException::withMessages([
                'parent' => [__('messages.lease_renewal_max_chain_exceeded', ['max' => self::MAX_CHAIN_DEPTH])],
            ])->status(422);
        }
    }

    /**
     * Les termes imprimés qu'un renouvellement peut renégocier (`RenewLeaseRequest`), hors les dates :
     * un renouvellement les change toujours, c'est son objet.
     */
    public const RENEGOTIABLE_SIGNED_TERMS = [
        'monthly_rent', 'monthly_charges', 'deposit_amount', 'late_fee_percent', 'late_fee_grace_days',
        'early_termination_penalty_months', 'rent_review_max_pct', 'terms', 'special_conditions',
    ];

    /** Le parent a un contrat figé, ou des termes d'exécution figés (voie papier, bail signé). */
    protected function isFrozen(Lease $parent): bool
    {
        return $parent->contract_sha256 !== null
            || $parent->early_termination_penalty_months !== null
            || $parent->rent_review_max_pct !== null;
    }

    /** Comparés après cast, comme `diffChanges` : `150000` et `"150000.00"` sont le même loyer. */
    protected function changesSignedTerms(Lease $parent, Lease $child): bool
    {
        foreach (self::RENEGOTIABLE_SIGNED_TERMS as $field) {
            if ((string) $parent->{$field} !== (string) $child->{$field}) {
                return true;
            }
        }

        return false;
    }

    protected function requireSignatureFlag(?int $agencyId = null): bool
    {
        // TCK-600 (verif-600 H1), TCK-651 (ADR-0065) — l'agence, sinon le catalogue.
        $value = ScopedSetting::value('lease.require_signature', $agencyId,
            app(PlatformSettingService::class)->getValue('lease.require_signature'));

        return filter_var($value, FILTER_VALIDATE_BOOL);
    }

    /**
     * @return array<string,array{from:mixed,to:mixed}>
     */
    protected function diffChanges(Lease $parent, Lease $child): array
    {
        $tracked = [
            'start_date', 'end_date', 'monthly_rent', 'monthly_charges', 'deposit_amount',
            'late_fee_percent', 'late_fee_grace_days', 'terms', 'special_conditions',
            'early_termination_penalty_months', 'rent_review_max_pct',
        ];
        $changes = [];

        foreach ($tracked as $field) {
            $from = $parent->{$field};
            $to = $child->{$field};
            if ($from instanceof CarbonInterface) {
                $from = $from->toDateString();
            }
            if ($to instanceof CarbonInterface) {
                $to = $to->toDateString();
            }
            if ((string) $from !== (string) $to) {
                $changes[$field] = ['from' => $from, 'to' => $to];
            }
        }

        return $changes;
    }
}
