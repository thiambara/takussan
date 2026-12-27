<?php

namespace App\Services\Lease;

use App\Models\Enums\InvoiceStatus;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\LeaseType;
use App\Models\Enums\PaymentStatus;
use App\Models\Enums\PropertyStatus;
use App\Models\Inventory;
use App\Models\Invoice;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\LeaseSignature;
use App\Models\Property;
use App\Models\User;
use App\Policies\LeasePolicy;
use App\Services\Model\LeasePaymentService;
use App\Services\Model\LeaseService;
use App\Services\Payments\EncaissementSaisi;
use App\Services\Property\BailleurDuBien;
use App\Services\Property\LoueEncoreEnLigne;
use Illuminate\Support\Carbon;

/**
 * TCK-3011 (ADR-0139) — les gestes d'un bail : pour chacun, « possible MAINTENANT pour ce lecteur »,
 * policy ET état compris. `LeaseResource::forViewer` en tire `abilities` ; la fiche
 * (`components/leases/fiche/gestes.ts`) n'y ajoute plus le statut. Avant, les clés étaient « policy
 * seule » (P152.02 : « le statut du bail reste jugé par l'écran et l'API ») et l'écran refaisait la
 * précondition de chaque service, parfois autrement que lui — « Réviser » sur une vente que l'API
 * refuse faute de loyer, « Restituer » sur une caution jamais encaissée, « Générer l'échéancier » sur
 * un échéancier de caution seule.
 *
 * Les prédicats d'état sont ceux que les services relisent sur la ligne VERROUILLÉE
 * ({@see self::renouvelable()}, {@see self::revisable()}, {@see self::enFinDeBail()},
 * {@see self::preavisPossible()}, {@see self::preavisEnCours()}, {@see self::annulationDuPreavisOuverte()},
 * {@see self::ligneAjoutable()}, {@see self::echeancierEmis()}, {@see self::signatureDemandable()},
 * {@see self::renouvellementOuvert()}) : une règle d'état, une définition.
 *
 * Trois clés restent des repères plus que des gestes, lus comme tels par l'écran — `update` (le lecteur
 * gère le bail : le `PATCH` des termes non imprimés n'a pas de précondition d'état), `record_payment` (il
 * encaisse sur ce bail ; l'état se juge par échéance, `LeasePaymentResource`) et `give_notice` (il est le
 * locataire, décision 12 de TCK-2645). Ce qui dépend d'une saisie que la fiche permet de corriger (le
 * locataire sans compte ou sans nom de l'envoi en signature) reste un refus que l'écran explique.
 *
 * Coût : servi par la fiche et les réponses de ses gestes seulement, jamais en liste (ADR-0139 § 5). Les
 * jugements qui lisent la base ne s'évaluent qu'après la policy et le statut qui les rendent pertinents.
 */
final class GestesDuBail
{
    /** Les clés d'`abilities`, dans leur ordre de service. */
    public const GESTES = [
        'renew', 'review_rent', 'record_payment', 'add_payment', 'generate_schedule', 'refund_deposit',
        'request_early_termination', 'cancel_early_termination', 'update', 'attach_guarantor', 'abandon',
        'request_signature', 'sign', 'add_document', 'download_contract', 'leave_review', 'give_notice',
        'rent_review_force', 'mark_property_rented', 'mark_property_sold', 'edit_terms',
        'issue_missing_rents', 'complete_commission', 'waive_exit_penalty', 'relist_property', 'record_sale_payment',
    ];

    public const BIEN_FERME = 'lease.property_closed';

    public function __construct(private readonly LeasePolicy $policy) {}

