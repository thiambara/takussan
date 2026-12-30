<?php

namespace App\Services\Property;

use App\Domain\Notifications\NotificationCode;
use App\Domain\Notifications\NotificationTarget;
use App\Models\DuplicateSuspicion;
use App\Models\Enums\Capability;
use App\Models\Enums\PropertyStatus;
use App\Models\Enums\PropertyVisibility;
use App\Models\ModerationClaim; // TCK-3053
use App\Models\Property;
use App\Models\PropertyReport;
use App\Models\User;
use App\Notifications\PropertyApprovedNotification;
use App\Notifications\PropertyRejectedNotification;
use App\Services\Admin\UnifiedModerationService; // TCK-3053
use App\Services\Membership\AdminsDeLAgence;
use App\Services\Model\NotificationService;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

class PropertyModerationService
{
    public function __construct(private readonly NotificationService $notifications) {}

    /**
     * Approve a property: transition to `available`, record approver + timestamp,
     * emit an activity log entry, notify the property owner.
     *
     * TCK-597 (ADR-0043 §4, §5) — l'approbation est la décision que la modération attend : elle
     * passe outre la modération d'agence par {@see Property::withoutModerationGate()}, son seul
     * appelant. Sur un bien VERROUILLÉ par la plateforme, seul un super-admin approuve, et son
     * approbation lève le verrou ; un admin d'agence reçoit 403 (la policy le refuse déjà, ce
     * service le redit pour tout autre appelant).
     */
    public function approve(Property $property, User $admin): Property
    {
        abort_code_if(
            $property->isUnderPlatformHold() && ! $admin->agitEnConsole(),
            403,
            'moderation.platform_hold'
        );
        abort_code_unless(
            $property->status === PropertyStatus::PendingReview,
            422,
            'property.not_pending_moderation'
        );

        Property::withoutModerationGate(fn () => DB::transaction(function () use ($property, $admin) {
            $property->forceFill([
                'status' => PropertyStatus::Available,
                'approved_at' => now(),
                'approved_by_user_id' => $admin->id,
                'rejected_at' => null,
                'rejected_by_user_id' => null,
                'rejection_reason' => null,
                'rejection_reason_code' => null,
                'platform_hold_at' => null,
                'platform_hold_by_id' => null,
                'platform_hold_reason' => null,
                ...($this->premiereMiseEnLigne($property) ? ['published_at' => now()] : []),
            ])->save();

            activity('Property')
                ->performedOn($property)
                ->causedBy($admin)
                ->withProperties(['old_status' => 'pending_review', 'new_status' => 'available'])
                ->event('property.approved')
                ->log('Bien approuvé');
        }));

        // TCK-3357 (P279.01, P279.02) — approuver n'est pas publier : un bien privé, ou dont le verrou vient
        // d'être levé (ADR-0043 § 4), reste hors ligne. L'avis et la réponse (`is_online`) le disent.
        $online = $property->isOnline();
        $owner = $property->owner;
        if ($owner) {
            // P357.01 — hors ligne, l'avis ne demande de publier qu'à qui le peut (`PropertyPolicy::publish`).
            $peutPublier = $property->agency === null || $owner->canActAt(Capability::PropertiesPublish, $property->agency);
            $owner->notify(new PropertyApprovedNotification($property, $online, $peutPublier));
        }

        $property->refresh();
        $property->markOnline($online);

        return $property;
    }

    /**
     * TCK-3359 (P279.05, ADR-0050 amendé) — l'approbation met-elle en ligne, pour la première fois, un bien déjà
     * daté ? `publish` a daté l'envoi en file : gardée, cette date tenait le bien hors des alertes parties entre-temps.
     * Seul le statut le retient, et il n'a jamais quitté le public : une retouche réapprouvée ne rajeunit pas.
     */
    private function premiereMiseEnLigne(Property $property): bool
    {
        return $property->left_public_at === null
            && $property->offlineReasons() === ['status_'.PropertyStatus::PendingReview->value];
    }

