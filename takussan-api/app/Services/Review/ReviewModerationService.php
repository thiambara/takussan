<?php

namespace App\Services\Review;

use App\Models\Enums\ReviewStatus;
use App\Models\Review;
use App\Models\User;
use Illuminate\Support\Facades\DB;

class ReviewModerationService
{
    /** Le code du motif de la décision en cours, recopié dans `metadata` (ADR-0043 §7). */
    private ?string $reasonCode = null;

    public function approve(Review $review, User $actor): Review
    {
        // TCK-3674 — un avis masqué ne revient que par {@see self::republish()} : une approbation autorisée sur un avis
        // en attente, puis jouée après un masquage, ne doit pas le republier.
        $this->refuseTransitionIf($review->status === ReviewStatus::Rejected, $review, ReviewStatus::Approved);
        $this->assertTransition($review, ReviewStatus::Approved);

        return $this->publish($review, $actor);
    }

    /**
     * TCK-3674 (P314.05, ADR-0043 amendé le 2026-12-25) — rendre public un avis masqué. La décision n'est offerte que par
     * la file de la console ; l'agence, juge et partie sur ses biens, ne reprend pas son propre masquage.
     */
    private function republish(Review $review, User $actor, ?string $reason): Review
    {
        $before = $review->status;
        $this->refuseTransitionIf($before !== ReviewStatus::Rejected, $review, ReviewStatus::Approved);

        $published = $this->publish($review, $actor);
        $this->journal($published, $actor, 'republish', $before, $reason, 'review.republished', 'Avis republié');

        return $published;
    }

    private function publish(Review $review, User $actor): Review
    {
        $review->update([
            'status' => ReviewStatus::Approved,
            'is_approved' => true,
            'approved_at' => now(),
            'approved_by_id' => $actor->id,
        ]);

        return $review->refresh();
    }

    public function reject(Review $review, User $actor, ?string $reason = null): Review
    {
        $this->assertTransition($review, ReviewStatus::Rejected);

        // TCK-3708 — motivé ou non, le masquage garde son auteur : c'est là que `Review::decideurId()` le lit.
        $review->update([
            'status' => ReviewStatus::Rejected,
            'is_approved' => false,
            'metadata' => $this->moderationMetadata($review, $actor, $reason),
        ]);

        return $review->refresh();
    }

    /**
     * TCK-2672 — publier un lot d'avis (au plus 100), TOUT OU RIEN : une transaction, les lignes
     * verrouillées dans l'ordre des identifiants, et TOUTES les vérifications avant la première
     * écriture — un identifiant inconnu ou retiré, un avis qui n'est plus en attente, ou que
     * l'acteur ne peut pas trancher (une autre agence, un avis sur l'agence ou un prestataire)
     * → 422 `review.batch_not_moderatable`, et aucun avis ne change. Chaque avis publié l'est par
     * {@see self::approve()}, comme une décision unitaire (recompte et « Nouvel avis » par
     * l'observateur), et reçoit SA ligne de journal `review.moderated`.
     *
     * @param  list<int>  $ids
     * @return list<int> les identifiants publiés
     */
    public function approveBatch(array $ids, User $actor): array
    {
        $ids = array_values(array_unique(array_map('intval', $ids)));

        return DB::transaction(function () use ($ids, $actor): array {
            $reviews = Review::query()->whereIn('id', $ids)->orderBy('id')->lockForUpdate()->get();
            $scope = app(ReviewModerationScope::class);

            $refused = $reviews->count() !== count($ids) || $reviews->contains(
                fn (Review $review) => $review->status !== ReviewStatus::Pending
                    || ! $scope->canModerate($actor, $review, 'approve'),
            );
            abort_code_if($refused, 422, 'review.batch_not_moderatable');

            return $reviews->map(function (Review $review) use ($actor, $ids): int {
                $this->approve($review, $actor);

                activity('Review')
                    ->performedOn($review)
                    ->causedBy($actor)
                    ->withProperties(['decision' => 'approve', 'batch' => true, 'batch_size' => count($ids)])
                    ->event('review.moderated')
                    ->log('Avis publié');

                return (int) $review->id;
            })->all();
        });
    }