    /**
     * @return array<string, bool> une clé par {@see self::GESTES}
     */
    public function pour(User $lecteur, Lease $bail): array
    {
        return [
            'renew' => $this->peutRenouveler($lecteur, $bail),
            'review_rent' => $this->peutReviser($lecteur, $bail),
            'record_payment' => $lecteur->can('recordPayment', $bail),
            'add_payment' => $this->peutAjouterUneLigne($lecteur, $bail),
            'generate_schedule' => $this->peutGenererLEcheancier($lecteur, $bail),
            'refund_deposit' => $this->peutRestituerLaCaution($lecteur, $bail),
            'request_early_termination' => $this->peutDonnerPreavis($lecteur, $bail),
            'cancel_early_termination' => $this->peutAnnulerLePreavis($lecteur, $bail),
            'update' => $lecteur->can('update', $bail),
            'attach_guarantor' => $this->peutAjouterUnGarant($lecteur, $bail),
            'abandon' => $this->peutAbandonner($lecteur, $bail),
            'request_signature' => $this->peutDemanderLaSignature($lecteur, $bail),
            'sign' => $this->peutSigner($lecteur, $bail),
            'add_document' => $lecteur->can('addDocument', $bail),
            'download_contract' => $lecteur->can('downloadContract', $bail),
            // TCK-2642 — des gestes de PARTIE (le locataire) : la policy en direct, hors de `Gate::before`,
            // qui les accorderait au super-admin. `leave_review` porte déjà son état (ReviewEligibility).
            'leave_review' => $this->policy->leaveReview($lecteur, $bail),
            'give_notice' => $this->policy->giveNotice($lecteur, $bail),
            'rent_review_force' => $this->peutPasserOutreAuPlafond($lecteur, $bail),
            'mark_property_rented' => $this->peutPasserLeBienLoue($lecteur, $bail),
            'mark_property_sold' => $this->peutPasserLeBienVendu($lecteur, $bail),
            'edit_terms' => $this->peutModifierLesTermes($lecteur, $bail),
            'issue_missing_rents' => $lecteur->can('recordPayment', $bail) && LoyersManquants::mois($bail) !== [],
            // P351.07 (ADR-0049, amendement du 2026-12-26)
            'complete_commission' => LeaseService::peutCompleterLaCommission($lecteur, $bail),
            'waive_exit_penalty' => $this->peutRenoncerALIndemnite($lecteur, $bail),
            'relist_property' => $this->peutRemettreLeBienEnVente($lecteur, $bail),
            // TCK-4062 (ADR-0174) — saisir une part du prix d'une vente signée.
            'record_sale_payment' => $bail->type === LeaseType::Sale && $lecteur->can('recordPayment', $bail) && PrixDeVente::recevable($bail),
        ];
    }

    /**
     * Renouveler (`LeaseRenewalService::renew`) : un bail en cours ou échu, sans renouvellement encore
     * ouvert. Les parties parties (bien supprimé, bailleur parti) et la profondeur de chaîne restent des
     * refus de l'écriture : rares, et dits par leur code.
     */
    public function peutRenouveler(User $lecteur, Lease $bail): bool
    {
        return self::renouvelable($bail) && $lecteur->can('renew', $bail) && ! self::renouvellementOuvert($bail);
    }

    /** Réviser le loyer (`RentReviewService::review`) : un bail actif qui a un loyer de référence. */
    public function peutReviser(User $lecteur, Lease $bail): bool
    {
        return self::revisable($bail) && (float) ($bail->monthly_rent ?? 0) > 0 && $lecteur->can('reviewRent', $bail);
    }

    /** Poser une ligne (charges, régularisation, pénalité : `POST /api/leases/{id}/payments`) sur un bail qui court. */
    public function peutAjouterUneLigne(User $lecteur, Lease $bail): bool
    {
        return self::ligneAjoutable($bail) && $lecteur->can('recordPayment', $bail);
    }

    /** Générer l'échéancier (`LeaseService::generateSchedule`) : un bail actif dont aucun loyer n'est émis. */
    public function peutGenererLEcheancier(User $lecteur, Lease $bail): bool
    {
        return self::echeancierGenerable($bail) && $lecteur->can('recordPayment', $bail) && ! self::echeancierEmis($bail) && ! RepriseDuBail::toutRegle($bail);
    }