    /**
     * Reject a property: transition to `rejected`, record rejecter + reason +
     * timestamp, emit an activity log entry, notify the property owner.
     */
    /** TCK-2672 — `$reasonCode` : le motif codé d'une demande de correction (`RejectPropertyRequest::REASON_CODES`). */
    public function reject(Property $property, User $admin, string $rejectionReason, ?string $reasonCode = null): Property
    {
        abort_code_unless(
            $property->status === PropertyStatus::PendingReview,
            422,
            'property.not_pending_moderation'
        );

        DB::transaction(function () use ($property, $admin, $rejectionReason, $reasonCode) {
            $property->update([
                'status' => PropertyStatus::Rejected,
                'rejected_at' => now(),
                'rejected_by_user_id' => $admin->id,
                'rejection_reason' => $rejectionReason,
                'rejection_reason_code' => $reasonCode,
                'approved_at' => null,
                'approved_by_user_id' => null,
            ]);

            activity('Property')
                ->performedOn($property)
                ->causedBy($admin)
                ->withProperties([
                    'old_status' => 'pending_review',
                    'new_status' => 'rejected',
                    'rejection_reason' => $rejectionReason,
                    'rejection_reason_code' => $reasonCode,
                ])
                ->event('property.rejected')
                ->log('Bien refusé');
        });

        $owner = $property->owner;
        if ($owner) {
            $owner->notify(new PropertyRejectedNotification($property, $rejectionReason));
        }

        return $property->refresh();
    }

    /**
     * Resubmit a rejected property for review: transition back to `pending_review`,
     * clear rejection fields, reset submitted_at, emit an activity log entry.
     */
    public function resubmit(Property $property, User $actor): Property
    {
        abort_code_unless(
            $property->status === PropertyStatus::Rejected,
            422,
            'property.resubmit_not_rejected'
        );

        DB::transaction(function () use ($property, $actor) {
            $property->update([
                'status' => PropertyStatus::PendingReview,
                'submitted_at' => now(),
                'rejection_reason' => null,
                'rejection_reason_code' => null,
                'rejected_at' => null,
                'rejected_by_user_id' => null,
            ]);

            activity('Property')
                ->performedOn($property)
                ->causedBy($actor)
                ->withProperties(['old_status' => 'rejected', 'new_status' => 'pending_review'])
                ->event('property.resubmitted')
                ->log('Bien resoumis pour modération');
        });

        return $property->refresh();
    }

    /**
     * TCK-597 (ADR-0043 §4) — trancher un signalement AGIT sur l'annonce.
     *
     *  - `hide`   : `rejected` + `private` + `published_at` effacé + verrou plateforme ;
     *  - `remove` : verrou plateforme, puis suppression douce ;
     *  - `reject` : classé sans suite, le bien est inchangé.
     *
     * Pour `hide` et `remove`, TOUS les signalements ouverts du bien sont clos avec la même
     * décision : le bien a quitté le site, ils n'ont plus rien à demander. Le publieur est notifié
     * avec le motif ; chaque signalant CONNECTÉ apprend l'issue (un anonyme n'a pas d'adresse).
     *
     * Avant : la méthode posait `resolved_at` et rien d'autre — l'annonce restait publiée et
     * indexée quelle que soit la décision.
     */
    public function resolveReport(PropertyReport $report, User $admin, string $decision, ?string $reason, ?string $reasonCode = null): PropertyReport
    {
        $motif = $reason !== null && $reason !== '' ? $reason : $reasonCode;

        /** @var Collection<int, PropertyReport> $closed */
        [$property, $closed] = DB::transaction(function () use ($report, $admin, $decision, $reason, $reasonCode, $motif) {
            $property = Property::withTrashed()->whereKey($report->property_id)->lockForUpdate()->firstOrFail();

            if (in_array($decision, ['hide', 'remove'], true)) {
                $this->hold($property, $admin, $motif, $reasonCode);

                if ($decision === 'remove') {
                    $property->delete();
                }

                // TCK-3050 — une décision vaut pour l'OBJET : les soupçons de doublon du bien
                // tombent avec ses signalements.
                [$reports, $suspicions] = $this->closeOpenSources($property, $admin, $decision, $reasonCode);
            } else {
                $reports = PropertyReport::query()->whereKey($report->getKey())->lockForUpdate()->get();
                $suspicions = collect();
                $this->closeReports($reports, $admin, $decision, $reasonCode);
            }

            activity('Property')
                ->performedOn($property)
                ->causedBy($admin)
                ->withProperties([
                    'property_report_id' => $report->id,
                    'closed_report_ids' => $reports->pluck('id')->all(),
                    'closed_suspicion_ids' => $suspicions->pluck('id')->all(),
                    'decision' => $decision,
                    'reason' => $reason,
                    'reason_code' => $reasonCode,
                ])
                ->event('property.report_resolved')
                ->log('property.report_resolved');

            return [$property, $reports];
        });

        $this->notifyOutcome($property, $closed, $decision, $reasonCode);

        return $report->refresh();
    }

