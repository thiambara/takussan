<?php

namespace App\Services\Agency;

use App\Exceptions\ApiError;
use App\Models\Agency;
use App\Models\Enums\CollaboratorRole;
use App\Models\Enums\LeaseStatus;
use App\Models\Lease;
use App\Models\MaintenanceRequest;
use App\Models\Property;
use App\Models\PropertyCollaborator;
use App\Models\User;
use App\Models\UserCustomerRelationship;
use App\Services\Maintenance\ProviderEligibility;
use App\Services\Messaging\PropertyConversationResolver;
use App\Services\Model\MaintenanceRequestService;
use App\Services\Property\ResponsibleAgentAssigner;
use Illuminate\Support\Facades\DB;

/**
 * TCK-591 §8 — la passation du portefeuille d'un membre du personnel qui quitte une agence.
 *
 * **Une transaction** : tout passe, ou rien ne bouge. **Une entrée de journal par catégorie**
 * (`activity('AgentHandover')`), avec les identifiants déplacés. Puis, si demandé, le retrait —
 * dans la même transaction : un retrait refusé (dernier admin, portefeuille encore non vide) annule
 * aussi la passation.
 *
 * Les règles de chaque catégorie :
 *  - `tasks`, `visits` : réassignées ;
 *  - `maintenance` : réassignée par `MaintenanceRequestService::assign()` (TCK-1329), devis du
 *    partant gardé, si le repreneur y est éligible, sinon DÉSASSIGNÉE et comptée comme telle
 *    (règle d'éligibilité de TCK-592, {@see ProviderEligibility}). La requête n'admet que le
 *    personnel de l'agence, toujours éligible : la branche désassignée ne sert qu'à un appel direct ;
 *  - `responsible_properties` (TCK-603) : la marque d'agent principal passe au repreneur par
 *    {@see ResponsibleAgentAssigner} — jamais `user_id` ; un repreneur que le service refuse (co-
 *    propriétaire du bien) laisse le bien DÉSASSIGNÉ, compté comme tel ;
 *  - `held_properties` (TCK-603, ADR-0036 question 2) : `user_id` ← le repreneur, journal du modèle
 *    coupé (ADR-0059 §4 : la signature que lit la réparation n'appartient qu'à l'ancien geste) ;
 *    jamais vers un repreneur qui porte un profil propriétaire de l'agence — désassigné ;
 *    les baux de ces biens dont le partant est le bailleur suivent (TCK-616, décision du porteur du
 *    2026-11-16, ADR-0059 amendement §7) : un bail `draft` passe au repreneur, tout autre statut est
 *    LISTÉ au bilan (`leases.to_review`), jamais réécrit — un bail signé est un document contractuel ;
 *  - `collaborations` : la ligne du partant passe au repreneur ; si le repreneur collabore déjà au
 *    bien (unicité `property_id, user_id`), sa ligne est conservée et celle du partant supprimée —
 *    la ligne du repreneur passe en `agent` et reprend la part de commission du partant (TCK-1331),
 *    et si celle du partant portait la marque, elle passe d'abord au repreneur (ADR-0053,
 *    « Conséquences ») ; un repreneur co-propriétaire du bien laisse la collaboration DÉSASSIGNÉE ; si le repreneur des biens a été refusé pour ce bien, la ligne réécrite
 *    perd sa marque, qui tombe dans le repli (ADR-0059 §3, TCK-1253) ;
 *  - `contact_leads` (TCK-2170) : le repreneur devient le destinataire des demandes non traitées ;
 *  - `owner_referents` (TCK-3301) : le repreneur devient le référent du mandat des bailleurs ;
 *  - `customers` : le référent (`is_primary`) passe au repreneur ; s'il a déjà une relation de même
 *    type avec le client, elle devient la principale et celle du partant est supprimée.
 *
 * **Les verrous** (ADR-0059 §3) : les biens que touchent les trois catégories de biens sont
 * verrouillés d'abord, en une requête, par identifiant croissant ; les lignes de collaboration
 * ensuite. C'est l'ordre de `PrimaryAgentDesignator` (bien → lignes) : jamais lignes → bien, qui
 * interbloquerait avec une désignation concurrente (verif-504). Les baux brouillons des biens saisis
 * viennent APRÈS leur bien (bien → bail, `takussan-api/CLAUDE.md` § Migrations n°10) : verrouillés
 * par la requête même qui les réécrit, bornés aux biens déjà tenus. Tout écrivain d'un bail
 * (`LeaseService::verrouillerLeBienPuisLeBail()`) prend le bien d'abord : il attend ici sur le bien.
 */