    /**
     * Restituer la caution (`DepositRefundService::refund`) : un bail fini, une caution prévue, encaissée,
     * et dont il reste à rendre (`deposit_refund.no_deposit`, `…not_collected`, `…already_refunded`).
     */
    public function peutRestituerLaCaution(User $lecteur, Lease $bail): bool
    {
        return self::enFinDeBail($bail)
            && ($bail->type === LeaseType::Sale || (float) ($bail->deposit_amount ?? 0) > 0)
            && $lecteur->can('refundDeposit', $bail)
            && $bail->collectedDeposit() > 0
            && $bail->deposit_remaining > 0
            // P351.02 (ADR-0159, point 4) — chez le bailleur, lui seul la rend.
            && (! $bail->cautionChezLeBailleur() || BailleurDuBien::est($lecteur, $bail->landlord_id, $bail->agency_id, $bail));
    }

    /**
     * Donner préavis ou résilier (`EarlyTerminationService::request`) : un bail en cours ou échu, hors
     * préavis, et dont une date d'effet tient avant la fin — sans quoi l'écriture refuse toute date
     * (`after_end_date`) : c'est le cas de tout bail échu dont la fin est passée.
     */
    public function peutDonnerPreavis(User $lecteur, Lease $bail): bool
    {
        return self::preavisPossible($bail) && self::preavisTientAvantLaFin($bail) && $lecteur->can('requestEarlyTermination', $bail);
    }

    /**
     * Annuler le préavis (`EarlyTerminationService::cancel`) : en préavis, avant sa date d'effet, et tant
     * que l'indemnité n'est pas payée (`lease_early_termination_penalty_paid`), ni qu'un autre contrat a pris la place
     * ({@see BauxEnCours::refuserLeRetour()}, TCK-3774).
     */
    public function peutAnnulerLePreavis(User $lecteur, Lease $bail): bool
    {
        if (! self::preavisEnCours($bail) || ! self::annulationDuPreavisOuverte($bail) || ! $lecteur->can('cancelEarlyTermination', $bail)
            || BauxEnCours::placePrise($bail)) {
            return false;
        }

        // `value()` d'un builder Eloquent rend l'attribut CASTÉ (l'enum) : le comparer à la chaîne ne fermait
        // jamais l'annulation (vérification adverse de TCK-3011, D3).
        return $bail->early_termination_invoice_id === null
            || Invoice::query()->whereKey($bail->early_termination_invoice_id)->first(['id', 'status'])?->status !== InvoiceStatus::Paid;
    }

    /** P355.02 — « Renoncer à l'indemnité » : en préavis, tant qu'elle n'est ni réglée ni déjà abandonnée. */
    public function peutRenoncerALIndemnite(User $lecteur, Lease $bail): bool
    {
        return self::indemniteEnCours($bail) && $lecteur->can('waiveExitPenalty', $bail)
            && Invoice::query()->whereKey($bail->early_termination_invoice_id)->first(['id', 'status'])?->status !== InvoiceStatus::Paid;
    }

    /** `EarlyTerminationService::waivePenalty` — `lease.exit_penalty_not_due`. */
    public static function indemniteEnCours(Lease $bail): bool
    {
        return self::preavisEnCours($bail) && (float) $bail->early_termination_penalty_amount > 0
            && $bail->early_termination_penalty_waived_at === null;
    }

    /**
     * TCK-607 (n3) — ajouter un garant : la règle d'`update`, plus `Lease::acceptsGuarantorChange` (figés
     * sur un bail signé, sauf le premier d'un enfant de renouvellement), que l'API rejuge sous verrou.
     */
    public function peutAjouterUnGarant(User $lecteur, Lease $bail): bool
    {
        return $lecteur->can('update', $bail) && $bail->acceptsGuarantorChange(self::nombreDeGarants($bail), attaching: true);
    }

    /**
     * TCK-2764 — abandonner le brouillon (`LeaseService::abandonDraft`) : `LeasePolicy::abandon` (un
     * brouillon), sans échéance saisie (`lease.abandon_has_payments`) ni état des lieux engagé
     * (`lease.abandon_has_inventory`). La fiche dit pourquoi quand elle ne l'offre pas (`has_inventory`).
     */
    public function peutAbandonner(User $lecteur, Lease $bail): bool
    {
        return self::brouillon($bail)
            && $lecteur->can('abandon', $bail)
            && ! self::echeanceSaisie($bail)
            && ! self::etatDesLieuxEngage($bail->inventories()->get());
    }

