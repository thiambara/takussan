<?php

namespace App\Services\Lease;

use App\Domain\Settings\EditablePlatformSettings;
use App\Models\Agency;
use App\Models\Booking;
use App\Models\Enums\BookingKind;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\ContractType;
use App\Models\Enums\Currency;
use App\Models\Enums\EntryMonthBilling;
use App\Models\Enums\LeaseType;
use App\Models\Enums\PropertyType;
use App\Models\Lease;
use App\Models\Property;
use App\Models\User;
use App\Policies\AgencyPolicy;
use App\Services\Admin\PlatformSettingService;
use App\Services\Model\LeaseService;
use App\Services\Property\CoutDEntree;
use App\Services\Property\DemandesOuvertes;
use App\Support\ScopedSetting;
use App\Support\Security\DroitsSousSuspension;

/**
 * TCK-2643 — ce qu'un bail NEUF reprend du bien, de l'agence et de la plateforme
 * (`GET /api/leases/defaults`), avec la SOURCE de chaque valeur : `property` (l'annonce), `agency`
 * (une ligne de réglage de l'agence du BAIL), `platform` (le catalogue, qui porte le défaut).
 *
 * TCK-3618 (P304.05) — l'agence lue est celle que le bail recevra ({@see LeaseService::agenceDuBail()}) : un bien
 * sans agence donne un bail à l'agence de l'appelant, dont les réglages valent, et non ceux de la plateforme.
 *
 * Préremplir n'est pas imposer : rien n'est écrit ici, une valeur envoyée gagne toujours. Mais un terme que la
 * demande TAIT est repris d'ici à la création et à l'aperçu ({@see self::remplir()}, TCK-3620).
 * Décisions de la session du 2026-11-12 (scratchpad `impl/lot2/decisions-2643.md`) :
 *
 * - la pénalité de retard (`lease.late_fee_percent`, `lease.late_fee_grace_days`) vaut 0 par défaut,
 *   « pas de pénalité » : aucune valeur commerciale inventée. Ces deux clés n'ont pas d'autre lecteur :
 *   `LateFeeCalculator` lit la colonne du bail ;
 * - le taux de commission de l'agence (`agencies.commission_rate`) n'est rendu qu'en INFORMATION,
 *   au personnel seul : le recopier sur le bail figerait le taux des reversements
 *   (`PayoutCalculator` lit le bail d'abord), et un bailleur qui l'enverrait prendrait 403 ;
 * - l'indemnité de départ anticipé est bornée au domaine du bail (0-12) : le catalogue admet 24, et
 *   une valeur d'agence au-delà ferait refuser le POST ;
 * - le jour de paiement vaut 1, source `platform` (le défaut du formulaire) : aucune clé ne le porte ;
 * - le loyer ne se préremplit que d'une location MENSUELLE (`CoutDEntree::sApplique`) ; sinon le
 *   prix et sa période sont rendus pour que l'écran les dise.
 */
final class LeaseDefaults
{
    public const SOURCE_PROPERTY = 'property';

    public const SOURCE_AGENCY = 'agency';

    public const SOURCE_PLATFORM = 'platform';

    /** Défauts du catalogue (`EditablePlatformSettings`) : pas de pénalité. */
    public const DEFAULT_LATE_FEE_PERCENT = 0;

    public const DEFAULT_LATE_FEE_GRACE_DAYS = 0;

    /** Le défaut du formulaire de création, que rien d'autre ne règle. */
    public const PAYMENT_DAY = 1;

    /** TCK-3620 — les termes que la création reprend pour une location, tus par la demande. */
    public const TERMES_D_UNE_LOCATION = [
        'monthly_rent', 'monthly_charges', 'deposit_amount', 'payment_day', 'entry_month_billing', 'late_fee_percent', 'late_fee_grace_days',
        'early_termination_penalty_months', 'rent_review_max_pct', 'notice_period_days',
    ];