class AgentHandoverService
{
    public function __construct(
        private readonly AgentPortfolio $portfolio,
        private readonly AgencyMemberRemovalService $removal,
        private readonly ResponsibleAgentAssigner $assigner,
        private readonly PropertyConversationResolver $conversations,
        private readonly MaintenanceRequestService $maintenance,
    ) {}

    /** Les catégories qui touchent un bien, et dont les biens se verrouillent avant toute ligne. */
    private const PROPERTY_CATEGORIES = ['responsible_properties', 'held_properties', 'collaborations'];

    /** @return array<string, int> */
    public function inventory(Agency $agency, User $member): array
    {
        return $this->portfolio->inventory($agency, $member);
    }

    /**
     * @param  array<string, User>  $successors  catégorie → repreneur ; une catégorie absente reste en place
     * @return array{moved: array<string, list<int>>, unassigned: array<string, list<int>>, left_to_member: array<string, list<int>>, leases: array{moved: list<int>, to_review: list<int>}, removed_profiles: ?list<string>}
     */
    public function transfer(
        Agency $agency,
        User $member,
        array $successors,
        User $actor,
        bool $removeAfter = false,
        bool $leaveUnassigned = false,
    ): array {
        return DB::transaction(function () use ($agency, $member, $successors, $actor, $removeAfter, $leaveUnassigned) {
            $moved = [];
            $unassigned = [];
            $leases = ['moved' => [], 'to_review' => []];

            $locked = $this->lockProperties($agency, $member, $successors);
            // TCK-888 (ADR-0068 § 3) — les fils de prospect des biens touchés suivent leur contact
            // principal, une fois la passation validée.
            DB::afterCommit(function () use ($locked) {
                foreach ($locked as $propertyId) {
                    $this->conversations->transmitForProperty($propertyId);
                }
            });

            foreach (AgentPortfolio::TRANSFERABLE as $category) {
                $successor = $successors[$category] ?? null;
                if ($successor === null) {
                    continue;
                }

                [$ids, $dropped] = $this->move($category, $agency, $member, $successor, $actor, $locked, $unassigned['responsible_properties'] ?? []);
                if ($ids === [] && $dropped === []) {
                    continue;
                }
                $moved[$category] = $ids;
                if ($dropped !== []) {
                    $unassigned[$category] = $dropped;
                }

                activity('AgentHandover')
                    ->causedBy($actor)
                    ->performedOn($member)
                    ->withProperties([
                        'agency_id' => $agency->id,
                        'member_id' => $member->id,
                        'successor_id' => $successor->id,
                        'category' => $category,
                        'ids' => $ids,
                        'unassigned_ids' => $dropped,
                    ])
                    ->event($category)
                    ->log('agent_handover.'.$category);

                if ($category === 'held_properties' && $ids !== []) {
                    $leases = $this->moveDraftLeases($agency, $member, $successor, $actor, $ids);
                }
            }

            $removed = $removeAfter
                ? $this->removal->remove($agency, $member, $actor, $leaveUnassigned)
                : null;

            [$unassigned, $left] = $this->splitLeftToMember($unassigned, $member);

            return ['moved' => $moved, 'unassigned' => $unassigned, 'left_to_member' => $left, 'leases' => $leases, 'removed_profiles' => $removed];
        });
    }

