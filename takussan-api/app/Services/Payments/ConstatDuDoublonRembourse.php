<?php

namespace App\Services\Payments;

use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;

/**
 * TCK-3742 (P320.02) — « Doublon remboursé » d'un paiement de réservation ou d'une facture, comme TCK-608
 * pour un loyer : pose `refunded_at` sur chaque doublon non remboursé, sous le verrou de la ligne, et
 * journalise. Le geste CONSTATE un remboursement fait hors de la plateforme : ni somme, ni statut.
 */
final class ConstatDuDoublonRembourse
{
    /**
     * @template T of Model
     *
     * @param  T  $payable
     * @return T
     */
    public static function inscrire(Model $payable, ?User $auteur, ?string $note, string $refus): Model
    {
        return DB::transaction(function () use ($payable, $auteur, $note, $refus): Model {
            $ligne = $payable->newQuery()->whereKey($payable->getKey())->lockForUpdate()->firstOrFail();

            [$metadata, $marques] = DuplicatePayments::markAllRefunded(is_array($ligne->metadata) ? $ligne->metadata : [], now());
            abort_code_if($marques === 0, 409, $refus);

            $ligne->forceFill(['metadata' => $metadata])->save();

            activity(class_basename($ligne))
                ->causedBy($auteur)
                ->performedOn($ligne)
                ->withProperties(['marked' => $marques, 'note' => $note])
                ->event('duplicate_refunded')
                ->log('duplicate_refunded');

            return $ligne->refresh();
        });
    }
}
