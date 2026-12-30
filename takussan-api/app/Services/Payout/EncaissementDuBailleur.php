<?php

namespace App\Services\Payout;

use App\Models\Agency;
use App\Models\Booking;
use App\Models\BookingPayment;
use App\Models\Enums\BookingPaymentType;
use App\Models\Enums\Currency;
use App\Models\Enums\PaymentStatus;
use App\Models\Enums\PayoutStatus;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\Property;
use App\Models\User;
use App\Services\Property\BailleurDuBien;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * P351.01 (TCK-4051 ; ADR-0159, points 1 à 3) — une somme que le BAILLEUR a reçue lui-même : elle solde le payeur, l'agence
 * ne la détient pas et ne la reverse donc jamais. Sa commission reste due : une reprise ({@see PayoutClawbacks}) de son
 * montant, sans reversement d'origine, imputée au suivant.
 *
 * Les écritures vont toujours DANS la transaction qui pose ou retire le règlement.
 */
final class EncaissementDuBailleur
{
    /** Les parts d'une reprise de commission : la pièce, et la pénalité de retard de la même ligne. */
    public const PART_COMMISSION = 'commission';

    public const PART_LATE_FEE_COMMISSION = 'late_fee_commission';

    public function __construct(
        private readonly PayoutCalculator $calculator,
        private readonly PayoutClawbacks $clawbacks,
        private readonly PayoutCredits $credits,
    ) {}

    /**
     * L'auteur reçoit-il cette somme pour lui ? Le bailleur, sauf s'il est aussi du personnel de l'agence, qui saisit pour
     * elle. Sans agence, il n'y a rien à reverser : la question ne se pose pas.
     */
    public static function recuPar(?User $auteur, Lease|Booking $dossier): bool
    {
        return $dossier instanceof Lease
            ? BailleurDuBien::faceALAgence($auteur, $dossier)
            : BailleurDuBien::faceALAgence($auteur, Property::withTrashed()->find($dossier->property_id), $dossier->agency_id);
    }