    /**
     * TCK-3578 (P304.03) — modifier les termes d'un bail en brouillon, vente comprise depuis TCK-3624 (caution, jour
     * de paiement, fin). Plus étroit que le `PATCH`, qui accepte encore la plupart pendant la signature en défigeant le
     * contrat : l'écran ne propose pas de reprendre un contrat envoyé.
     */
    public function peutModifierLesTermes(User $lecteur, Lease $bail): bool
    {
        return self::brouillon($bail) && $lecteur->can('update', $bail);
    }

    /** Envoyer (ou renvoyer) en signature (`LeaseSignatureService::request`) : un brouillon ou un bail qui l'attend. */
    public function peutDemanderLaSignature(User $lecteur, Lease $bail): bool
    {
        return self::signatureDemandable($bail) && self::bienEnPlace($bail) && self::refusDeConclure($bail) === null && $lecteur->can('requestSignature', $bail);
    }

    /**
     * Signer (`LeaseSignatureService::sign`) : un contrat figé qui attend, pour un rôle que le lecteur tient
     * ({@see LeaseSignatureService::rolesFor()}) et qu'il n'a pas encore signé sur ce contrat
     * (`lease_signature.not_requested`, `…already_signed`).
     */
    public function peutSigner(User $lecteur, Lease $bail): bool
    {
        if (! self::signatureAttendue($bail)) {
            return false;
        }
        $roles = LeaseSignatureService::rolesFor($lecteur, $bail);

        return $roles !== [] && array_diff($roles, self::rolesSignes($bail)) !== [];
    }

    /**
     * TCK-2645 (décision 3) — « Passer outre » le plafond de révision : la capacité jugée dans l'agence DU
     * BAIL (sans agence, seul le super-admin, réserve r1 d'eecb6f893), sur un plafond NON figé au contrat
     * (`lease.rent_review_above_contract_cap`).
     */
    public function peutPasserOutreAuPlafond(User $lecteur, Lease $bail): bool
    {
        return $bail->rent_review_max_pct === null
            && ($bail->agency_id !== null ? $lecteur->can('leases.rent_review_force', $bail) : $lecteur->agitEnConsole());
    }

    /**
     * TCK-3536 (P300.01) — « Passer le bien en « Loué » », proposé à l'activation d'une location : ni une vente, ni un
     * renouvellement (le bien n'est pas reloué), tant que l'annonce est en ligne. Le geste est celui du bien
     * (`PUT /api/properties/{id}/status`, `PropertyPolicy::update`) ; rien ne change sans lui.
     */
    public function peutPasserLeBienLoue(User $lecteur, Lease $bail): bool
    {
        if (! in_array($bail->status?->value, Lease::ONGOING_STATUSES, true) || $bail->type === LeaseType::Sale
            || $bail->renewed_from_lease_id !== null || LoueEncoreEnLigne::parmi([(int) $bail->property_id]) === []) {
            return false;
        }

        return $bail->property !== null && $lecteur->can('update', $bail->property);
    }

    /**
     * TCK-3610 (P300.09, ADR-0148) — « Passer le bien en « Vendu » », proposé dès que la vente est signée et tant que le bien
     * ne l'est pas, en ligne ou non : le statut ferme aussi les offres déjà reçues. Même droit que « Loué », même geste.
     */
    public function peutPasserLeBienVendu(User $lecteur, Lease $bail): bool
    {
        return $bail->type === LeaseType::Sale && $bail->status === LeaseStatus::Active
            && $bail->property !== null
            && ! in_array($bail->property->status, [PropertyStatus::Sold, PropertyStatus::Archived], true)
            && $lecteur->can('update', $bail->property);
    }

