<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * TCK-4050 (ADR-0159, points 7, 9 et 10) — complète les doublons déjà inscrits (`metadata.gateway_duplicate_payment[]`) : l'intégration
 * qui a encaissé et si elle est celle de la plateforme, la somme quand elle manque (celle du checkout, à défaut celle de la pièce), et
 * `whole` sur la pénalité payée seule, qui a son propre crédit. Rien d'autre ne change.
 *
 * `repris` nomme les clés ajoutées : `down()` ne retire qu'elles.
 */
return new class extends Migration
{
    private const TABLES = ['lease_payments' => 'amount', 'booking_payments' => 'amount', 'invoices' => 'total_amount'];

    public function up(): void
    {
        // Une intégration supprimée garde sa ligne (`deleted_at`) : elle a bien encaissé.
        $plateforme = DB::table('integrations')->whereNull('agency_id')->pluck('id')->map(fn ($id): int => (int) $id)->all();

        $this->reecrire(function (array $entree, array $meta, float $montant) use ($plateforme): array {
            if (array_key_exists('by_platform', $entree)) {
                return $entree;
            }

            $gateway = is_array($meta['gateway'] ?? null) ? $meta['gateway'] : [];
            $checkout = null;
            foreach (is_array($gateway['transactions'] ?? null) ? $gateway['transactions'] : [] as $essai) {
                if (is_array($essai) && ($essai['transaction_id'] ?? null) !== null && $essai['transaction_id'] === ($entree['transaction_id'] ?? null)) {
                    $checkout = $essai;
                }
            }
            $source = $checkout ?? $gateway;
            $integration = is_numeric($source['integration_id'] ?? null) ? (int) $source['integration_id'] : null;

            $neuf = ['integration_id' => $integration, 'by_platform' => $integration !== null && in_array($integration, $plateforme, true)];
            if (! is_numeric($entree['amount'] ?? null) && ! isset($entree['kind'])) {
                $neuf['amount'] = is_numeric($checkout['amount'] ?? null) ? (float) $checkout['amount'] : $montant;
            }
            if (($entree['kind'] ?? null) === 'late_fee' && ($checkout['subject'] ?? null) === 'late_fee') {
                $neuf['whole'] = true;
            }

            return [...$entree, ...$neuf, 'repris' => array_keys($neuf)];
        });
    }

    public function down(): void
    {
        $this->reecrire(static fn (array $entree): array => is_array($entree['repris'] ?? null)
            ? array_diff_key($entree, array_flip([...$entree['repris'], 'repris']))
            : $entree);
    }

    /** @param  Closure(array<string,mixed>, array<string,mixed>, float): array<string,mixed>  $regle */
    private function reecrire(Closure $regle): void
    {
        foreach (self::TABLES as $table => $montant) {
            DB::table($table)->whereRaw("jsonb_typeof(metadata->'gateway_duplicate_payment') = 'array'")->select(['id', 'metadata', "{$montant} as montant"])
                ->chunkById(500, function ($lignes) use ($table, $regle): void {
                    foreach ($lignes as $ligne) {
                        $meta = json_decode((string) $ligne->metadata, true);
                        $avant = $meta['gateway_duplicate_payment'];
                        $meta['gateway_duplicate_payment'] = array_map(fn ($e) => is_array($e) ? $regle($e, $meta, (float) $ligne->montant) : $e, $avant);
                        if ($meta['gateway_duplicate_payment'] !== $avant) {
                            DB::table($table)->where('id', $ligne->id)->update(['metadata' => json_encode($meta)]);
                        }
                    }
                });
        }
    }
};