    /**
     * TCK-616 AC6 (décision du porteur du 2026-11-16) — les baux des biens saisis transmis dont le
     * partant est le bailleur : les brouillons passent au repreneur, comme le reste de son
     * portefeuille ; les autres sont listés, jamais réécrits (même règle que la réparation,
     * ADR-0059). Seuls les biens réellement transmis comptent : un bien laissé au partant garde ses baux.
     *
     * Bien → bail : les biens `$propertyIds` sont tenus depuis {@see self::lockProperties()} ; les
     * brouillons se verrouillent ensuite, par identifiant croissant, et le statut se juge sous ce
     * verrou. Les autres baux se lisent sans verrou : rien ne les écrit ici.
     *
     * @param  list<int>  $propertyIds  les biens saisis transmis au repreneur
     * @return array{moved: list<int>, to_review: list<int>}
     */
    private function moveDraftLeases(Agency $agency, User $member, User $successor, User $actor, array $propertyIds): array
    {
        $ofMember = fn () => Lease::query()
            ->whereIn('property_id', $propertyIds)
            ->where('landlord_id', $member->id);

        $drafts = $ofMember()->where('status', LeaseStatus::Draft)
            ->orderBy('id')->lockForUpdate()
            ->pluck('id')->map(fn ($id) => (int) $id)->all();
        $others = $ofMember()->where('status', '!=', LeaseStatus::Draft)
            ->orderBy('id')
            ->pluck('id')->map(fn ($id) => (int) $id)->all();

        if ($drafts !== []) {
            // Comme la réparation (ADR-0059) : écriture de masse, sans l'observateur ni le journal du
            // modèle — la passation se journalise sous `AgentHandover`, ci-dessous.
            Lease::query()->whereIn('id', $drafts)->toBase()
                ->update(['landlord_id' => $successor->id, 'updated_at' => now()]);
        }

        if ($drafts !== [] || $others !== []) {
            activity('AgentHandover')
                ->causedBy($actor)
                ->performedOn($member)
                ->withProperties([
                    'agency_id' => $agency->id,
                    'member_id' => $member->id,
                    'successor_id' => $successor->id,
                    'category' => 'leases',
                    'ids' => $drafts,
                    'to_review_ids' => $others,
                ])
                ->event('leases')
                ->log('agent_handover.leases');
        }

        return ['moved' => $drafts, 'to_review' => $others];
    }

    /**
     * TCK-1333 (P121.04, décision du porteur) — « laissé au partant » n'est pas « désassigné ».
     * Un bien saisi refusé (`held_properties`) garde le partant pour titulaire. Un bien dont le
     * repreneur des biens est refusé (`responsible_properties`) lui est laissé tant que sa ligne
     * porte encore la marque ; il est désassigné quand la marque est tombée dans le repli — ôtée par
     * la réécriture des collaborations (TCK-1253) ou par le retrait
     * ({@see AgencyMemberRemovalService}). Le journal `AgentHandover` garde `unassigned_ids` pour les deux.
     *
     * @param  array<string, list<int>>  $unassigned
     * @return array{0: array<string, list<int>>, 1: array<string, list<int>>} [désassignés, laissés au partant]
     */
    private function splitLeftToMember(array $unassigned, User $member): array
    {
        $left = [];
        if (isset($unassigned['held_properties'])) {
            $left['held_properties'] = $unassigned['held_properties'];
            unset($unassigned['held_properties']);
        }

        if (isset($unassigned['responsible_properties'])) {
            $stillMarked = PropertyCollaborator::query()
                ->where('user_id', $member->id)
                ->where('is_primary', true)
                ->whereIn('property_id', $unassigned['responsible_properties'])
                ->pluck('property_id')->map(fn ($id) => (int) $id)->all();
            $kept = array_values(array_intersect($unassigned['responsible_properties'], $stillMarked));
            $dropped = array_values(array_diff($unassigned['responsible_properties'], $stillMarked));
            if ($kept !== []) {
                $left['responsible_properties'] = $kept;
            }
            if ($dropped !== []) {
                $unassigned['responsible_properties'] = $dropped;
            } else {
                unset($unassigned['responsible_properties']);
            }
        }

        return [$unassigned, $left];
    }

    /**
     * ADR-0059 §3 — les biens d'abord, par identifiant croissant : deux passations, une désignation
     * et le contrôleur des collaborateurs prennent tous bien → lignes.
     *
     * @param  array<string, User>  $successors
     * @return list<int> les biens verrouillés — l'ensemble hors duquel la passation ne verrouille rien
     */
    private function lockProperties(Agency $agency, User $member, array $successors): array
    {
        $ids = [];
        foreach (self::PROPERTY_CATEGORIES as $category) {
            if (! isset($successors[$category])) {
                continue;
            }
            $query = $this->portfolio->query($category, $agency, $member);
            $ids = [...$ids, ...($category === 'collaborations' ? $query->pluck('property_id') : $query->pluck('id'))->all()];
        }
        if ($ids === []) {
            return [];
        }

        return Property::withTrashed()->whereIn('id', array_unique($ids))->orderBy('id')->lockForUpdate()
            ->pluck('id')->map(fn ($id) => (int) $id)->all();
    }