    /**
     * TCK-4061 (P361.02) — la vente est annulée et son bien toujours « Vendu » : la fiche le signale et mène au bien, qui se remet
     * en vente par son propre geste. Pas quand une autre vente l'a repris.
     */
    public function peutRemettreLeBienEnVente(User $lecteur, Lease $bail): bool
    {
        return $bail->type === LeaseType::Sale && $bail->status === LeaseStatus::Terminated
            && $bail->property?->status === PropertyStatus::Sold
            && $lecteur->can('update', $bail->property)
            && ! BauxEnCours::ventesActives((int) $bail->property_id)->exists();
    }

    /* ─────────────── Les prédicats d'état, relus par les services sous leur verrou ─────────────── */

    /**
     * `LeaseRenewalService::guardParentStatus` — `lease_renewal_status_not_renewable`. TCK-3778 (P326.05, ADR-0151) — une vente
     * ne se renouvelle pas (`lease.sale_not_renewable`) : pour la corriger, elle s'annule et se refait.
     */
    public static function renouvelable(Lease $bail): bool
    {
        return $bail->type !== LeaseType::Sale && in_array($bail->status, LeaseRenewalService::RENEWABLE_PARENT_STATUSES, true);
    }

    /**
     * TCK-1804 (P162.07) — un renouvellement encore ouvert (en cours, préavis compris, ou brouillon) arrête
     * le suivant (`LeaseRenewalService::guardNoActiveChild`).
     */
    public static function renouvellementOuvert(Lease $bail): bool
    {
        return Lease::query()
            ->where('renewed_from_lease_id', $bail->getKey())
            ->whereIn('status', [...Lease::OPEN_STATUSES, LeaseStatus::Draft->value])
            ->exists();
    }

    /** `RentReviewService::review` — `lease_rent_review_status_not_reviewable`. */
    public static function revisable(Lease $bail): bool
    {
        return in_array($bail->status, RentReviewService::REVIEWABLE_STATUSES, true);
    }

    /** `DepositRefundService::refund` — `deposit_refund.lease_not_ended`. */
    public static function enFinDeBail(Lease $bail): bool
    {
        return in_array($bail->status, [LeaseStatus::Terminated, LeaseStatus::Expired], true);
    }

    /** `EarlyTerminationService::guardRequestable` — hors préavis, un bail en cours ou échu. */
    public static function preavisPossible(Lease $bail): bool
    {
        return in_array($bail->status, EarlyTerminationService::REQUESTABLE_STATUSES, true);
    }

    /**
     * `EarlyTerminationService::request` — `after_end_date` : la première date d'effet possible
     * ({@see EarlyTerminationService::premiereDateDEffet()}) tombe avant la fin du bail, ou il n'en a pas. Une vente
     * n'en a jamais (ADR-0151 § 2).
     */
    public static function preavisTientAvantLaFin(Lease $bail): bool
    {
        return $bail->end_date === null || $bail->type === LeaseType::Sale
            || app(EarlyTerminationService::class)->premiereDateDEffet($bail)->lt(Carbon::parse($bail->end_date)->startOfDay());
    }

    /** `EarlyTerminationService::cancel` — `lease_early_termination_not_in_progress`. */
    public static function preavisEnCours(Lease $bail): bool
    {
        return $bail->status === LeaseStatus::Terminating;
    }

    /** `EarlyTerminationService::cancel` — `lease_early_termination_window_closed` : avant la date d'effet. */
    public static function annulationDuPreavisOuverte(Lease $bail): bool
    {
        return $bail->early_termination_effective_date === null
            || $bail->early_termination_effective_date->copy()->startOfDay()->gt(now()->startOfDay());
    }

    /**
     * P46.04 (TCK-957) — une ligne ne se pose que sur un bail qui court : actif, ou en préavis
     * (`lease_payment.lease_not_active`, {@see LeasePaymentService::create()}).
     */
    public static function ligneAjoutable(Lease $bail): bool
    {
        return in_array($bail->status, [LeaseStatus::Active, LeaseStatus::Terminating], true);
    }

    /**
     * P46.04 (TCK-957) — l'échéancier existe si le bail a des loyers non annulés : une caution saisie avant
     * l'activation n'en est pas un ({@see LeaseService::generateSchedule()}).
     */
    public static function echeancierEmis(Lease $bail): bool
    {
        return $bail->payments()
            ->where('payment_type', LeasePaymentType::Rent->value)
            ->where('status', '!=', PaymentStatus::Cancelled->value)
            ->exists();
    }

