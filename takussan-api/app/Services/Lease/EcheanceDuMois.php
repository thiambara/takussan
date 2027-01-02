<?php

namespace App\Services\Lease;

use App\Models\Enums\Currency;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\PaymentFrequency;
use App\Models\Enums\PaymentStatus;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Services\Model\ReferenceNumberGenerator;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;

/**
 * L'écriture d'une période de loyer : l'échéancier de l'activation (`LeaseService`) et sa prolongation
 * ({@see ProlongationDeLEcheancier}) passent par elle. L'appelant tient le verrou du bail, dans sa transaction.
 */
final class EcheanceDuMois
{
    public static function moisParPeriode(Lease $bail): int
    {
        return match ($bail->payment_frequency ?? PaymentFrequency::Monthly) {
            PaymentFrequency::Monthly => 1,
            PaymentFrequency::Quarterly => 3,
            PaymentFrequency::Yearly => 12,
        };
    }

    /**
     * P04.01 (TCK-667) — une échéance couvre tous les mois de sa période et les facture chacun : loyer mensuel × mois.
     *
     * @return int le nombre d'échéances de charges écrites (0 ou 1), à côté de celle du loyer
     */
    public static function ecrire(Lease $bail, CarbonInterface $dueLe, CarbonInterface $debutDePeriode, int $mois, float $loyer): int
    {
        return self::poser(
            $bail, $dueLe, $debutDePeriode, $debutDePeriode->copy()->addMonthsNoOverflow($mois - 1)->endOfMonth(),
            $loyer * $mois, (float) ($bail->monthly_charges ?? 0) * $mois,
        );
    }

    /** ADR-0176 — le mois d'entrée aux jours habités, loyer et charges arrondis à l'unité de la devise. */
    public static function ecrireLeMoisDEntree(Lease $bail, CarbonInterface $dueLe, float $loyer): int
    {
        $entree = CarbonImmutable::parse($bail->start_date);
        $part = self::partDuMoisDEntree($bail);
        $devise = $bail->currency ?? Currency::XOF;

        return self::poser(
            $bail, $dueLe, $entree, self::finDuMoisDEntree($bail),
            (float) Currency::roundAmount($loyer * $part, $devise),
            (float) Currency::roundAmount((float) ($bail->monthly_charges ?? 0) * $part, $devise),
        );
    }

    /** La part habitée du mois d'entrée, entre 0 et 1. */
    public static function partDuMoisDEntree(Lease $bail): float
    {
        $entree = CarbonImmutable::parse($bail->start_date);

        return (self::finDuMoisDEntree($bail)->day - $entree->day + 1) / $entree->daysInMonth;
    }

    private static function finDuMoisDEntree(Lease $bail): CarbonImmutable
    {
        $finDuMois = CarbonImmutable::parse($bail->start_date)->endOfMonth();

        return $bail->end_date === null ? $finDuMois : $finDuMois->min(CarbonImmutable::parse($bail->end_date));
    }

    /** @return int le nombre d'échéances de charges écrites (0 ou 1) */
    private static function poser(Lease $bail, CarbonInterface $dueLe, CarbonInterface $debut, CarbonInterface $fin, float $loyer, float $charges): int
    {
        $commun = [
            'lease_id' => $bail->id,
            'payer_id' => $bail->tenant_id,
            'currency' => $bail->currency?->value ?? 'XOF',
            'status' => PaymentStatus::Pending,
            'due_date' => $dueLe->toDateString(),
            'period_start' => $debut->toDateString(),
            'period_end' => $fin->toDateString(),
        ];

        LeasePayment::create($commun + [
            'reference_number' => ReferenceNumberGenerator::leasePayment(),
            'payment_type' => LeasePaymentType::Rent->value,
            'amount' => $loyer,
        ]);

        // TCK-2679 (ADR-0100 § 6) — les charges du contrat, appelées à côté du loyer : même
        // échéance, même période, charges mensuelles × mois. Aucune sans charges posées, ni
        // sur une période dont les charges sont déjà appelées.
        if ($charges <= 0 || self::chargesDejaAppelees($bail, $commun['period_start'])) {
            return 0;
        }
        LeasePayment::create($commun + [
            'reference_number' => ReferenceNumberGenerator::leasePayment(),
            'payment_type' => LeasePaymentType::Charges->value,
            'amount' => $charges,
        ]);

        return 1;
    }

    /**
     * TCK-2679 — une échéance de charges encore vivante (non annulée) commence déjà à cette période :
     * l'échéancier ne l'appelle pas une seconde fois (régénération après des loyers annulés un à un,
     * charges saisies à la main pour ce mois).
     */
    private static function chargesDejaAppelees(Lease $bail, string $debutDePeriode): bool
    {
        return $bail->payments()
            ->where('payment_type', LeasePaymentType::Charges->value)
            ->where('status', '!=', PaymentStatus::Cancelled->value)
            ->whereDate('period_start', $debutDePeriode)
            ->exists();
    }
}
