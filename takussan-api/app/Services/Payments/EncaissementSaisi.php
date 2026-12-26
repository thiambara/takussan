<?php

namespace App\Services\Payments;

use App\Models\BookingPayment;
use App\Models\Enums\PaymentStatus;
use App\Models\Enums\PayoutStatus;
use App\Models\Invoice;
use App\Models\LeasePayment;
use App\Models\Payout;
use App\Models\ReconciliationIgnoredPayment;
use App\Services\Pdf\PrintedIdentity;
use Illuminate\Support\Facades\DB;
use Spatie\Activitylog\Models\Activity;

/**
 * ADR-0158 — ce que les annulations d'un encaissement saisi à la main ont en commun : le reconnaître, retrouver qui l'a
 * saisi, savoir quel reversement le porte. Ce qu'un fournisseur de paiement a constaté passe toujours par lui (point 2).
 */
final class EncaissementSaisi
{
    /**
     * Un règlement en ligne note son checkout dans `gateway.settled_by`. Sans cette note, une ligne qui garde une
     * transaction du fournisseur est d'avant elle : on la tient pour réglée en ligne.
     */
    public static function aLaMain(LeasePayment|BookingPayment|Invoice $payment): bool
    {
        $gateway = is_array($payment->metadata['gateway'] ?? null) ? $payment->metadata['gateway'] : [];
        $par = $gateway['settled_by'] ?? null;

        return $par === PaymentGatewayService::SETTLED_MANUALLY || ($par === null && empty($gateway['transactions']));
    }

    /**
     * L'auteur de la saisie : celui que le journal donne au passage à « payé » (`$champ` y prend `$valeur`, ou se pose),
     * sinon `collector_id`, qui nommait avant P349.08 l'auteur de l'échéance et non celui du règlement.
     */
    public static function auteurId(LeasePayment|BookingPayment|Invoice $payment, string $champ = 'status', ?string $valeur = PaymentStatus::Paid->value): ?int
    {
        $auteur = Activity::query()
            ->where('subject_type', $payment->getMorphClass())
            ->where('subject_id', $payment->getKey())
            ->whereNotNull('causer_id')
            ->when($valeur !== null,
                fn ($q) => $q->where("properties->attributes->{$champ}", $valeur),
                fn ($q) => $q->whereNotNull("properties->attributes->{$champ}"))
            ->latest('id')
            ->value('causer_id')
            ?? ($champ === 'status' ? $payment->getAttribute('collector_id') : null);

        return $auteur !== null ? (int) $auteur : null;
    }

    /**
     * Le reversement qui garde cette pièce, sous verrou ; `null` si aucun, ou si le sien est annulé ou échoué.
     */
    public static function reversementPorteur(LeasePayment|BookingPayment $payment): ?Payout
    {
        [$pivot, $column] = $payment instanceof LeasePayment
            ? ['payout_lease_payment', 'lease_payment_id']
            : ['payout_booking_payment', 'booking_payment_id'];

        return self::reversement(DB::table($pivot)->where($column, $payment->getKey())->value('payout_id'));
    }

    public static function reversement(?int $id): ?Payout
    {
        return $id === null ? null : Payout::query()
            ->whereKey($id)
            ->whereIn('status', array_map(fn (PayoutStatus $s) => $s->value, PayoutStatus::holdingItems()))
            ->lockForUpdate()
            ->first();
    }

    /** La ligne peut attendre de nouveau un crédit de la banque : l'avoir ignorée valait pour l'encaissement annulé. */
    public static function neLIgnorePlus(LeasePayment|BookingPayment|Invoice $payment): void
    {
        ReconciliationIgnoredPayment::query()->where('payable_type', $payment::class)->where('payable_id', $payment->getKey())->delete();
    }

    /**
     * Les métadonnées d'une ligne qui n'est plus payée : ni montant versé, ni « réglé à la main », ni identités figées pour
     * la quittance, qui se figeront de nouveau au vrai règlement.
     *
     * @return array<string, mixed>
     */
    public static function metadonneesSansReglement(LeasePayment|BookingPayment|Invoice $payment): array
    {
        $metadata = is_array($payment->metadata) ? $payment->metadata : [];
        unset($metadata['paid_amount'], $metadata[PrintedIdentity::KEY], $metadata['gateway']['settled_by']);
        if (($metadata['gateway'] ?? null) === []) {
            unset($metadata['gateway']);
        }

        return $metadata;
    }
}
