<?php

namespace App\Services\Payments;

use Illuminate\Support\Carbon;

/**
 * TCK-608 — LA lecture des doublons d'encaissement d'un payable (`metadata.gateway_duplicate_payment`),
 * une fois, pour la page de retour (`PaymentGatewayController::verify`), la ressource d'une échéance et
 * le geste « Doublon remboursé ».
 *
 * Un doublon est un règlement qui a débité le payeur sans rien solder (échéance annulée, déjà réglée,
 * remboursée — V3, M-E, TCK-872), ou la part « pénalité » d'un règlement qui a soldé le loyer après que
 * la pénalité a été réglée à l'agence (`kind: late_fee`). Il est « à rembourser » tant que son entrée ne
 * porte pas `refunded_at` — posé par le webhook de remboursement du fournisseur (TCK-871), ou par le
 * geste du personnel ({@see self::markAllRefunded()}).
 *
 * Avant TCK-608, `refund_pending` n'était vrai que pour un doublon inscrit sous LA transaction que
 * `verify` interrogeait, et sur une réponse du fournisseur : deux checkouts (N2), intégration coupée (N3)
 * ou Lemon Squeezy (doublon inscrit sous l'id de commande, N4) le laissaient faux, et la page disait
 * « réessayez » à un locataire débité. Et il ne retombait jamais.
 */
final class DuplicatePayments
{
    public const KIND_LATE_FEE = 'late_fee';

    /** ADR-0160, point 5 — la seule part en trop d'un règlement qui a soldé la ligne. */
    public const KIND_EXCESS = 'excess';

    /** Les parts : le règlement a soldé son payable, une partie seulement est à rendre. */
    private const PARTS = [self::KIND_LATE_FEE, self::KIND_EXCESS];

    /** Un doublon du règlement lui-même (hors parts) attend son remboursement. */
    public static function refundPending(mixed $metadata): bool
    {
        foreach (self::entries($metadata) as $entry) {
            if (! self::estUnePart($entry) && ! isset($entry['refunded_at'])) {
                return true;
            }
        }

        return false;
    }

    /** La part pénalité encaissée deux fois attend son remboursement (« une part vous sera remboursée »). */
    public static function lateFeeRefundPending(mixed $metadata): bool
    {
        foreach (self::entries($metadata) as $entry) {
            if (($entry['kind'] ?? null) === self::KIND_LATE_FEE && ! isset($entry['refunded_at'])) {
                return true;
            }
        }

        return false;
    }

    /** ADR-0160, point 5 — la part en trop d'un règlement attend son remboursement. */
    public static function excessRefundPending(mixed $metadata): bool
    {
        foreach (self::entries($metadata) as $entry) {
            if (($entry['kind'] ?? null) === self::KIND_EXCESS && ! isset($entry['refunded_at'])) {
                return true;
            }
        }

        return false;
    }

    /** @param  array<string,mixed>  $entry */
    public static function estUnePart(array $entry): bool
    {
        return in_array($entry['kind'] ?? null, self::PARTS, true);
    }

    /**
     * ADR-0159, point 9 — ce qui reste à rendre d'une entrée : son montant moins la somme déjà rendue ; `null` si le montant
     * n'est pas connu.
     *
     * @param  array<string,mixed>  $entry
     */
    public static function resteARendre(array $entry): ?float
    {
        if (isset($entry['refunded_at'])) {
            return 0.0;
        }

        return is_numeric($entry['amount'] ?? null)
            ? max((float) $entry['amount'] - (float) ($entry['refunded_amount'] ?? 0), 0.0)
            : null;
    }

    /**
     * ADR-0159, point 7 — la plateforme a-t-elle encaissé ce doublon ? Lu sur l'entrée, écrit à l'inscription d'après l'intégration
     * de sa transaction. Une entrée sans la clé vaut encaissée par l'agence.
     *
     * @param  array<string,mixed>  $entry
     */
    public static function encaisseParLaPlateforme(array $entry): bool
    {
        return ($entry['by_platform'] ?? false) === true;
    }