    /** TCK-3620 — et pour une vente, qui n'a ni loyer, ni charges, ni pénalité, ni préavis. */
    public const TERMES_D_UNE_VENTE = ['sale_price', 'payment_day'];

    /** Les biens dont le bail est commercial ; tout autre bien loué prend un bail d'habitation. */
    public const COMMERCIAL_TYPES = [PropertyType::Office, PropertyType::Shop, PropertyType::Warehouse, PropertyType::Factory];

    public function __construct(
        private readonly PlatformSettingService $platform,
        private readonly RentReviewService $rentReview,
        private readonly EarlyTerminationService $earlyTermination,
        private readonly DemandesOuvertes $demandes,
    ) {}

    /**
     * TCK-3568 (P304.06) — le jour où les loyers de CE bail échoient : le sien, sinon {@see self::PAYMENT_DAY}.
     * Lu par l'échéancier, le contrat et la fiche, pour que le bail dise ce qu'il exécute.
     */
    public static function jourDePaiement(Lease $bail): int
    {
        return $bail->payment_day ?? self::PAYMENT_DAY;
    }

    /**
     * @param  Lease|null  $bail  le brouillon à faire signer, quand il existe déjà
     * @return array<string, mixed>
     */
    public function for(Property $property, User $user, ?Lease $bail = null): array
    {
        $agencyId = LeaseService::agenceDuBail($property, $user);
        // TCK-3238 (P268.03) — la devise que la création écrira ; un prix affiché dans une autre ne s'y relit pas.
        $devise = DeviseDuBail::attendue($agencyId, $property);
        $currency = $devise->value;
        $termes = $this->termes($property, $agencyId, $devise);
        $prix = $this->prixDuBien($property, $devise);
        $mensuel = CoutDEntree::sApplique($property->contract_type, $property->rent_period);

        $defaults = [
            'property_id' => $property->id,
            'type' => $this->leaseType($property)->value,
            'currency' => $currency,
            // Le prix tel que l'annonce le porte : l'écran le dit quand le loyer ne se préremplit pas.
            'property_price' => $prix === null ? null : [
                'amount' => $this->amount($prix, $currency),
                'period' => $property->rent_period?->value,
                'contract_type' => $this->contractType($property)?->value,
            ],
            ...$termes,
            'advance_months' => $mensuel && $property->advance_months !== null ? $this->fromProperty((int) $property->advance_months) : null,
            'agency_fee_months' => $mensuel && $property->agency_fee_months !== null
                ? $this->fromProperty($this->number((float) $property->agency_fee_months))
                : null,
            // TCK-2734 — les candidatures ouvertes que l'ENVOI en signature du bail fermera (décision 7b :
            // plus la création du brouillon) : l'étape « Vérifier » le dit près de « Envoyer à la
            // signature ». Avec leur client : celles du LOCATAIRE du bail (la réservation d'origine
            // comprise) se complètent, les autres sont refusées — `LeaseService::cloreLesCandidaturesDuBien()`,
            // appelée par `LeaseSignatureService` (envoi en signature et signature papier). Le
            // locataire n'est connu qu'à l'étape 2, le front compte donc lui-même.
            'open_applications' => Booking::query()
                ->where('property_id', $property->id)
                ->where('kind', BookingKind::Application->value)
                ->whereIn('status', [BookingStatus::Pending->value, BookingStatus::Confirmed->value])
                ->orderBy('id')
                ->get(['id', 'customer_id'])
                ->map(fn (Booking $b) => ['id' => (int) $b->id, 'customer_id' => (int) $b->customer_id])
                ->all(),
            // TCK-3540 (P300.07) — les visites à venir que l'appelant peut annuler : l'écran les montre avant la signature,
            // aucune n'est annulée seule. Le locataire d'un renouvellement est déjà dans les lieux ; une vente ne loue rien.
            'upcoming_visits' => ($bail->type ?? $this->leaseType($property)) === LeaseType::Sale || $bail?->renewed_from_lease_id !== null
                ? []
                : $this->demandes->visites($property, $user),
            // TCK-3606 (P300.03) — les séjours confirmés à venir, ceux que le brouillon recouvre quand il existe : l'agence
            // est prévenue avant d'activer, sans refus. Une vente n'occupe aucune nuit.
            'confirmed_stays' => $bail?->type === LeaseType::Sale ? [] : SejoursSousBail::confirmes($property, $bail)
                ->get(['id', 'reference_number', 'start_date', 'end_date'])
                ->map(fn (Booking $sejour) => [
                    'id' => (int) $sejour->id,
                    'reference_number' => $sejour->reference_number,
                    'start_date' => $sejour->start_date->toDateString(),
                    'end_date' => $sejour->end_date->toDateString(),
                ])
                ->all(),
            // ADR-0148 (TCK-3479) — les baux en cours du bien, leur fin effective comprise : le formulaire prévient quand
            // les dates saisies en croisent un, sans bloquer le brouillon ; l'activation, elle, refusera.
            'ongoing_leases' => BauxEnCours::duBien((int) $property->id)
                ->get()
                ->map(fn (Lease $bail) => [
                    'id' => (int) $bail->id,
                    'reference_number' => $bail->reference_number,
                    'start_date' => $bail->start_date?->toDateString(),
                    'end_date' => BauxEnCours::finEffective($bail)?->toDateString(),
                ])
                ->all(),
            // ADR-0148, amendement du 2026-12-25 (TCK-3610) — la vente déjà signée du bien : le formulaire d'une vente prévient,
            // l'activation refusera.
            'active_sales' => BauxEnCours::ventesActives((int) $property->id)
                ->get(['id', 'reference_number', 'start_date'])
                ->map(fn (Lease $vente) => [
                    'id' => (int) $vente->id,
                    'reference_number' => $vente->reference_number,
                    'start_date' => $vente->start_date?->toDateString(),
                ])
                ->all(),
            // TCK-2832 — l'encart « Réglages de l'agence appliqués » ne montre « Modifier » qu'à qui
            // écrira ces réglages : la règle des routes d'écriture, jamais une déduction du rôle au front.
            'can_edit_agency_settings' => app(DroitsSousSuspension::class)->renduDansLAgence($agencyId, ReglagesDeBailDeLAgence::peutModifier($user, $agencyId)),
        ];

        // Décision 3 — une information pour le personnel, jamais un terme prérempli du bail. Jugée sur l'agence DU BIEN,
        // comme la création (`LeaseService::prepare()`), qui refuse une commission sur un bien sans agence.
        if (LeaseService::maySetCommissionTerms($user, $property->agency_id)) {
            $agence = Agency::query()->find($property->agency_id);
            $taux = $agence?->commission_rate;
            $defaults['agency_commission_rate'] = $taux === null ? null
                : ['value' => $this->number((float) $taux), 'source' => self::SOURCE_AGENCY];
            // TCK-3867 — sans taux, 0 % s'applique : l'écran le dit, et n'ouvre le réglage qu'à qui l'écrit.
            $defaults['can_edit_commission_rate'] = AgencyPolicy::regleLaCommission($user, $agence);
        }

        return $defaults;
    }

