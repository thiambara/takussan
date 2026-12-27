<?php

namespace App\Observers;

use App\Events\Maintenance\MaintenanceStatusChanged;
use App\Jobs\SyncPropertyCalendarFeedJob;
use App\Models\Agency;
use App\Models\Enums\MaintenanceStatus;
use App\Models\Enums\PropertyStatus;
use App\Models\Enums\PropertyVisibility;
use App\Models\Lease;
use App\Models\MaintenanceRequest;
use App\Models\Property;
use App\Models\PropertyPriceHistory;
use App\Models\User;
use App\Services\Billing\QuotaResolver;
use App\Services\Boost\BoostLifecycle;
use App\Services\Lease\BauxEnCours;
use App\Services\Maintenance\MaintenanceStateMachine;
use App\Services\Model\MaintenanceRequestService;
use App\Services\Payout\EncaissementDuBailleur;
use App\Services\Property\PropertyModerationNotifier;
use App\Services\Property\PropertyRewriteModeration;
use App\Services\Property\SimilarPropertiesService;
use App\Services\Radar\MandatedProperty;

class PropertyObserver
{
    /**
     * TCK-597 — les statuts sous lesquels un bien s'AFFICHE : ceux que `Property::scopePublic()`
     * n'exclut pas (territoire de TCK-600 — la liste n'y est pas réécrite, elle est lue ici).
     */
    private const DISPLAYABLE_STATUSES = [
        PropertyStatus::Available,
        PropertyStatus::Published,
        PropertyStatus::Pending,
    ];

    /**
     * TCK-597 (ADR-0043 §5, verif-597 B1) — un retour vers l'un de ces statuts ANNULE une
     * approbation : le bien n'est plus « approuvé » au sens de la modération d'agence.
     */
    private const UNAPPROVING_STATUSES = [
        PropertyStatus::Draft,
        PropertyStatus::PendingReview,
        PropertyStatus::Rejected,
    ];

    public function creating(Property $property): void
    {
        $agency = $property->agency ?? $property->agency()->first();

        // TCK-597 (verif-597 B1′) — un bien neuf ne porte jamais d'approbation debout : TOUT statut
        // affichable va dans la file, `pending` compris. Né `pending`, un bien partait d'un statut
        // affichable, et aucune transition ne le faisait plus passer par la file.
        if ($agency?->moderation_required && in_array($property->status, self::DISPLAYABLE_STATUSES, true)) {
            $property->status = PropertyStatus::PendingReview;
            $property->submitted_at = now();
        }

        // TCK-2937 (ADR-0125 § 5) — jugé sur l'état FINAL du bien, après la file de modération.
        $this->guardUnverifiedSelfOpenedAgency($property, $agency);
    }

    /**
     * TCK-2937 (ADR-0125 § 5) — une agence ouverte en libre-service depuis l'orientation, que
     * personne de la plateforme n'a encore vérifiée, ne met aucun bien en ligne : 422
     * `agency.unverified_publication` pour toute sauvegarde qui rendrait public un bien qui ne
     * l'était pas. Avant l'exemption de la modération ({@see Property::withoutModerationGate()}) :
     * l'approbation d'un bien par l'admin de l'agence ne la contourne pas.
     *
     * « En ligne » se juge sur les colonnes de {@see Property::conditionsEnLigne()} (statut,
     * `published_at`, `visibility`, `is_test`) ; le statut de l'agence est hors sujet, elle est
     * active. Un bien privé, un brouillon, un bien loué se gèrent sans restriction.
     */
    private function guardUnverifiedSelfOpenedAgency(Property $property, ?Agency $agency = null): void
    {
        if (! $this->wouldBeOnline($property, $property->getAttributes())) {
            return;
        }
        // Déjà en ligne, et dans la MÊME agence : un bien déplacé vers l'agence se juge comme neuf.
        if ($property->exists && ! $property->isDirty('agency_id') && $this->wouldBeOnline($property, $property->getRawOriginal())) {
            return;
        }

        $agency ??= Agency::query()->whereKey($property->agency_id)->first(['id', 'self_opened_at', 'is_verified', 'verified_at']);
        abort_code_if($agency?->awaitsFirstVerification() === true, 422, 'agency.unverified_publication');
    }