    /**
     * ADR-0159, point 10 — la transaction ENTIÈRE est en double : elle a son propre crédit. Une part est arrivée dans le crédit du
     * règlement qui a soldé la ligne ; la pénalité payée seule, marquée `whole`, est une transaction entière.
     *
     * @param  array<string,mixed>  $entry
     */
    public static function estEntier(array $entry): bool
    {
        return ! self::estUnePart($entry) || ($entry['whole'] ?? false) === true;
    }

    /**
     * L'entrée à cet indice. Les entrées ne se retirent ni ne se déplacent : l'indice la désigne pour toujours.
     *
     * @return array<string,mixed>|null
     */
    public static function entree(mixed $metadata, int $indice): ?array
    {
        $entry = is_array($metadata) && is_array($metadata['gateway_duplicate_payment'] ?? null) ? ($metadata['gateway_duplicate_payment'][$indice] ?? null) : null;

        return is_array($entry) ? $entry : null;
    }

    /** La somme déjà rendue sur les doublons que cet encaisseur a reçus. */
    public static function totalRendu(mixed $metadata, bool $parLaPlateforme): float
    {
        return (float) array_sum(array_map(static fn (array $e): float => (float) ($e['refunded_amount'] ?? 0), self::entries($metadata, $parLaPlateforme)));
    }

    /**
     * ADR-0159, point 9 — le total qui reste à rendre sur ce payable, chez cet encaisseur ou chez les deux ; `null` si rien n'attend
     * ou si aucun montant n'est connu.
     */
    public static function totalARendre(mixed $metadata, ?bool $parLaPlateforme = null): ?float
    {
        $restes = array_filter(array_map(self::resteARendre(...), self::entries($metadata, $parLaPlateforme)), fn (?float $reste): bool => $reste !== null && $reste > 0);

        return $restes === [] ? null : array_sum($restes);
    }

    /**
     * ADR-0159, points 8 et 9 — impute une somme rendue aux doublons de CETTE transaction, dans la limite de ce qui leur reste à
     * rendre. Une entrée garde la somme rendue, et ne s'éteint qu'entière. `$rendu` à `null` (somme inconnue ou d'une autre
     * devise) : tout est rendu.
     *
     * @param  array<string,mixed>  $metadata
     * @return array{0: array<string,mixed>, 1: ?float, 2: float} la metadata, ce qui n'a pas été imputé, ce qui l'a été
     */
    public static function imputer(array $metadata, ?string $transactionId, ?float $rendu, \DateTimeInterface $at): array
    {
        $impute = 0.0;
        if ($transactionId === null || ! is_array($metadata['gateway_duplicate_payment'] ?? null)) {
            return [$metadata, $rendu, $impute];
        }

        foreach ($metadata['gateway_duplicate_payment'] as $i => $entry) {
            if (! is_array($entry) || ($entry['transaction_id'] ?? null) !== $transactionId || isset($entry['refunded_at'])) {
                continue;
            }
            $reste = self::resteARendre($entry);
            $part = $reste === null ? (float) $rendu : ($rendu === null ? $reste : min($rendu, $reste));
            if ($rendu !== null && $part <= 0) {
                continue;
            }
            if ($reste !== null || $rendu !== null) {
                $entry['refunded_amount'] = (float) ($entry['refunded_amount'] ?? 0) + $part;
            }
            if ($reste === null || $part >= $reste) {
                $entry['refunded_at'] = Carbon::instance($at)->toIso8601String();
            }
            $metadata['gateway_duplicate_payment'][$i] = $entry;
            $impute += $part;
            $rendu = $rendu === null ? null : $rendu - $part;
        }

        return [$metadata, $rendu, $impute];
    }

    /** Un doublon, de quelque nature, reste à rembourser : par cet encaisseur, ou par l'un des deux. */
    public static function anyRefundPending(mixed $metadata, ?bool $parLaPlateforme = null): bool
    {
        foreach (self::entries($metadata, $parLaPlateforme) as $entry) {
            if (! isset($entry['refunded_at'])) {
                return true;
            }
        }

        return false;
    }