    /**
     * TCK-3620 (P304.02) — ce que la demande TAIT, rempli comme `GET /api/leases/defaults` le propose : à la création et à
     * l'aperçu du contrat ({@see LeaseService::prepare()}). « Tu » se juge par l'absence de la clé : une valeur envoyée
     * gagne, `0` et `null` compris.
     *
     * - Une location ne prend pas de prix, une vente ne prend aucun terme de location : ceux que le formulaire de
     *   création envoie dans chaque cas.
     * - Le loyer et la caution d'une CANDIDATURE viennent d'elle, jamais du bien, dont le loyer a pu changer
     *   (ADR-0110 § 10) ; le prix d'une OFFRE d'achat non plus. Ce qu'elle ne dit pas reste vide.
     * - La caution vaut les mois du bien × le loyer DU BAIL, comme au formulaire.
     *
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    public function remplir(array $data, Property $property, User $user, Currency $devise, ?BookingKind $origine = null): array
    {
        $vente = ($data['type'] ?? null) === LeaseType::Sale->value;
        $termes = $this->termes($property, LeaseService::agenceDuBail($property, $user), $devise);
        $deLaReservation = match ($origine) {
            BookingKind::Application => ['monthly_rent', 'deposit_amount'],
            BookingKind::Offer => ['sale_price'],
            default => [],
        };

        foreach ($vente ? self::TERMES_D_UNE_VENTE : self::TERMES_D_UNE_LOCATION as $terme) {
            if (array_key_exists($terme, $data) || in_array($terme, $deLaReservation, true)) {
                continue;
            }
            $valeur = $terme === 'deposit_amount' && isset($termes['deposit_months'], $data['monthly_rent'])
                ? Currency::roundAmount($termes['deposit_months']['value'] * (float) $data['monthly_rent'], $devise)
                : ($termes[$terme]['value'] ?? null);
            if ($valeur !== null) {
                $data[$terme] = $valeur;
            }
        }

        return $data;
    }

    /**
     * Les termes qu'un bail neuf reprend, chacun avec sa source ; `null` quand rien ne le porte.
     *
     * @return array<string, array{value: mixed, source: string}|null>
     */
    private function termes(Property $property, ?int $agencyId, Currency $devise): array
    {
        $currency = $devise->value;
        $prix = $this->prixDuBien($property, $devise);
        $charges = $this->memeDevise($property, $devise) && $property->monthly_charges !== null ? (float) $property->monthly_charges : null;
        $mensuel = CoutDEntree::sApplique($property->contract_type, $property->rent_period);
        $loyer = $mensuel ? $prix : null;
        $caution = $property->deposit_months;

        return [
            'monthly_rent' => $loyer === null ? null : $this->fromProperty($this->amount($loyer, $currency)),
            'sale_price' => $this->contractType($property) === ContractType::Sale && $prix !== null
                ? $this->fromProperty($this->amount($prix, $currency))
                : null,
            'monthly_charges' => $mensuel && $charges !== null
                ? $this->fromProperty($this->amount($charges, $currency))
                : null,
            'deposit_months' => $mensuel && $caution !== null ? $this->fromProperty((int) $caution) : null,
            'deposit_amount' => $loyer !== null && $caution !== null
                ? $this->fromProperty($this->amount($loyer * (int) $caution, $currency))
                : null,
            'payment_day' => ['value' => self::PAYMENT_DAY, 'source' => self::SOURCE_PLATFORM],
            // ADR-0176 (TCK-4103) — décision du porteur du 2027-01-02.
            'entry_month_billing' => ['value' => EntryMonthBilling::Prorated->value, 'source' => self::SOURCE_PLATFORM],
            'late_fee_percent' => $this->scoped('lease.late_fee_percent', $agencyId, $this->lateFeePercent($agencyId)),
            'late_fee_grace_days' => $this->scoped('lease.late_fee_grace_days', $agencyId, $this->lateFeeGraceDays($agencyId)),
            'early_termination_penalty_months' => $this->scoped(
                EarlyTerminationService::SETTING_KEY,
                $agencyId,
                // TCK-2842 — la borne du catalogue est celle du bail : la lecture, déjà ramenée dedans, suffit.
                $this->earlyTermination->resolvePenaltyMonths($agencyId),
            ),
            'rent_review_max_pct' => $this->scoped(
                RentReviewService::SETTING_KEY,
                $agencyId,
                $this->number($this->rentReview->resolveMaxPct($agencyId)),
            ),
            // TCK-2906 — le préavis de départ : aucun réglage ne le porte, le défaut est celui que
            // `EarlyTerminationService` exécute pour un bail sans valeur (source `platform`, comme le jour).
            'notice_period_days' => ['value' => EarlyTerminationService::DEFAULT_NOTICE_DAYS, 'source' => self::SOURCE_PLATFORM],
        ];
    }

