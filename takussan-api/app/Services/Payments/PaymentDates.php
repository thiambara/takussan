<?php

namespace App\Services\Payments;

use App\Models\IntegrationWebhookLog;
use App\Services\Payments\Dto\WebhookAuthority;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Throwable;

/**
 * La date d'un paiement en ligne et d'un remboursement (ADR-0039, amendement du 2026-12-25 ; P315.01, P315.05, P315.06).
 *
 * L'heure du fournisseur si elle tombe entre l'ouverture du paiement et maintenant ; sinon celle de la PREMIÈRE réception,
 * que le nouvel essai du fournisseur et le rejeu de la console lisent au journal des webhooks. L'heure de traitement ne
 * date rien : elle reste à part (`marked_paid_at` d'un loyer, {@see self::TRACE}).
 */
final class PaymentDates
{
    /**
     * La clé de `metadata` où l'heure du fournisseur reste lisible, une entrée par (transaction, sens). À la racine, et
     * non sous `gateway`, qu'une nouvelle initiation réécrit.
     */
    public const TRACE = 'gateway_dates';

    /**
     * L'instant qu'annonce un fournisseur, en ISO 8601 UTC ; `null` s'il est absent ou illisible. Une date sans heure, ou un
     * mot que Carbon interpréterait (`yesterday`), n'en est pas un. Sans fuseau, c'est l'UTC.
     */
    public static function providerInstant(mixed $raw): ?string
    {
        if (! is_string($raw) || preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/', $raw) !== 1) {
            return null;
        }
        try {
            return CarbonImmutable::parse($raw, 'UTC')->utc()->toIso8601String();
        } catch (Throwable) {
            return null;
        }
    }

    /**
     * L'heure du fournisseur telle qu'un pilote la joint à son événement : la clé manque quand il n'en donne pas.
     *
     * @return array{provider_at?: string}
     */
    public static function reported(?string $providerAt): array
    {
        return $providerAt !== null ? ['provider_at' => $providerAt] : [];
    }

    /**
     * @param  ?string  $providerAt  {@see self::providerInstant()}
     * @param  ?string  $openedAt  l'initiation du checkout ; inconnue, l'heure du fournisseur ne se vérifie pas
     */
    public static function effective(?string $providerAt, ?string $openedAt, CarbonInterface $firstReceivedAt): CarbonImmutable
    {
        if ($providerAt !== null && $openedAt !== null) {
            $at = CarbonImmutable::parse($providerAt);
            if ($at->gte(CarbonImmutable::parse($openedAt)) && $at->lte(now())) {
                return $at;
            }
        }

        return CarbonImmutable::instance($firstReceivedAt)->utc();
    }

    /**
     * La première réception AUTHENTIFIÉE de cet événement au journal, l'appel en cours compris ; maintenant s'il n'y en a pas
     * (vérification sans webhook). Bornée à l'autorité (ADR-0046) : l'identifiant d'une transaction ne vaut que chez elle.
     */
    public static function firstReceivedAt(string $provider, string $type, string $transactionId, ?WebhookAuthority $authority): CarbonImmutable
    {
        $first = IntegrationWebhookLog::query()
            ->where('external_id', mb_substr($transactionId, 0, 191))
            ->where('channel', IntegrationWebhookLog::CHANNEL_PAYMENT)
            ->where('provider', $provider)
            ->where('event_type', $type)
            ->whereNotNull('authenticated_at')
            ->where('agency_id', $authority?->agencyId)
            ->min('created_at');

        return $first !== null ? CarbonImmutable::parse($first, 'UTC') : CarbonImmutable::now();
    }

    /**
     * Garde l'heure du fournisseur, même écartée par ses bornes, et celle du traitement. La première écriture reste : une
     * livraison suivante ne fait que compléter une heure encore inconnue.
     *
     * @param  array<string,mixed>  $meta
     * @return array<string,mixed>
     */
    public static function trace(array $meta, string $type, ?string $transactionId, ?string $providerAt): array
    {
        $entries = is_array($meta[self::TRACE] ?? null) ? $meta[self::TRACE] : [];
        foreach ($entries as $i => $entry) {
            if (($entry['transaction_id'] ?? null) === $transactionId && ($entry['type'] ?? null) === $type) {
                $entries[$i]['provider_at'] = $entry['provider_at'] ?? $providerAt;
                $meta[self::TRACE] = $entries;

                return $meta;
            }
        }
        $entries[] = [
            'transaction_id' => $transactionId,
            'type' => $type,
            'provider_at' => $providerAt,
            'processed_at' => now()->toIso8601String(),
        ];
        $meta[self::TRACE] = $entries;

        return $meta;
    }
}