    /**
     * TCK-597 (ADR-0054 §5) — trancher une suspicion de doublon : `hide` masque le bien soupçonné
     * sous verrou plateforme (comme un signalement), `reject` la classe. Le bien recopié n'est
     * jamais touché.
     */
    public function resolveDuplicate(DuplicateSuspicion $suspicion, User $admin, string $decision, ?string $reason, ?string $reasonCode = null): Property
    {
        $motif = $reason !== null && $reason !== '' ? $reason : $reasonCode;

        /** @var Collection<int, PropertyReport> $closedReports */
        [$property, $closedReports] = DB::transaction(function () use ($suspicion, $admin, $decision, $reason, $reasonCode, $motif) {
            $property = Property::withTrashed()->whereKey($suspicion->property_id)->lockForUpdate()->firstOrFail();

            if ($decision === 'hide') {
                $this->hold($property, $admin, $motif, $reasonCode);

                // TCK-3050 — masquer le bien ferme TOUTES ses sources ouvertes : les autres soupçons
                // et les signalements. « Pas un doublon » (`reject`) ne ferme que la paire décidée :
                // un autre original peut être un vrai doublon.
                [$reports, $suspicions] = $this->closeOpenSources($property, $admin, $decision, $reasonCode);
            } else {
                $reports = collect();
                $suspicions = DuplicateSuspicion::query()->whereKey($suspicion->getKey())->lockForUpdate()->get();
                $this->closeSuspicions($suspicions, $admin, $decision, $reasonCode);
            }

            activity('Property')
                ->performedOn($property)
                ->causedBy($admin)
                ->withProperties([
                    'duplicate_suspicion_id' => $suspicion->id,
                    'closed_report_ids' => $reports->pluck('id')->all(),
                    'closed_suspicion_ids' => $suspicions->pluck('id')->all(),
                    'decision' => $decision,
                    'reason' => $reason,
                    'reason_code' => $reasonCode,
                ])
                ->event('property.duplicate_resolved')
                ->log('property.duplicate_resolved');

            return [$property, $reports];
        });

        if ($decision === 'hide') {
            $this->notifyOutcome($property, $closedReports, 'hide', $reasonCode);
        }

        return $property;
    }

    /**
     * TCK-3053 (décision 3a) — « Retirer du site… » depuis le catalogue de la console : le MÊME retrait que `hide` /
     * `remove` de la modération, sans élément de file. Verrou plateforme par {@see hold()}, suppression douce pour
     * `remove`, fermeture de TOUTES les sources ouvertes du bien ({@see closeOpenSources()}, TCK-3050) et de leurs
     * prises, journal, puis la notification de l'agence par {@see notifyOutcome()}. Un bien déjà verrouillé : 409
     * `moderation.platform_hold_exists`, jugé sous le verrou de la ligne.
     */
    public function withdraw(Property $property, User $admin, string $decision, string $reasonCode, ?string $reason): Property
    {
        abort_code_unless(in_array($decision, ['hide', 'remove'], true), 422, 'moderation.decision_invalid_for_type');
        $motif = $reason !== null && $reason !== '' ? $reason : $reasonCode;

        /** @var Collection<int, PropertyReport> $closed */
        [$property, $closed] = DB::transaction(function () use ($property, $admin, $decision, $reason, $reasonCode, $motif) {
            $locked = Property::query()->whereKey($property->getKey())->lockForUpdate()->firstOrFail();
            abort_code_if($locked->isUnderPlatformHold(), 409, 'moderation.platform_hold_exists');

            $this->hold($locked, $admin, $motif, $reasonCode);
            if ($decision === 'remove') {
                $locked->delete();
            }

            [$reports, $suspicions] = $this->closeOpenSources($locked, $admin, $decision, $reasonCode);

            // Les prises de la file sur ce bien tombent avec ses sources, comme après une décision de la file.
            ModerationClaim::query()->whereIn('item_key', [
                UnifiedModerationService::dossierKey('property', $locked->id),
                'property:'.$locked->id,
                ...$reports->map(fn (PropertyReport $r) => 'property_report:'.$r->id)->all(),
                ...$suspicions->map(fn (DuplicateSuspicion $d) => 'suspected_duplicate:'.$d->id)->all(),
            ])->delete();

            activity('Property')
                ->performedOn($locked)
                ->causedBy($admin)
                ->withProperties([
                    'decision' => $decision,
                    'reason' => $reason,
                    'reason_code' => $reasonCode,
                    'closed_report_ids' => $reports->pluck('id')->all(),
                    'closed_suspicion_ids' => $suspicions->pluck('id')->all(),
                ])
                ->event('property.withdrawn')
                ->log('property.withdrawn');

            return [$locked, $reports];
        });

        $this->notifyOutcome($property, $closed, $decision, $reasonCode);

        return $property;
    }

