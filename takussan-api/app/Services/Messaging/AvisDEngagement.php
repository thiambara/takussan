<?php

namespace App\Services\Messaging;

use App\Domain\Notifications\NotificationCode;
use App\Domain\Notifications\NotificationTarget;
use App\Models\Commitment;
use App\Models\User;
use App\Policies\CommitmentPolicy;
use App\Services\Model\NotificationService;

/**
 * TCK-3755 (P321.08, ADR-0130 § 4 amendé) — un engagement qu'une PERSONNE reporte ou annule se dit à son bénéficiaire,
 * par cloche et e-mail, jamais à l'auteur du geste, et sans non-lu (l'événement du fil n'attend personne). La clôture de
 * l'objet n'appelle pas ce service : un même geste peut en annuler plusieurs.
 *
 * À appeler une fois l'écriture validée. Un bénéficiaire qui a quitté le fil n'est pas avisé : l'avis mène au fil, qu'il
 * ne lit plus.
 */
final class AvisDEngagement
{
    public function __construct(private readonly NotificationService $notifications) {}

    public function reporte(Commitment $engagement, User $acteur): void
    {
        $this->avertir($engagement, $acteur, NotificationCode::CommitmentRescheduled, ['due_at' => $engagement->due_at->toIso8601String()]);
    }

    public function annule(Commitment $engagement, User $acteur): void
    {
        $this->avertir($engagement, $acteur, NotificationCode::CommitmentCancelled);
    }

    /** @param array<string, string> $params */
    private function avertir(Commitment $engagement, User $acteur, NotificationCode $code, array $params = []): void
    {
        $beneficiaire = $engagement->beneficiary;
        if ($beneficiaire === null || $beneficiaire->is($acteur)
            || ! in_array((int) $beneficiaire->id, ConversationAccess::idsDesParticipantsActifs((int) $engagement->conversation_id), true)) {
            return;
        }

        // P374.06 (TCK-4074) — celui qui s'était engagé, ou l'agence : le bénéficiaire lit lequel.
        $auteur = match (true) {
            (int) $engagement->holder_id === (int) $acteur->id => [NotificationCode::AUTEUR => 'holder'],
            CommitmentPolicy::estPersonnel($acteur, $engagement) => [NotificationCode::AUTEUR => 'agency'],
            default => [],
        };

        $this->notifications->send(
            $beneficiaire,
            $code,
            ['title' => (string) $engagement->title] + $params + $auteur,
            NotificationTarget::of('conversation', (int) $engagement->conversation_id),
        );
    }
}