    /** ADR-0159, point 7 — il ne reste que des doublons encaissés par la plateforme : l'agence n'a rien à rendre. */
    public static function resteALaPlateformeSeule(mixed $metadata): bool
    {
        return self::anyRefundPending($metadata, true) && ! self::anyRefundPending($metadata, false);
    }

    /** ADR-0159, point 12 — la part de pénalité que ce règlement a encaissée une seconde fois, rendue ou non. */
    public static function penaliteEnDouble(mixed $metadata, mixed $transactionId): float
    {
        $parts = array_filter(self::entries($metadata), static fn (array $e): bool => ($e['kind'] ?? null) === self::KIND_LATE_FEE && ($e['transaction_id'] ?? null) === $transactionId);

        return (float) array_sum(array_map(static fn (array $e): float => (float) ($e['amount'] ?? 0), $parts));
    }

    /** Ce que les remboursements reçus ont déjà rendu des doublons de CETTE transaction (TCK-4102). */
    public static function renduPour(mixed $metadata, ?string $transactionId): float
    {
        $siens = array_filter(self::entries($metadata), static fn (array $e): bool => $transactionId !== null && ($e['transaction_id'] ?? null) === $transactionId);

        return (float) array_sum(array_map(static fn (array $e): float => (float) ($e['refunded_amount'] ?? 0), $siens));
    }

    /** Un doublon de CETTE transaction est rendu en partie, et attend le reste. */
    public static function renduEnPartie(mixed $metadata, string $transactionId): bool
    {
        foreach (self::entries($metadata) as $entry) {
            if (($entry['transaction_id'] ?? null) === $transactionId && ! isset($entry['refunded_at']) && (float) ($entry['refunded_amount'] ?? 0) > 0) {
                return true;
            }
        }

        return false;
    }

    /** TCK-3742 — un doublon a existé, et tous sont rendus. */
    public static function rembourse(mixed $metadata): bool
    {
        return self::entries($metadata) !== [] && ! self::anyRefundPending($metadata);
    }

    /**
     * Pose `refunded_at` sur chaque doublon de CET encaisseur qui ne le porte pas, part pénalité comprise (le webhook du
     * fournisseur ne note que la transaction remboursée ; le geste manuel constate tout ce que l'encaisseur a
     * rendu). Rend la metadata réécrite et le nombre d'entrées marquées.
     *
     * @param  array<string,mixed>  $metadata
     * @return array{0: array<string,mixed>, 1: int}
     */
    public static function markAllRefunded(array $metadata, \DateTimeInterface $at, bool $parLaPlateforme = false): array
    {
        // Même forme que le webhook du fournisseur pose dans la metadata (ISO 8601, `+00:00`).
        $at = Carbon::instance($at)->toIso8601String();
        $marked = 0;
        if (! is_array($metadata['gateway_duplicate_payment'] ?? null)) {
            return [$metadata, 0];
        }

        foreach ($metadata['gateway_duplicate_payment'] as $i => $entry) {
            if (is_array($entry) && ! isset($entry['refunded_at']) && self::encaisseParLaPlateforme($entry) === $parLaPlateforme) {
                $metadata['gateway_duplicate_payment'][$i]['refunded_at'] = $at;
                if (is_numeric($entry['amount'] ?? null)) {
                    $metadata['gateway_duplicate_payment'][$i]['refunded_amount'] = (float) $entry['amount'];
                }
                $marked++;
            }
        }

        return [$metadata, $marked];
    }

    /** @return list<array<string,mixed>> */
    private static function entries(mixed $metadata, ?bool $parLaPlateforme = null): array
    {
        $duplicates = is_array($metadata) ? ($metadata['gateway_duplicate_payment'] ?? []) : [];

        return array_values(array_filter(is_array($duplicates) ? $duplicates : [], static fn (mixed $e): bool => is_array($e)
            && ($parLaPlateforme === null || self::encaisseParLaPlateforme($e) === $parLaPlateforme)));
    }
}