    /**
     * TCK-3011 (D2) — une échéance s'encaisse à la main (`LeasePaymentService::markPaid`) si elle attend
     * un règlement — en attente, en retard, ou partiellement payée (héritée) — et n'est pas une
     * restitution de caution, que son reversement règle. Une échéance en échec, annulée ou payée, non.
     * `LeasePaymentResource` en tire `abilities.record_payment` de la ligne.
     */
    public static function echeanceEncaissable(LeasePayment $echeance): bool
    {
        return $echeance->payment_type !== LeasePaymentType::DepositRefund
            && in_array($echeance->status, [PaymentStatus::Pending, PaymentStatus::Late, PaymentStatus::PartiallyPaid], true);
    }

    /**
     * P345.04 — une échéance s'abandonne ({@see AbandonDEcheance}) si c'est un loyer ou ses charges, encore dus, dont rien
     * n'a été encaissé, pénalité comprise. Payée en partie, non : cette part attend sa règle.
     */
    public static function echeanceAbandonnable(LeasePayment $echeance): bool
    {
        return in_array($echeance->payment_type?->value, LeaseService::SCHEDULED_PERIOD_TYPES, true)
            && in_array($echeance->status, [PaymentStatus::Pending, PaymentStatus::Late], true)
            && (float) $echeance->paid_amount <= 0
            && $echeance->late_fee_paid_at === null;
    }

    /**
     * `LeaseService::generateSchedule` — `lease.not_active_schedule` : l'échéancier d'un bail actif. TCK-3770 (P326.01,
     * ADR-0151 § 1) — une vente n'a pas de loyer : son échéancier est l'échéance de son acompte, tant qu'elle manque.
     */
    public static function echeancierGenerable(Lease $bail): bool
    {
        return $bail->status === LeaseStatus::Active
            && ($bail->type !== LeaseType::Sale || self::cautionAEmettre($bail));
    }

    /** L'échéance `deposit` manque : caution (ou acompte) prévue, hors renouvellement, non déclarée versée avant Takussan (ADR-0152), sans échéance non annulée. */
    public static function cautionAEmettre(Lease $bail): bool
    {
        return (float) ($bail->deposit_amount ?? 0) > 0
            && $bail->renewed_from_lease_id === null
            && ! $bail->deposit_settled
            && ! $bail->payments()
                ->where('payment_type', LeasePaymentType::Deposit->value)
                ->where('status', '!=', PaymentStatus::Cancelled->value)
                ->exists();
    }

    /** `LeaseService::abandonDraft` — `lease.not_draft_abandon`. */
    public static function brouillon(Lease $bail): bool
    {
        return $bail->status === LeaseStatus::Draft;
    }

    /** P349.01 (ADR-0158, point 2) — seul un encaissement saisi à la main s'annule ; ni une restitution de caution. */
    public static function encaissementAnnulable(LeasePayment $echeance): bool
    {
        return $echeance->status === PaymentStatus::Paid
            && $echeance->payment_type !== LeasePaymentType::DepositRefund
            && EncaissementSaisi::aLaMain($echeance);
    }

    /** P349.04 — de même pour la pénalité ; la ligne annulée qui en garde une déjà versée n'offre rien. */
    public static function penaliteAnnulable(LeasePayment $echeance): bool
    {
        return $echeance->status !== PaymentStatus::Cancelled
            && $echeance->late_fee_paid_at !== null
            && EncaissementSaisi::penaliteALaMain($echeance);
    }

    /** `LeaseService::abandonDraft` — `lease.abandon_has_payments` : une échéance non annulée, de tout type. */
    public static function echeanceSaisie(Lease $bail): bool
    {
        return $bail->payments()->where('status', '!=', PaymentStatus::Cancelled->value)->exists();
    }