    /**
     * TCK-3050 — ferme, sous verrou et dans l'ordre d'ADR-0043 § 7 (le bien est déjà verrouillé par
     * l'appelant ; puis les signalements, puis les soupçons), toutes les sources ouvertes du bien.
     *
     * @return array{0: Collection<int, PropertyReport>, 1: Collection<int, DuplicateSuspicion>}
     */
    private function closeOpenSources(Property $property, User $admin, string $decision, ?string $reasonCode): array
    {
        $reports = PropertyReport::query()->where('property_id', $property->id)->open()->lockForUpdate()->get();
        $suspicions = DuplicateSuspicion::query()->where('property_id', $property->id)->whereNull('resolved_at')->lockForUpdate()->get();

        $this->closeReports($reports, $admin, $decision, $reasonCode);
        $this->closeSuspicions($suspicions, $admin, $decision, $reasonCode);

        return [$reports, $suspicions];
    }

    /** @param  Collection<int, PropertyReport>  $reports */
    private function closeReports(Collection $reports, User $admin, string $decision, ?string $reasonCode): void
    {
        foreach ($reports as $open) {
            $open->update([
                'resolved_at' => now(),
                'decision' => $decision,
                'resolved_by_id' => $admin->id,
                'reason_code' => $reasonCode,
            ]);
        }
    }

    /** @param  Collection<int, DuplicateSuspicion>  $suspicions */
    private function closeSuspicions(Collection $suspicions, User $admin, string $decision, ?string $reasonCode): void
    {
        foreach ($suspicions as $open) {
            $open->update([
                'decision' => $decision,
                'resolved_by_id' => $admin->id,
                'reason_code' => $reasonCode,
                'resolved_at' => now(),
            ]);
        }
    }

    /** Masquer sous verrou plateforme : rejeté, privé, dépublié, verrouillé (ADR-0043 §4). */
    private function hold(Property $property, User $admin, ?string $motif, ?string $reasonCode): void
    {
        $property->forceFill([
            'status' => PropertyStatus::Rejected,
            'visibility' => PropertyVisibility::Private,
            'published_at' => null,
            'rejected_at' => now(),
            'rejected_by_user_id' => $admin->id,
            'rejection_reason' => $motif,
            // TCK-2672 — le code d'une demande de correction d'agence ne survit pas au verrou.
            'rejection_reason_code' => null,
            'platform_hold_at' => now(),
            'platform_hold_by_id' => $admin->id,
            'platform_hold_reason' => $reasonCode ?? $motif,
        ])->save();
    }

    /**
     * @param  Collection<int, PropertyReport>  $closed
     */
    /**
     * verif-597 m5 — le motif part CODÉ (`reason_code`), traduit au rendu dans la langue du
     * destinataire. Avant, le code tenait lieu de texte et le propriétaire lisait « Motif :
     * personal_data. » en français, en anglais et en wolof.
     *
     * TCK-4020 (P348.01, ADR-0044) — la précision libre n'en sort plus : l'écran la dit gardée au journal.
     * Sans motif de la liste, l'avis dit le retrait sans motif (`body_unnamed`).
     *
     * TCK-3531 (P297.04) — l'agence du bien le reçoit aussi : ses administrateurs actifs, une fois chacun. Le titulaire
     * d'un bien confié est le bailleur, et l'agence qui le gère n'apprenait rien.
     */
    private function notifyOutcome(Property $property, Collection $closed, string $decision, ?string $reasonCode): void
    {
        if (in_array($decision, ['hide', 'remove'], true)) {
            $recipients = collect([$property->owner])->filter()
                ->concat(AdminsDeLAgence::destinataires($property->agency_id))
                ->unique('id');
            $recipients->each(fn (User $recipient) => $this->notifications->send(
                $recipient,
                $decision === 'hide' ? NotificationCode::ModerationPropertyHidden : NotificationCode::ModerationPropertyRemoved,
                ['property' => $property->title, 'reason_code' => $reasonCode],
                $decision === 'hide' ? NotificationTarget::of('property', $property->id) : null,
            ));
        }

        $code = $decision === 'reject' ? NotificationCode::ModerationReportDismissed : NotificationCode::ModerationReportUpheld;
        $reporterIds = $closed->pluck('reporter_user_id')->filter()->unique()->values();

        User::query()->whereIn('id', $reporterIds)->get()->each(
            fn (User $reporter) => $this->notifications->send($reporter, $code, ['property' => $property->title])
        );
    }
}