    public function retenirLaCommission(LeasePayment|BookingPayment $payment, bool $penalite = false): void
    {
        $parties = $this->parties($payment);
        $ligne = $parties === null ? null : $this->ligne($payment, $parties['agency'], $penalite);
        if ($ligne === null || $ligne['commission'] <= 0) {
            return;
        }

        DB::table(PayoutClawbacks::TABLE)->insert([
            'agency_id' => $parties['agency']->id,
            'landlord_id' => $parties['landlord_id'],
            'refunded_payment_type' => $payment::class,
            'refunded_payment_id' => $payment->getKey(),
            'part' => $penalite ? self::PART_LATE_FEE_COMMISSION : self::PART_COMMISSION,
            'source_payout_id' => null,
            'refund_amount' => $ligne['amount'],
            'commission_rate' => $ligne['commission_rate'],
            'commission_amount' => $ligne['commission'],
            'amount' => $ligne['commission'],
            'currency' => $ligne['currency'],
            'refunded_at' => $ligne['paid_at'] ?? now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    /**
     * L'encaissement annulé, ou rendu en partie : la commission retombe à celle de ce qui reste reçu. La part déjà retenue
     * est rendue au reversement suivant si `$rendre`.
     */
    public function ajusterLaCommission(LeasePayment|BookingPayment $payment, bool $penalite = false, bool $annule = false, bool $rendre = true): void
    {
        $parties = $this->parties($payment);
        if ($parties === null) {
            return;
        }
        $ligne = $annule ? null : $this->ligne($payment, $parties['agency'], $penalite);
        $due = (float) ($ligne['commission'] ?? 0);

        $reprises = DB::table(PayoutClawbacks::TABLE)
            ->where('refunded_payment_type', $payment::class)
            ->where('refunded_payment_id', $payment->getKey())
            ->where('part', $penalite ? self::PART_LATE_FEE_COMMISSION : self::PART_COMMISSION)
            ->orderBy('id')->lockForUpdate()->get();
        foreach ($reprises as $reprise) {
            $retenu = (float) $this->clawbacks->heldImputations(PayoutStatus::holdingItems())
                ->where(PayoutClawbacks::IMPUTATIONS.'.payout_clawback_id', $reprise->id)
                ->sum(PayoutClawbacks::IMPUTATIONS.'.amount');
            if ($rendre) {
                $dejaRendu = (float) DB::table(PayoutCredits::TABLE)->where('payout_clawback_id', $reprise->id)->sum('amount');
                $this->credits->record(
                    $payment, (int) $reprise->agency_id, (int) $reprise->landlord_id, PayoutCredits::PART_COMMISSION,
                    // Soldée à la main, elle a été payée autrement : ce règlement se rend comme une retenue.
                    $retenu + (float) ($reprise->settled_amount ?? 0) - $due - $dejaRendu, Currency::from($reprise->currency), now(), (int) $reprise->id,
                );
            }
            // Soldée à la main : close, elle garde son montant.
            if ($reprise->settled_at !== null) {
                continue;
            }
            $reste = max(min((float) $reprise->amount, $due), $retenu);
            if ($reste <= 0) {
                DB::table(PayoutClawbacks::TABLE)->where('id', $reprise->id)->delete();

                continue;
            }
            DB::table(PayoutClawbacks::TABLE)->where('id', $reprise->id)->update([
                'refund_amount' => $ligne['amount'] ?? $reprise->refund_amount,
                'commission_amount' => $reste, 'amount' => $reste, 'updated_at' => now(),
            ]);
        }
    }

    /**
     * P362.02 (ADR-0174, point 6) — la vente se conclut (son bien passe « Vendu »), ou cesse de l'être. Ce que le vendeur a reçu
     * lui-même doit alors la commission du contrat, ou ne la doit plus. Une commission déjà retenue ne se retient pas deux fois.
     */
    public function suivreLaVente(Lease $vente): void
    {
        $conclue = Lease::withTrashed()->ventesConclues()->whereKey($vente->getKey())->exists();
        $pieces = LeasePayment::query()->where('lease_id', $vente->getKey())
            ->whereIn('payment_type', array_column(PayoutCalculator::SALE_TYPES, 'value'))
            ->where('status', PaymentStatus::Paid->value)->where('received_by_landlord', true)
            ->orderBy('id')->lockForUpdate()->get();
        foreach ($pieces as $piece) {
            if (! $conclue) {
                $this->ajusterLaCommission($piece, annule: true);

                continue;
            }
            $reprises = DB::table(PayoutClawbacks::TABLE)->where('refunded_payment_type', LeasePayment::class)
                ->where('refunded_payment_id', $piece->id)->where('part', self::PART_COMMISSION)->pluck('amount', 'id');
            $rendu = (float) DB::table(PayoutCredits::TABLE)->whereIn('payout_clawback_id', $reprises->keys())->sum('amount');
            if ((float) $reprises->sum() - $rendu <= 0) {
                $this->retenirLaCommission($piece);
            }
        }
    }

    /**
     * TCK-4090 (ADR-0159, point 4 ; ADR-0174, point 6) — l'agence a rendu, en entier, une somme que le bailleur avait reçue en
     * partie : elle lui reprend ce qu'elle ne détenait pas. La part retenue compte comme rendue : elle lui revient par sa facture.
     */
    public function cautionRendueParLAgence(Lease $lease, float $renduEtRetenu, CarbonInterface $at): void
    {
        $chezLui = $lease->partsDeCautionEncaissees()->where('received_by_landlord', true)->orderBy('id')->get();
        if ($lease->agency_id === null || $lease->landlord_id === null || $chezLui->isEmpty()) {
            return;
        }
        $dejaRepris = DB::table(PayoutClawbacks::TABLE)
            ->where('refunded_payment_type', LeasePayment::class)->whereIn('refunded_payment_id', $chezLui->modelKeys())
            ->where('part', PayoutClawbacks::PART_PAYMENT)->whereNull('source_payout_id')->exists();
        $detenuParLAgence = $lease->collectedDeposit() - (float) $chezLui->sum('amount');
        $aReprendre = $dejaRepris ? 0.0 : round($renduEtRetenu - $detenuParLAgence, 2);
        foreach ($chezLui as $part) {
            $prise = min($aReprendre, (float) $part->amount);
            if ($prise <= 0) {
                return;
            }
            $devise = $part->currency instanceof Currency ? $part->currency : Currency::default();
            $this->clawbacks->recordInFull($part, (int) $lease->agency_id, (int) $lease->landlord_id, $prise, $devise, $at);
            $aReprendre = round($aReprendre - $prise, 2);
        }
    }

    /**
     * P351.03 (ADR-0159, point 5) — le remboursement d'un acompte, une fois écrit sur sa ligne, quand le bailleur l'a rendu
     * lui-même ou l'avait reçu. Rendu par lui : l'agence lui doit ce qu'elle en a gardé, tout ou sa seule commission selon que
     * l'acompte lui était reversé ou non, rien s'il l'avait reçu. Reçu par lui et rendu par l'agence : elle le lui reprend.
     */
    public function acompteRendu(BookingPayment $payment, float $montant, bool $parLeBailleur): void
    {
        $parties = $this->parties($payment);
        if ($parties === null || $montant <= 0) {
            return;
        }
        $devise = $payment->currency instanceof Currency ? $payment->currency : Currency::default();

        if ($payment->received_by_landlord) {
            // Des frais qu'il avait dus à l'agence et qu'il a rendus lui-même au client : elle les lui rend.
            $this->ajusterLaCommission($payment, rendre: ! $parLeBailleur || $payment->payment_type === BookingPaymentType::Fee);
            if (! $parLeBailleur) {
                $this->clawbacks->recordInFull($payment, (int) $parties['agency']->id, $parties['landlord_id'], $montant, $devise, now());
            }

            return;
        }

        $taux = $this->clawbacks->paidOutPayout((int) $payment->getKey()) === null ? null
            : (float) (DB::table('payout_booking_payment')->where('booking_payment_id', $payment->getKey())->value('commission_rate') ?? $payment->agency_commission_rate_at_payment ?? 0);
        $this->credits->record(
            $payment, (int) $parties['agency']->id, $parties['landlord_id'],
            $taux === null ? PayoutCredits::PART_BOOKING_REFUND : PayoutCredits::PART_COMMISSION,
            $taux === null ? $montant : $montant * $taux / 100,
            $devise, now(),
        );
    }

    /**
     * Les sommes reçues par ces bailleurs dans la période, hors du brut : le relevé les dit « reçu par vous », la
     * préparation « reçu par le bailleur ».
     *
     * @return list<array<string, mixed>>
     */
    public function lignes(Agency $agency, int $landlordId, CarbonInterface $from, CarbonInterface $to): array
    {
        $perimetre = [(int) $agency->id, $landlordId, $from, $to, false];
        $calculs = $this->calculator->computeByCurrency(
            $agency,
            $this->calculator->leasePayments(...$perimetre, recuesParLeBailleur: true)->get(),
            $this->calculator->bookingPayments(...$perimetre, recuesParLeBailleur: true)->get(),
            collect(),
            [],
            $this->calculator->lateFees(...$perimetre, recuesParLeBailleur: true)->get(),
        );

        $lignes = [];
        foreach ($calculs as $devise => $calcul) {
            foreach (['lease_payments' => 'lease_payment', 'booking_payments' => 'booking_payment', 'late_fees' => 'late_fee'] as $jeu => $genre) {
                foreach ($calcul['lines'][$jeu] as $ligne) {
                    $lignes[] = [
                        'kind' => $genre,
                        'id' => (int) $ligne['id'],
                        'payment_type' => $ligne['payment_type'],
                        'reference_number' => $ligne['reference_number'] ?? null,
                        'property_id' => $ligne['property_id'],
                        'paid_at' => $ligne['paid_at'],
                        'amount' => (float) $ligne['amount'],
                        'commission_rate' => (float) $ligne['commission_rate'],
                        'commission' => (float) $ligne['commission'],
                        'currency' => $devise,
                    ];
                }
            }
        }

        return collect($lignes)->sortBy('paid_at')->values()->all();
    }

    /** @return array{agency: Agency, landlord_id: int}|null */
    public function parties(LeasePayment|BookingPayment $payment): ?array
    {
        if ($payment instanceof LeasePayment) {
            $lease = Lease::withTrashed()->find($payment->lease_id, ['id', 'agency_id', 'landlord_id']);
            [$agencyId, $landlordId] = [$lease?->agency_id, $lease?->landlord_id];
        } else {
            $booking = Booking::withTrashed()->find($payment->booking_id, ['id', 'agency_id', 'property_id']);
            $bien = $booking === null ? null : Property::withTrashed()->find($booking->property_id, ['id', 'agency_id', 'user_id']);
            [$agencyId, $landlordId] = [$booking->agency_id ?? $bien?->agency_id, $bien?->user_id];
        }
        $agency = $agencyId === null ? null : Agency::withTrashed()->find($agencyId);

        return $agency === null || $landlordId === null ? null : ['agency' => $agency, 'landlord_id' => (int) $landlordId];
    }

    /**
     * La pièce lue par LE calcul du reversement : mêmes taux, même arrondi. Les frais d'un séjour sont à l'agence (P351.03) :
     * reçus par le bailleur, il les lui doit en entier. Une caution et un paiement « autre » ne portent rien.
     *
     * @return array<string, mixed>|null
     */
    private function ligne(LeasePayment|BookingPayment $payment, Agency $agency, bool $penalite): ?array
    {
        if ($payment instanceof BookingPayment && $payment->payment_type === BookingPaymentType::Fee) {
            $reste = max(0.0, (float) $payment->amount - (float) ($payment->refund_amount ?? 0));

            return ['amount' => $reste, 'commission_rate' => 100.0, 'commission' => $reste, 'paid_at' => $payment->paid_at, 'currency' => PayoutCalculator::currencyCodeOf($payment->currency, $agency)];
        }
        $reversable = $payment instanceof LeasePayment
            ? LeasePayment::query()->whereKey($payment->getKey())->where(fn (Builder $q) => $this->calculator->whereReversable($q))->exists()
            : in_array($payment->payment_type, PayoutCalculator::BOOKING_TYPES, true);
        if (! $reversable) {
            return null;
        }
        /** @var LeasePayment|BookingPayment $lue */
        $lue = $payment->newQuery()->with($payment instanceof LeasePayment ? 'lease' : 'booking')->findOrFail($payment->getKey());
        $vide = new Collection;
        $calculs = $this->calculator->computeByCurrency(
            $agency,
            $lue instanceof LeasePayment && ! $penalite ? collect([$lue]) : $vide,
            $lue instanceof BookingPayment ? collect([$lue]) : $vide,
            $vide,
            [],
            $lue instanceof LeasePayment && $penalite ? collect([$lue]) : $vide,
        );
        foreach ($calculs as $devise => $calcul) {
            foreach (['lease_payments', 'booking_payments', 'late_fees'] as $jeu) {
                foreach ($calcul['lines'][$jeu] as $ligne) {
                    return $ligne + ['currency' => $devise];
                }
            }
        }

        return null;
    }
}
