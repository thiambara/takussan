<?php

namespace App\Services\Booking;

use App\Models\Booking;
use App\Models\BookingPayment;
use App\Models\Enums\PaymentStatus;
use App\Models\Enums\TaskPriority;
use App\Models\Enums\TaskStatus;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Task;
use App\Models\User;
use App\Services\Membership\MembershipCapabilityResolver;
use App\Services\Payments\DuplicatePayments;
use App\Services\Payout\PayoutClawbacks;
use App\Services\Property\PrimaryPropertyContact;
use Illuminate\Support\Facades\DB;

/**
 * TCK-596 — la tâche « remboursement à traiter » d'une réservation fermée qui porte un acompte
 * encaissé. Une `Task` existante (`taskable` = la réservation, `metadata.kind = booking_refund`) :
 * aucune table neuve, et elle apparaît là où l'on traite déjà ses tâches.
 *
 * Aucun argent ne bouge ici : la tâche SIGNALE. Le geste reste `POST booking-payments/{id}/refund`,
 * et tout décaissement réel appartient à TCK-594.
 */
class BookingRefundTaskService
{
    public const KIND = 'booking_refund';

    public function __construct(
        private readonly BookingStakeholders $stakeholders,
        private readonly MembershipCapabilityResolver $membership,
    ) {}

    /**
     * Ouvre la tâche, une seule fois par réservation. Rien si aucun paiement n'est `paid`.
     *
     * Le point de sérialisation est la ligne de la réservation (piège PostgreSQL n° 2) : deux
     * fermetures concurrentes — un `cancel` et une expiration — ne créent pas deux tâches.
     */
    public function openFor(Booking $booking, ?int $authorId = null): ?Task
    {
        return DB::transaction(function () use ($booking, $authorId): ?Task {
            Booking::query()->whereKey($booking->getKey())->lockForUpdate()->first();

            $paidIds = $booking->payments()
                ->where('status', PaymentStatus::Paid->value)
                ->orderBy('id')
                ->pluck('id')
                ->map(static fn ($id): int => (int) $id)
                ->all();

            if ($paidIds === []) {
                return null;
            }

            $existing = $this->taskFor($booking);

            // Une part en trop (ADR-0160) a pu l'ouvrir et la clore pendant le séjour : la fermeture la rouvre.
            return $existing !== null ? $this->rouvrir($existing, $paidIds) : $this->ouvrir($booking, $paidIds, $authorId);
        });
    }

    /**
     * TCK-3742 (P320.02) — un paiement en ligne arrivé APRÈS la fermeture : rien n'est `paid`, la somme est
     * inscrite en doublon ({@see DuplicatePayments}). La même tâche la porte, rouverte si elle était close.
     */
    public function openForDuplicate(Booking $booking): ?Task
    {
        return DB::transaction(function () use ($booking): ?Task {
            Booking::query()->whereKey($booking->getKey())->lockForUpdate()->first();

            $ids = $this->encaissesARendre($booking);
            if ($ids === []) {
                return null;
            }

            $existing = $this->taskFor($booking);
            if ($existing === null) {
                return $this->ouvrir($booking, $ids, null);
            }

            return $this->rouvrir($existing, $ids);
        });
    }

    /** @param  list<int>  $ids */
    private function rouvrir(Task $task, array $ids): Task
    {
        $metadata = is_array($task->metadata) ? $task->metadata : [];
        $task->update([
            'status' => TaskStatus::Open,
            'completed_at' => null,
            'metadata' => [...$metadata, 'booking_payment_ids' => array_values(array_unique([...($metadata['booking_payment_ids'] ?? []), ...$ids]))],
        ]);

        return $task;
    }

    /** @return list<int> les paiements dont l'agence doit encore rendre un encaissement en double (ADR-0159, point 7) */
    private function encaissesARendre(Booking $booking): array
    {
        return $booking->payments()->whereNotNull('metadata')->orderBy('id')->get(['id', 'metadata'])
            ->filter(fn (BookingPayment $payment): bool => DuplicatePayments::anyRefundPending($payment->metadata, false))
            ->map(fn (BookingPayment $payment): int => (int) $payment->id)
            ->values()
            ->all();
    }

    /** @param  list<int>  $paymentIds */
    private function ouvrir(Booking $booking, array $paymentIds, ?int $authorId): Task
    {
        return Task::create([
            'title' => __('bookings.refund_task.title', ['reference' => $booking->reference_number ?? (string) $booking->id]),
            'taskable_type' => $booking->getMorphClass(),
            'taskable_id' => $booking->getKey(),
            'assigned_to_id' => $this->assigneeFor($booking)?->id,
            'created_by_id' => $this->createurInterne($booking, $authorId),
            'status' => TaskStatus::Open,
            'priority' => TaskPriority::High,
            'metadata' => ['kind' => self::KIND, 'booking_payment_ids' => $paymentIds, 'paid_out' => $this->paidOut($paymentIds)],
        ]);
    }