    /** @param  array<string, mixed>  $brut  attributs bruts (actuels ou d'origine) */
    private function wouldBeOnline(Property $property, array $brut): bool
    {
        $statut = $brut['status'] ?? null;
        $statut = $statut instanceof PropertyStatus ? $statut->value : $statut;
        $visibilite = $brut['visibility'] ?? null;
        $visibilite = $visibilite instanceof PropertyVisibility ? $visibilite->value : $visibilite;

        return $statut !== null
            && ! in_array($statut, Property::NON_PUBLIC_STATUSES, true)
            && ($brut['published_at'] ?? null) !== null
            && $visibilite === PropertyVisibility::Public->value
            && ! (bool) ($brut['is_test'] ?? false);
    }

    /**
     * TCK-597 (ADR-0043 §4, §5) — UN point pour toute sauvegarde Eloquent d'un bien : `publish`,
     * `PUT …/status`, `PUT …/visibility`, `PUT …/{id}`, un lot, un `fill()`, un `update()` direct.
     *
     *  1. **Verrou plateforme** : tant que `platform_hold_at` est posé, rien ne rend le bien public,
     *     et rien ne lève le verrou hors de {@see Property::withoutModerationGate()} (422
     *     `moderation.platform_hold`).
     *  2. **Modération d'agence** : une activation d'un bien d'une agence `moderation_required`
     *     atterrit en `pending_review`, comme à `creating`. Pas d'exemption par rôle.
     *
     * L'activation se juge sur la DESTINATION et sur l'HISTOIRE du bien, jamais sur le seul statut
     * d'origine (verif-597 B1) : tout passage d'un statut non affichable à un statut affichable en
     * est une, sauf pour un bien qui porte une approbation que rien n'a annulée. Juger l'origine
     * laissait passer un brouillon, un bien refusé ou en file par un détour (`archived`,
     * `unavailable`, `under_maintenance`, `pending`). Un départ affichable n'exempte que le bien
     * déjà en ligne, c'est-à-dire déjà publié (verif-597 B1′) : un `pending` jamais approuvé ni
     * publié qu'on publie, rend public ou passe `available` est une activation.
     *
     * TCK-599 possède `updated` ; TCK-597 n'écrit que cette méthode.
     */
    public function updating(Property $property): void
    {
        // TCK-3233 — avant l'exemption de la modération : approuver un bien ne lève pas le STOP de son annonceur.
        $this->guardAdvertiserOptOut($property);
        $this->guardListingQuota($property);

        if (Property::moderationGateBypassed()) {
            // TCK-2937 (ADR-0125 § 5) — même sous l'exemption : l'approbation de la modération
            // d'agence ne met pas en ligne le bien d'une agence pas encore vérifiée.
            $this->guardUnverifiedSelfOpenedAgency($property);

            return;
        }

        $this->guardPlatformHold($property);
        $this->routeActivationThroughModeration($property);
        // TCK-2937 (ADR-0125 § 5) — jugé sur l'état FINAL, après la file de modération.
        $this->guardUnverifiedSelfOpenedAgency($property);
    }

    /**
     * P147.04 (TCK-1433) — une annonce qui ENTRE dans le quota (un statut hors de
     * `QuotaResolver::ACTIVE_LISTING_STATUSES` vers l'un d'eux) se juge ici, au seul point commun :
     * `store` et `publish` la jugeaient seuls (TCK-627), et `PATCH` comme `PUT …/status` passaient
     * outre. Passer d'un statut actif à un autre ne la compte pas deux fois.
     */
    private function guardListingQuota(Property $property): void
    {
        if (! $property->isDirty('status')
            || ! in_array($property->status, QuotaResolver::ACTIVE_LISTING_STATUSES, true)
            || in_array($property->getOriginal('status'), QuotaResolver::ACTIVE_LISTING_STATUSES, true)) {
            return;
        }

        app(QuotaResolver::class)->assertCanCreateActiveListing($property->agency_id);
    }

    /** TCK-3233 (ADR-0079 amendé) — le bien sous mandat d'un annonceur qui a dit STOP ne se rapproche plus de l'affichage. */
    private function guardAdvertiserOptOut(Property $property): void
    {
        abort_code_if($this->movesTowardPublic($property) && MandatedProperty::optedOut([$property]) !== [], 422, MandatedProperty::OPTED_OUT);
    }

