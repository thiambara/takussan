<?php

namespace App\Jobs\Inventory;

use App\Domain\Notifications\NotificationCode;
use App\Models\Enums\InventoryStatus;
use App\Models\Inventory;
use App\Models\User;
use App\Services\Inventory\DestinatairesDeLEtatDesLieux;
use App\Services\Inventory\InventorySignatureService;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

/**
 * TCK-2913 (ADR-0098, amendement B) — à la seconde signature, le PDF de l'état des lieux part aux
 * deux parties : le compte du locataire du bail et le bailleur du bail, dédoublonnés.
 *
 * Mis en file par {@see InventorySignatureService::sign()} APRÈS la transaction : la réponse de la
 * signature n'attend rien.
 *
 * **Une fois par état des lieux.** L'envoi se réclame par `UPDATE … WHERE pdf_sent_at IS NULL` avant
 * le premier avis : rejouée (relance du worker, double mise en file), la tâche ne trouve plus rien à
 * réclamer et ne renvoie pas. Mieux vaut un envoi perdu — le PDF reste téléchargeable — que deux.
 *
 * **Un lien, pas une pièce jointe** (amendement B §4) : l'avis `inventory.signed_pdf_available`
 * (cloche + e-mail) ouvre la fiche de l'état des lieux, où le PDF — celui de l'empreinte figée à la
 * seconde signature — se télécharge sous la session. Aucun octet du PDF dans la charge de la file,
 * aucune donnée personnelle dans l'URL.
 *
 * **L'agence reçoit le même avis** (TCK-3533, amendement du 2026-12-24) : {@see DestinatairesDeLEtatDesLieux::agence()}.
 * Elle n'entre pas dans `pdf_sent_to` ni dans le journal, qui tracent l'envoi aux deux parties.
 */
final class SendSignedInventoryPdf implements ShouldQueue
{
    use Queueable;

    /** L'événement du journal de l'état des lieux (`admin.audit.events.inventory_pdf_sent`). */
    public const EVENT = 'inventory_pdf_sent';

    public function __construct(public readonly int $inventoryId) {}

    public function handle(): void
    {
        $inventory = Inventory::query()->with(['lease.tenant', 'lease.landlord'])->find($this->inventoryId);
        if ($inventory === null || $inventory->status !== InventoryStatus::Signed || $inventory->pdf_sent_at !== null) {
            return;
        }

        $recipients = DestinatairesDeLEtatDesLieux::parties($inventory);
        $ids = $recipients->map(static fn (User $user): int => (int) $user->id)->all();

        $claimed = Inventory::query()
            ->whereKey($inventory->getKey())
            ->whereNull('pdf_sent_at')
            ->update(['pdf_sent_at' => now(), 'pdf_sent_to' => json_encode($ids)]);
        if ($claimed !== 1) {
            return;
        }

        // TCK-3533 — l'agence ensuite ; une partie déjà avisée ne l'est pas deux fois.
        app(DestinatairesDeLEtatDesLieux::class)->avertir(
            $inventory,
            NotificationCode::InventorySignedPdfAvailable,
            $recipients->concat(DestinatairesDeLEtatDesLieux::agence($inventory))->unique('id'),
        );

        activity()
            ->performedOn($inventory)
            ->withProperties(['recipient_ids' => $ids])
            ->event(self::EVENT)
            ->log(self::EVENT);
    }
}