    /**
     * TCK-597 — la décision se prend SOUS VERROU de la ligne, relue fraîche : deux modérateurs qui
     * tranchent le même avis en même temps ne lisent plus tous deux « en attente ». Le second
     * trouve l'état terminal et reçoit le 422 de transition.
     *
     * @return array{review: Review, deleted: bool}
     */
    public function moderate(Review $review, User $actor, string $decision, ?string $reason = null, ?string $reasonCode = null): array
    {
        return DB::transaction(function () use ($review, $actor, $decision, $reason, $reasonCode): array {
            $locked = Review::query()->whereKey($review->getKey())->lockForUpdate()->firstOrFail();
            $this->reasonCode = $reasonCode;

            try {
                return match ($decision) {
                    'approve' => ['review' => $this->approveOne($locked, $actor), 'deleted' => false],
                    'reject', 'hide' => ['review' => $this->hide($locked, $actor, $reason), 'deleted' => false],
                    'republish' => ['review' => $this->republish($locked, $actor, $reason), 'deleted' => false],
                    'delete', 'remove' => $this->remove($locked, $actor, $reason),
                    'ignore' => ['review' => $this->ignore($locked, $actor, $reason), 'deleted' => false],
                    default => abort_code(422, 'review.moderation_decision_invalid'),
                };
            } finally {
                $this->reasonCode = null;
            }
        });
    }

    /** TCK-3708 (P314.09) — publier un seul avis laisse sa ligne au journal, comme le publier par lot. */
    private function approveOne(Review $review, User $actor): Review
    {
        $before = $review->status;
        $published = $this->approve($review, $actor);
        $this->journal($published, $actor, 'approve', $before, null, 'review.published', 'Avis publié');

        return $published;
    }

    /** TCK-3674 (P314.05) — masquer laisse sa ligne au journal, comme supprimer : c'est elle que la plateforme relit. */
    private function hide(Review $review, User $actor, ?string $reason): Review
    {
        $before = $review->status;
        $hidden = $this->reject($review, $actor, $reason);
        $this->journal($hidden, $actor, 'hide', $before, $reason, 'review.hidden', 'Avis masqué');

        return $hidden;
    }

    /**
     * @return array{review: Review, deleted: true}
     */
    private function remove(Review $review, User $actor, ?string $reason): array
    {
        $this->assertTransition($review, ReviewStatus::Rejected);
        $before = $review->status;

        $review->update([
            'status' => ReviewStatus::Rejected,
            'is_approved' => false,
            'metadata' => $this->moderationMetadata($review, $actor, $reason),
        ]);
        $review->delete();
        $this->journal($review, $actor, 'delete', $before, $reason, 'review.removed', 'Avis supprimé');

        return ['review' => $review, 'deleted' => true];
    }

    private function ignore(Review $review, User $actor, ?string $reason): Review
    {
        $metadata = $review->metadata ?? [];
        $metadata['ignored_reports_by_id'] = $actor->id;
        $metadata['ignored_reports_at'] = now()->toISOString();
        $metadata['ignored_reason'] = $reason;
        $metadata['ignored_reason_code'] = $this->reasonCode;

        $review->update(['metadata' => $metadata]);
        $this->journal($review, $actor, 'ignore', $review->status, $reason, 'review.reports_ignored', 'Signalements d’un avis ignorés');

        return $review->refresh();
    }

    /**
     * TCK-2930 (ADR-0043, amendement du 2026-11-15) — supprimer un avis et en ignorer les
     * signalements sont ouverts à l'admin d'agence sur son périmètre : chaque geste, de l'agence
     * comme de la plateforme, laisse sa ligne au journal d'activité, avec le motif (code et texte)
     * et le statut de l'avis AVANT le geste. C'est le contrepoids du « juge et partie ».
     */
    private function journal(Review $review, User $actor, string $decision, ?ReviewStatus $before, ?string $reason, string $event, string $description): void
    {
        activity('Review')
            ->performedOn($review)
            ->causedBy($actor)
            ->withProperties([
                'decision' => $decision,
                'reason_code' => $this->reasonCode,
                'reason' => $reason,
                'status_before' => $before?->value,
                'agency_id' => $review->agency_id,
                'by_platform' => $actor->agitEnConsole(),
            ])
            ->event($event)
            ->log($description);
    }

    /**
     * @return array<string,mixed>
     */
    private function moderationMetadata(Review $review, User $actor, ?string $reason): array
    {
        $metadata = $review->metadata ?? [];
        $metadata['moderation_reason'] = $reason;
        $metadata['moderation_reason_code'] = $this->reasonCode;
        $metadata['moderated_by_id'] = $actor->id;
        $metadata['moderated_at'] = now()->toISOString();

        return $metadata;
    }

    private function assertTransition(Review $review, ReviewStatus $target): void
    {
        $current = $review->status ?? ReviewStatus::Pending;
        $this->refuseTransitionIf(! $current->canTransitionTo($target), $review, $target);
    }

    private function refuseTransitionIf(bool $refused, Review $review, ReviewStatus $target): void
    {
        $current = $review->status ?? ReviewStatus::Pending;
        abort_code_if(
            $refused,
            422,
            'review.status_transition_invalid',
            ['from' => $current->value, 'to' => $target->value]
        );
    }
}