    private function guardPlatformHold(Property $property): void
    {
        $wasHeld = $property->getOriginal('platform_hold_at') !== null;

        abort_code_if(
            $wasHeld && $property->platform_hold_at === null,
            422,
            'moderation.platform_hold',
        );

        if ($property->platform_hold_at === null) {
            return;
        }

        abort_code_if($this->movesTowardPublic($property), 422, 'moderation.platform_hold');
    }

    /** La sauvegarde rapproche le bien de l'affichage : statut affichable, public, ou publié. */
    private function movesTowardPublic(Property $property): bool
    {
        return ($property->isDirty('status') && in_array($property->status, self::DISPLAYABLE_STATUSES, true))
            || ($property->isDirty('visibility') && $property->visibility === PropertyVisibility::Public)
            || ($property->isDirty('published_at') && $property->published_at !== null);
    }

    private function routeActivationThroughModeration(Property $property): void
    {
        // TCK-611 (ADR-0043, amendement du 2026-11-16) — une réécriture d'un champ affiché efface
        // l'approbation (et met en file un bien en ligne) AVANT le jugement de l'activation : dans
        // la même sauvegarde, l'approbation qu'elle efface ne compte plus comme approbation debout.
        $rewritten = app(PropertyRewriteModeration::class)->applyToPendingSave($property);

        if ($property->isDirty('status') && in_array($property->status, self::UNAPPROVING_STATUSES, true)) {
            $property->approved_at = null;
            $property->approved_by_user_id = null;

            return;
        }

        $from = $property->getOriginal('status');
        if (! in_array($property->status, self::DISPLAYABLE_STATUSES, true)
            || ! $this->movesTowardPublic($property)
            || (! $rewritten && $this->carriesStandingApproval($property))
            || $this->wasAlreadyOnline($property, $from)) {
            return;
        }

        $moderated = (bool) Agency::query()->whereKey($property->agency_id)->value('moderation_required');
        if (! $moderated) {
            return;
        }

        $keepsSubmission = $from === PropertyStatus::PendingReview && $property->getOriginal('submitted_at') !== null;

        $property->status = PropertyStatus::PendingReview;
        if (! $keepsSubmission) {
            $property->submitted_at = now();
        }
    }

    /**
     * verif-597 B1′ — « déjà en ligne » : un statut affichable ET une publication passée. Un bien
     * `pending` ou `available` privé, jamais approuvé ni publié (né avant que l'agence active la
     * modération), n'a jamais été en ligne : le publier, le rendre public ou changer son statut
     * affichable est une activation.
     *
     * TCK-611 (ADR-0043, amendement du 2026-11-16, décision 2) — ET `visibility = public` : un bien
     * passé en privé garde son `published_at`, et son retour en public n'était pas une activation,
     * quand le même bien passé par `archived` allait en file.
     */
    private function wasAlreadyOnline(Property $property, mixed $from): bool
    {
        return in_array($from, self::DISPLAYABLE_STATUSES, true)
            && $property->getOriginal('published_at') !== null
            && $property->getOriginal('visibility') === PropertyVisibility::Public;
    }

    /** Une approbation que rien n'a annulée depuis : un refus postérieur l'efface. */
    private function carriesStandingApproval(Property $property): bool
    {
        $approvedAt = $property->getOriginal('approved_at');
        if ($approvedAt === null) {
            return false;
        }

        $rejectedAt = $property->getOriginal('rejected_at');

        return $rejectedAt === null || $approvedAt->greaterThan($rejectedAt);
    }