    /**
     * ADR-0059 §6 (verif-603 m3) — un bien entré dans le portefeuille APRÈS le verrou (une ligne validée
     * entre les deux) ne se verrouille pas maintenant : ce serait un bien après des lignes, et hors de
     * l'ordre croissant de l'ensemble. La passation est refusée, sans rien avoir écrit, et se rejoue.
     *
     * @param  list<int>  $propertyIds
     * @param  list<int>  $locked
     */
    private function refuseOutsideLocked(array $propertyIds, array $locked): void
    {
        abort_code_if(array_diff($propertyIds, $locked) !== [], 409, 'agency_member.handover_conflict');
    }

    /**
     * @param  list<int>  $locked  les biens que {@see self::lockProperties()} tient
     * @param  list<int>  $refusedMarks  les biens dont le repreneur des biens a été refusé : leur marque tombe dans le repli
     * @return array{0: list<int>, 1: list<int>} [déplacés, désassignés]
     */
    private function move(string $category, Agency $agency, User $member, User $successor, User $actor, array $locked, array $refusedMarks = []): array
    {
        $query = $this->portfolio->query($category, $agency, $member);
        if (in_array($category, ['responsible_properties', 'held_properties'], true)) {
            // Lus SANS verrou : chacun est déjà tenu, ou la passation s'arrête ici.
            $ids = $query->pluck('id')->map(fn ($id) => (int) $id)->all();
            $this->refuseOutsideLocked($ids, $locked);
        } else {
            $ids = $query->lockForUpdate()->pluck('id')->map(fn ($id) => (int) $id)->all();
            if ($category === 'collaborations' && $ids !== []) {
                // Après le verrou des lignes : une ligne apparue entre-temps est vue ici, et la
                // passation s'arrête avant de verrouiller son bien (lignes → bien, l'ordre exclu).
                $this->refuseOutsideLocked(
                    PropertyCollaborator::query()->whereIn('id', $ids)->pluck('property_id')->map(fn ($id) => (int) $id)->unique()->values()->all(),
                    $locked,
                );
            }
        }
        if ($ids === []) {
            return [[], []];
        }

        switch ($category) {
            case 'tasks':
                DB::table('tasks')->whereIn('id', $ids)->update(['assigned_to_id' => $successor->id, 'updated_at' => now()]);

                return [$ids, []];

            case 'visits':
                DB::table('property_visits')->whereIn('id', $ids)->update(['agent_id' => $successor->id, 'updated_at' => now()]);

                return [$ids, []];

            case 'maintenance':
                // TCK-1329 (P121.01) — le chemin du geste unitaire, intervention par intervention :
                // l'acceptation du partant tombe, `MaintenanceStatusChanged` part après la
                // transaction (le fil change de prestataire, l'assigné est prévenu). Le devis du
                // partant reste (décision du porteur, 2026-10-22).
                $eligible = $this->eligibleForMaintenance($successor, (int) $agency->id);
                foreach (MaintenanceRequest::query()->whereIn('id', $ids)->orderBy('id')->get() as $mr) {
                    $this->maintenance->assign($mr, $eligible ? $successor : null, $actor, keepQuote: true);
                }

                return $eligible ? [$ids, []] : [[], $ids];

            case 'responsible_properties':
                $moved = [];
                $dropped = [];
                foreach (Property::query()->whereIn('id', $ids)->orderBy('id')->get() as $property) {
                    $this->assignResponsible($property, $successor, $actor)
                        ? $moved[] = (int) $property->id
                        : $dropped[] = (int) $property->id;
                }

                return [$moved, $dropped];

            case 'held_properties':
                // ADR-0036 question 2 — jamais vers un bailleur de l'agence.
                if ($successor->ownerProfiles()->where('agency_id', $agency->id)->exists()) {
                    return [[], $ids];
                }
                foreach (Property::query()->whereIn('id', $ids)->get() as $property) {
                    // ADR-0059 §4 — journal du modèle coupé : la passation se journalise sous
                    // `AgentHandover`, et la réparation ne la relira pas comme une réattribution.
                    $property->disableLogging()->forceFill(['user_id' => $successor->id])->save();
                }

                return [$ids, []];

            case 'collaborations':
                $dropped = [];
                foreach (PropertyCollaborator::query()->whereIn('id', $ids)->get() as $row) {
                    $theirs = PropertyCollaborator::query()
                        ->where('property_id', $row->property_id)
                        ->where('user_id', $successor->id)
                        ->first();
                    if ($theirs === null) {
                        if ($row->is_primary && in_array((int) $row->property_id, $refusedMarks, true)) {
                            // TCK-1253 (ADR-0059 § 3) — le repreneur des biens a été refusé : la marque
                            // tombe dans le repli, et la réécriture ne la donne jamais au repreneur des
                            // collaborations. Le bien reste compté dans `unassigned.responsible_properties`.
                            $row->forceFill(['is_primary' => false])->save();
                        }
                        $row->update(['user_id' => $successor->id]);

                        continue;
                    }

                    if (! $this->takeOverCollaboration($row, $theirs, $successor, $actor)) {
                        $dropped[] = (int) $row->id;
                    }
                    $row->delete();
                }

                return [array_values(array_diff($ids, $dropped)), $dropped];

            case 'contact_leads':
                DB::table('property_contact_leads')->whereIn('id', $ids)->update(['recipient_user_id' => $successor->id, 'updated_at' => now()]);

                return [$ids, []];

            case 'owner_referents':
                DB::table('owner_profiles')->whereIn('id', $ids)->update(['referent_agent_id' => $successor->id, 'updated_at' => now()]);

                return [$ids, []];

            case 'customers':
                foreach (UserCustomerRelationship::query()->whereIn('id', $ids)->get() as $row) {
                    $existing = UserCustomerRelationship::query()
                        ->where('customer_id', $row->customer_id)
                        ->where('user_id', $successor->id)
                        ->where('relationship_type', $row->relationship_type)
                        ->first();
                    if ($existing !== null) {
                        $row->delete();
                        $existing->update(['is_primary' => true, 'status' => $row->status]);
                    } else {
                        $row->update(['user_id' => $successor->id]);
                    }
                }

                return [$ids, []];
        }

        return [[], []];
    }