    private function memeDevise(Property $property, Currency $devise): bool
    {
        return ($property->currency ?? $devise) === $devise;
    }

    /** Le prix de l'annonce, dans la devise du bail ; `null` dans une autre (TCK-3238). */
    private function prixDuBien(Property $property, Currency $devise): ?float
    {
        return $this->memeDevise($property, $devise) && $property->price !== null ? (float) $property->price : null;
    }

    /** Le taux de pénalité qu'un bail neuf reprend : la ligne de l'agence, sinon le catalogue. */
    public function lateFeePercent(?int $agencyId): float|int
    {
        // r6 — une ligne d'agence sans valeur valable n'est pas un réglage : le catalogue reprend la main.
        $value = ScopedSetting::numericAgencyValue('lease.late_fee_percent', $agencyId) ?? $this->platform->getValue('lease.late_fee_percent');

        return is_numeric($value)
            ? $this->number(EditablePlatformSettings::clamp('lease.late_fee_percent', (float) $value))
            : self::DEFAULT_LATE_FEE_PERCENT;
    }

    /** Les jours de grâce qu'un bail neuf reprend : la ligne de l'agence, sinon le catalogue. */
    public function lateFeeGraceDays(?int $agencyId): int
    {
        $value = ScopedSetting::numericAgencyValue('lease.late_fee_grace_days', $agencyId) ?? $this->platform->getValue('lease.late_fee_grace_days');

        return is_numeric($value)
            ? (int) EditablePlatformSettings::clamp('lease.late_fee_grace_days', (float) $value)
            : self::DEFAULT_LATE_FEE_GRACE_DAYS;
    }