    public function updated(Property $property): void
    {
        // P362.02 (ADR-0174, point 6) — passer « Vendu » conclut la vente, le quitter la défait : la commission de ce que le
        // vendeur a reçu lui-même suit.
        if ($property->wasChanged('status') && in_array(PropertyStatus::Sold, [$property->status, $property->getOriginal('status')], true)) {
            BauxEnCours::ventesActives((int) $property->id)->get()->each(fn (Lease $vente) => app(EncaissementDuBailleur::class)->suivreLaVente($vente));
        }

        if ($property->wasChanged('price') && $property->getOriginal('price') !== null) {
            PropertyPriceHistory::create([
                'property_id' => $property->id,
                'old_price' => $property->getOriginal('price'),
                'new_price' => $property->price,
                'currency' => $property->currency?->value ?? 'XOF',
                'changed_at' => now(),
                'changed_by_id' => auth()->id(),
            ]);
        }

        // TCK-633 lot F (ADR-0061 §8) — sortir du public met les boosts en pause, y revenir les
        // reprend ; loué / vendu rembourse ; un verrou plateforme les clôt sans rien rendre.
        if ($property->wasChanged(['status', 'visibility', 'published_at', 'platform_hold_at', 'is_test', 'agency_id'])) {
            app(BoostLifecycle::class)->reconcile($property, $this->actor());
        }

        // TCK-782 (P15.10) — l'entrée dans la file prévient les admins ; y rester, non.
        if ($property->wasChanged('status') && $property->status === PropertyStatus::PendingReview) {
            app(PropertyModerationNotifier::class)->submitted($property, $this->actor());
        }

        $this->relireLesCalendriersAuRetour($property);

        app(SimilarPropertiesService::class)->invalidateForProperty($property);
    }

    /**
     * TCK-4063 (P363.03) — archivé ou vendu, le bien n'importe plus ses calendriers : les nuits prises ailleurs entre-temps
     * lui manquent. À son retour ils se relisent tout de suite, sans attendre le passage de l'heure.
     */
    private function relireLesCalendriersAuRetour(Property $property): void
    {
        if (! $property->wasChanged('status')
            || ! in_array($property->getOriginal('status'), Property::HOST_CALENDAR_CLOSED_STATUSES, true)
            || ! $property->hasHostCalendar()) {
            return;
        }

        foreach ($property->calendarFeeds()->pluck('id') as $feedId) {
            SyncPropertyCalendarFeedJob::dispatch((int) $feedId)->afterCommit();
        }
    }

    public function created(Property $property): void
    {
        $property->agency()->increment('properties_count');

        if ($property->status === PropertyStatus::PendingReview) {
            app(PropertyModerationNotifier::class)->submitted($property, $this->actor());
        }

        app(SimilarPropertiesService::class)->invalidateForProperty($property);
    }

    public function deleted(Property $property): void
    {
        $property->agency()->decrement('properties_count');

        // TCK-633 lot F (ADR-0061 §8) — supprimé par l'annonceur : la Vedette est remboursée. Une
        // suppression de modération est précédée du verrou plateforme, qui l'a déjà close.
        app(BoostLifecycle::class)->reconcile($property, $this->actor());

        app(SimilarPropertiesService::class)->invalidateForProperty($property);

        $this->cancelOpenMaintenance($property);
    }

    /**
     * P130.03 (TCK-1330) — une intervention ouverte ne survit pas à son bien. L'équipe ne la lisait plus,
     * le locataire la voyait encore ouverte, et plus personne ne la close.
     *
     * Annulées : celles que la machine d'état laisse aller à `cancelled`. Une intervention
     * `completed` n'y va pas (travaux faits, en attente du demandeur) ; la clôture automatique la
     * ferme, et l'équipe, le bailleur et le prestataire la suivent jusque-là (TCK-3249). Chaque annulation passe par `transition()` (l'événement prévient prestataire et
     * demandeur) et laisse sa trace, motif compris.
     */
    private function cancelOpenMaintenance(Property $property): void
    {
        $machine = app(MaintenanceStateMachine::class);
        $service = app(MaintenanceRequestService::class);
        $actor = $this->actor();

        $property->maintenanceRequests()
            ->orderBy('id')
            ->each(function (MaintenanceRequest $mr) use ($machine, $service, $actor, $property): void {
                if (! $machine->canTransition($mr->status ?? MaintenanceStatus::Open, MaintenanceStatus::Cancelled)) {
                    return;
                }

                $context = ['reason' => 'property_deleted', 'property_id' => $property->id];
                $service->transition($mr, MaintenanceStatus::Cancelled, $actor, MaintenanceStatusChanged::CAUSE_TRANSITION, $context);

                activity()
                    ->performedOn($mr)
                    ->causedBy($actor)
                    ->event('maintenance.cancelled_property_deleted')
                    ->withProperties($context)
                    ->log('Maintenance request cancelled: property deleted');
            });
    }

    private function actor(): ?User
    {
        $user = auth()->user();

        return $user instanceof User ? $user : null;
    }
}