    /**
     * `LeaseService::abandonDraft` — `lease.abandon_has_inventory` : un état des lieux engagé
     * ({@see Inventory::engage()}). L'écriture passe les états des lieux qu'elle a verrouillés.
     *
     * @param  iterable<Inventory>  $etats
     */
    public static function etatDesLieuxEngage(iterable $etats): bool
    {
        foreach ($etats as $etat) {
            if ($etat->engage()) {
                return true;
            }
        }

        return false;
    }

    /** `LeaseSignatureService::assertAwaiting` — `lease_signature.not_requested` : un contrat figé qui attend. */
    public static function signatureAttendue(Lease $bail): bool
    {
        return $bail->status === LeaseStatus::PendingSignature && $bail->contract_sha256 !== null;
    }

    /**
     * Les rôles déjà signés sur le contrat figé courant (`lease_signature.already_signed`) : la relation
     * chargée, sinon une requête — celle que l'écriture fait sur la ligne verrouillée.
     *
     * @return list<string>
     */
    public static function rolesSignes(Lease $bail): array
    {
        if ($bail->relationLoaded('signatures')) {
            return $bail->signatures
                ->filter(fn (LeaseSignature $s): bool => $s->document_sha256 === $bail->contract_sha256)
                ->pluck('role')->values()->all();
        }

        return $bail->signatures()->where('document_sha256', $bail->contract_sha256)->pluck('role')->all();
    }

    /** `LeaseSignatureService::request` — `lease_signature.not_requestable`. */
    public static function signatureDemandable(Lease $bail): bool
    {
        return in_array($bail->status, [LeaseStatus::Draft, LeaseStatus::PendingSignature], true);
    }

    /**
     * TCK-3255 (P267.05) — `lease_signature.property_deleted` : on n'engage pas un bail sur un bien supprimé. Il ne
     * s'envoie pas en signature, ne se renvoie pas et ne se signe pas par code.
     */
    public static function bienEnPlace(Lease $bail): bool
    {
        return $bail->property !== null;
    }

    /**
     * TCK-4059 (P359.03) — `lease_signature.term_over` : signé, ce bail serait dit échu la nuit suivante. Le contrat déjà
     * signé d'un bail repris s'enregistre sur papier (ADR-0152) ; une vente n'a pas de terme.
     */
    public static function termePasse(Lease $bail): bool
    {
        return $bail->type !== LeaseType::Sale && $bail->end_date !== null && $bail->end_date->toDateString() < now()->toDateString();
    }

    /**
     * TCK-3255 — `LeaseSignatureService::signOnPaper` : un brouillon dont le bien est supprimé ne se signe pas sur
     * papier. Un contrat déjà envoyé, si : les parties l'ont peut-être déjà signé.
     */
    public static function signableSurPapier(Lease $bail): bool
    {
        return ! self::brouillon($bail) || self::bienEnPlace($bail);
    }

    /**
     * TCK-3783 (P327.09) — un bien archivé ne reçoit plus de contrat, un bien vendu plus de location ; la vente, que « Vendu »
     * peut précéder, passe. Jugé à la création (`LeaseService`), puis sur le brouillon ({@see self::refusDeConclure()}).
     */
    public static function bienFerme(Property $bien, ?LeaseType $type): bool
    {
        return $bien->status === PropertyStatus::Archived || ($bien->status === PropertyStatus::Sold && $type !== LeaseType::Sale);
    }

    /**
     * TCK-3783 — le code qui refuse d'envoyer, de signer sur papier ou d'activer ce brouillon, ou `null`. Un contrat déjà en
     * signature va à son terme, un renouvellement passe ; un bien supprimé a son propre refus ({@see self::bienEnPlace()}).
     */
    public static function refusDeConclure(Lease $bail): ?string
    {
        return self::brouillon($bail) && $bail->renewed_from_lease_id === null
            && $bail->property !== null && self::bienFerme($bail->property, $bail->type) ? self::BIEN_FERME : null;
    }

    /** TCK-607 — le compte des garants : la relation chargée, le `withCount`, sinon une requête. */
    private static function nombreDeGarants(Lease $bail): int
    {
        if ($bail->relationLoaded('guarantors')) {
            return $bail->guarantors->count();
        }

        return (int) ($bail->guarantors_count ?? $bail->guarantors()->count());
    }
}