    /**
     * TCK-1331 (P121.02, décision du porteur) — le repreneur collabore déjà au bien : SA ligne
     * reprend la collaboration d'agent du partant, avant que celle-ci ne soit supprimée. Elle passe
     * en `agent` comme dans {@see ResponsibleAgentAssigner} (`viewer`, `manager`), reçoit la marque
     * si la ligne du partant la portait, et la `commission_share` du partant lui est reportée.
     * `false` — rien n'est repris, la collaboration est désassignée — quand le repreneur est
     * co-propriétaire du bien, ou que le service refuse de lui passer la marque.
     */
    private function takeOverCollaboration(PropertyCollaborator $row, PropertyCollaborator $theirs, User $successor, User $actor): bool
    {
        if ($row->is_primary) {
            // ADR-0053 « Conséquences » — la marque passe à la ligne du repreneur, promue par le service.
            if (! $this->assignResponsible(Property::query()->findOrFail($row->property_id), $successor, $actor)) {
                return false;
            }
            $theirs->refresh();
        } elseif ($theirs->role === CollaboratorRole::CoOwner) {
            return false;
        } elseif ($theirs->role !== CollaboratorRole::Agent) {
            $theirs->update(['role' => CollaboratorRole::Agent]);
        }

        if ($row->commission_share !== null) {
            $theirs->update(['commission_share' => $row->commission_share]);
        }

        return true;
    }

    /**
     * La marque passe au repreneur ; `false` quand le service refuse la cible pour CE bien
     * (co-propriétaire, inéligible) — le bien est alors désassigné, pas la passation annulée.
     */
    private function assignResponsible(Property $property, User $successor, User $actor): bool
    {
        try {
            $this->assigner->assign($property, $successor, $actor);
        } catch (ApiError $e) {
            if (! in_array($e->errorCode, ResponsibleAgentAssigner::TARGET_REFUSALS, true)) {
                throw $e;
            }

            return false;
        }

        return true;
    }

    /**
     * TCK-592 — la règle d'éligibilité d'une intervention, {@see ProviderEligibility::isAssignable()},
     * jugée pour l'agence de la passation : le portefeuille ne retient que les interventions des biens
     * de cette agence (TCK-1255).
     */
    private function eligibleForMaintenance(User $user, int $agencyId): bool
    {
        $eligibility = app(ProviderEligibility::class);

        return $eligibility->isActiveProviderAt($user, $agencyId) || $eligibility->isStaffAt($user, $agencyId);
    }
}