    /**
     * TCK-3006 (vérification adverse) — le créateur de la tâche est l'auteur de la fermeture, SAUF le
     * client de la réservation. La tâche est interne (elle porte les acomptes et les reversements du
     * bailleur) et `TachesLisibles::participe` admet son créateur : le client qui annulait la lisait,
     * et pouvait la cocher. La correction porte sur la tâche, pas sur la règle de lecture : retirer le
     * créateur de `participe` toucherait toutes les tâches personnelles. Le geste du client reste
     * tracé par la réservation et son journal.
     */
    private function createurInterne(Booking $booking, ?int $authorId): ?int
    {
        if ($authorId === null) {
            return null;
        }
        $client = $booking->customer()->value('user_id');

        return $client !== null && (int) $client === $authorId ? null : $authorId;
    }

    /**
     * TCK-2153 (P205.02 ; ADR-0039, amendement du 2026-10-24, point 5) — les acomptes déjà reversés
     * au bailleur, par id : la référence et la date du reversement. Les rembourser créera une
     * reprise sur son reversement suivant (TCK-2151) : l'agence le lit avant le geste.
     *
     * @param  list<int>  $paymentIds
     * @return array<int, array{payout_id: int, reference_number: string, processed_at: ?string}>
     */
    private function paidOut(array $paymentIds): array
    {
        $paidOut = [];
        foreach ($paymentIds as $id) {
            $payout = app(PayoutClawbacks::class)->paidOutPayout($id);
            if ($payout !== null) {
                $paidOut[$id] = [
                    'payout_id' => (int) $payout->id,
                    'reference_number' => $payout->reference_number,
                    'processed_at' => $payout->processed_at?->toIso8601String(),
                ];
            }
        }

        return $paidOut;
    }

    /**
     * Clôt la tâche (`done`) quand plus aucun paiement de la réservation n'est `paid` sans remboursement,
     * ni aucun encaissement en double à rendre (TCK-3742). ADR-0160, point 5 — sur une réservation qui tient, un
     * acompte payé est normal : seul le trop-perçu compte.
     */
    public function closeIfSettled(Booking $booking): void
    {
        // TCK-1214 (P76.02) — un acompte remboursé en partie reste `paid` : il est traité.
        if (($booking->closeSansAvoirEuLieu() && $booking->payments()->where('status', PaymentStatus::Paid->value)
            ->where(fn ($q) => $q->whereNull('refund_amount')->orWhere('refund_amount', 0))
            ->exists()) || $this->encaissesARendre($booking) !== []) {
            return;
        }

        $task = $this->taskFor($booking);
        if ($task === null || in_array($task->status, [TaskStatus::Done, TaskStatus::Cancelled], true)) {
            return;
        }

        $task->update(['status' => TaskStatus::Done, 'completed_at' => now()]);
    }

    public function taskFor(Booking $booking): ?Task
    {
        return Task::query()
            ->where('taskable_type', $booking->getMorphClass())
            ->where('taskable_id', $booking->getKey())
            ->where('metadata->kind', self::KIND)
            ->first();
    }

    /**
     * Option retenue par défaut (question non tranchée) : l'auteur de la réservation s'il est du
     * personnel ; sinon le premier collaborateur `manager` puis `agent` du bien ; sinon le
     * premier admin de l'agence ; sinon le créateur du bien s'il compte encore (bailleur, hôte sans
     * agence, ou personnel actif — TCK-1726).
     */
    public function assigneeFor(Booking $booking): ?User
    {
        $booking->loadMissing(['createdBy', 'property.owner']);
        $agencyId = $this->stakeholders->agencyId($booking);

        $author = $booking->createdBy;
        if ($author !== null && $agencyId !== null && $this->membership->isStaffAt($author, $agencyId)) {
            return $author;
        }

        $collaborator = $this->stakeholders->collaborateurs($booking, $agencyId)->first();
        if ($collaborator !== null) {
            return $collaborator;
        }

        if ($agencyId !== null) {
            $admin = AgencyAdminProfile::query()
                ->with('user')
                ->where('agency_id', $agencyId)
                ->active()
                ->orderBy('id')
                ->first()
                ?->user;
            if ($admin !== null) {
                return $admin;
            }
        }

        // TCK-1726 (P160.06) — le créateur du bien seulement s'il compte encore (TCK-1316) : bailleur,
        // ou personnel actif de l'agence du bien. L'agent suspendu ou parti n'hérite pas de la tâche.
        return $booking->property !== null ? PrimaryPropertyContact::createurDestinataire($booking->property) : null;
    }
}