    private function contractType(Property $property): ?ContractType
    {
        return $property->contract_type instanceof ContractType
            ? $property->contract_type
            : ContractType::tryFrom((string) $property->contract_type);
    }

    private function leaseType(Property $property): LeaseType
    {
        if ($this->contractType($property) === ContractType::Sale) {
            return LeaseType::Sale;
        }

        $type = $property->type instanceof PropertyType ? $property->type : PropertyType::tryFrom((string) $property->type);

        return in_array($type, self::COMMERCIAL_TYPES, true) ? LeaseType::CommercialRent : LeaseType::ResidentialRent;
    }

    /** @return array{value: mixed, source: string} */
    private function fromProperty(mixed $value): array
    {
        return ['value' => $value, 'source' => self::SOURCE_PROPERTY];
    }

    /**
     * La valeur résolue et sa source. r6, r1 de la vérification de 65d3142b6 — la source se juge par LA
     * règle de la valeur d'agence valable ({@see ScopedSetting::numericAgencyValue()}), celle-là même que
     * suivent les résolveurs : une ligne que le résolveur ignore (`{"value": 0}` sous le plancher du
     * catalogue) ne se dit pas « de l'agence ».
     *
     * @return array{value: mixed, source: string}
     */
    private function scoped(string $key, ?int $agencyId, mixed $value): array
    {
        return [
            'value' => $value,
            'source' => ScopedSetting::numericAgencyValue($key, $agencyId) !== null ? self::SOURCE_AGENCY : self::SOURCE_PLATFORM,
        ];
    }

    /** Un montant arrondi à l'unité de sa devise (principe n° 3 : aucune décimale en F CFA). */
    private function amount(float $value, string $currency): float|int
    {
        return $this->number(round($value, Currency::decimalPlacesOf($currency), PHP_ROUND_HALF_UP));
    }

    /** Un nombre entier se rend entier : `670000`, jamais `670000.0`. */
    private function number(float $value): float|int
    {
        return floor($value) === $value ? (int) $value : $value;
    }
}
