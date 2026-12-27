<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\DesignatePrimaryCollaboratorRequest;
use App\Http\Requests\Api\StorePropertyCollaboratorRequest;
use App\Http\Requests\Api\UpdatePropertyCollaboratorRequest;
use App\Http\Resources\IncludedUserResource;
use App\Http\Resources\PropertyCollaboratorResource;
use App\Models\Enums\CollaboratorRole;
use App\Models\Property;
use App\Models\PropertyCollaborator;
use App\Models\User;
use App\Services\Messaging\PropertyConversationResolver;
use App\Services\Property\PrimaryAgentDesignator;
use App\Services\Property\PrimaryPropertyContact;
use App\Services\Property\PropertyContactNumbers;
use App\Support\Security\DroitsSousSuspension;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class PropertyCollaboratorController extends Controller
{
    public function index(Request $request, Property $property): JsonResponse
    {
        $this->authorize('view', $property);

        return $this->json($this->collaboratorsPayload($property, $request->user()));
    }

    /**
     * TCK-504 (ADR-0053 §4) — désigne l'agent principal du bien. L'autorisation est celle de la
     * gestion des collaborateurs (`DesignatePrimaryCollaboratorRequest`), le reste — rôle,
     * éligibilité, verrou, journal, invalidation de la fiche — vit dans le service.
     */
    public function designatePrimary(DesignatePrimaryCollaboratorRequest $request, Property $property, PropertyCollaborator $collaborator, PrimaryAgentDesignator $designator): JsonResponse
    {
        abort_if($collaborator->property_id !== $property->id, 404);

        $designator->designate($property, $collaborator, $request->user());

        return $this->json($this->collaboratorsPayload($property, $request->user()));
    }

    public function store(StorePropertyCollaboratorRequest $request, Property $property, PropertyConversationResolver $conversations): JsonResponse
    {

        $data = $request->validated();

        $collaborator = DB::transaction(function () use ($property, $data) {
            // TCK-1492 (P92.07) — le bien verrouillé avant de chercher le doublon : le contrôle
            // courait hors de la transaction, et deux ajouts simultanés du même collaborateur
            // heurtaient `unique(property_id, user_id)` en 500 au lieu du 422 écrit.
            Property::query()->whereKey($property->getKey())->lockForUpdate()->firstOrFail();

            $exists = $property->collaborators()->where('user_id', $data['user_id'])->exists();
            abort_code_if($exists, 422, 'property.collaborator_exists');

            $this->assertCommissionWithinCapLocked(
                $property,
                (float) ($data['commission_share'] ?? 0),
            );

            return $property->collaborators()->create(array_merge($data, [
                'invited_at' => now(),
            ]));
        });
        // TCK-888 (ADR-0068 § 3) — un premier agent remplace le titulaire comme contact principal.
        $conversations->transmitForProperty($property->id);

        return $this->json(['data' => (new PropertyCollaboratorResource($collaborator->load('user')->setRelation('property', $property)))->resolve($request)], 201);
    }

    public function update(UpdatePropertyCollaboratorRequest $request, Property $property, PropertyCollaborator $collaborator, PropertyConversationResolver $conversations): JsonResponse
    {
        abort_if($collaborator->property_id !== $property->id, 404);

        $data = $request->validated();

        // TCK-1448 (P86.03, ADR-0049 « Ventilation » § 1) — une ligne qui quitte le rôle `agent`
        // n'est plus servie par le grand livre : sa part, qui comptait dans le plafond, est retirée.
        // Retirer une part ne peut pas dépasser le plafond : le contrôle, qui reprendrait le verrou
        // du bien, ne se joue que pour une part demandée.
        $partDemandee = array_key_exists('commission_share', $data);
        if (array_key_exists('role', $data) && $request->roleApres() !== CollaboratorRole::Agent) {
            $data['commission_share'] = null;
        }

        $collaborator = DB::transaction(function () use ($request, $property, $collaborator, $data, $partDemandee) {
            $collaborator = $this->relireSousLeVerrouDuBien($property, $collaborator);

            // Une ligne qui devient `agent` apporte la part qu'elle portait déjà : elle se juge comme une part demandée.
            $part = $partDemandee ? $data['commission_share']
                : ($request->roleApres() === CollaboratorRole::Agent && $collaborator->role !== CollaboratorRole::Agent ? $collaborator->commission_share : null);
            if ($part !== null) {
                $this->assertCommissionWithinCapLocked(
                    $property,
                    (float) $part,
                    excludingCollaboratorId: $collaborator->id,
                );
            }

            $collaborator->fill($data)->save();

            return $collaborator;
        });
        // TCK-888 (ADR-0068 § 3) — un changement de rôle peut déplacer le contact principal.
        $conversations->transmitForProperty($property->id);

        return $this->json(['data' => (new PropertyCollaboratorResource($collaborator->refresh()->load('user')->setRelation('property', $property)))->resolve($request)]);
    }

    public function destroy(Request $request, Property $property, PropertyCollaborator $collaborator, PropertyConversationResolver $conversations): JsonResponse
    {
        $this->authorize('update', $property);
        abort_if($collaborator->property_id !== $property->id, 404);

        DB::transaction(fn () => $this->relireSousLeVerrouDuBien($property, $collaborator)->delete());
        // TCK-888 (ADR-0068 § 3) — le fil du prospect passe au contact principal suivant.
        $conversations->transmitForProperty($property->id);

        return $this->json(null, 204);
    }

    /**
     * TCK-504 (ADR-0053 §3, vérification adverse m1) — changer le rôle d'une collaboration ou la
     * supprimer se sérialise avec la désignation sur le MÊME point : la ligne du bien, prise
     * avant la ligne de collaboration (ordre bien → ligne, celui de `PrimaryAgentDesignator`,
     * donc sans interblocage). La ligne est relue sous ce verrou : l'instance liée par la route
     * peut précéder une désignation validée entre-temps. À appeler dans une transaction.
     */
    private function relireSousLeVerrouDuBien(Property $property, PropertyCollaborator $collaborator): PropertyCollaborator
    {
        Property::query()->whereKey($property->getKey())->lockForUpdate()->firstOrFail();

        $courante = $property->collaborators()->whereKey($collaborator->getKey())->first();
        abort_code_if($courante === null, 404, 'property.collaborator_not_found');

        return $courante;
    }

    /**
     * TCK-504 — les collaborateurs, et qui répond pour le bien : la ligne marquée
     * (`designated`), la ligne que l'ordre d'invitation désigne à défaut (`invitation_order`), ou
     * le propriétaire (`owner`). Une seule lecture, `PrimaryPropertyContact` : l'écran ne
     * recalcule rien.
     *
     * Une marque posée sur un agent devenu inéligible (compte bloqué, profil suspendu ou retiré)
     * reste en place et ne vaut rien (ADR-0053 §2) : `designated_unavailable` le dit, avec la
     * ligne marquée (`designated_collaborator_id`), pendant que `collaborator_id` nomme le repli
     * réellement servi — ou `null` si c'est le propriétaire (vérification adverse m3).
     *
     * `can_designate` dit si l'appelant peut désigner (vérification adverse m2) : la même règle que
     * l'endpoint, `update` du bien. Un agent qui lit la liste sans tenir `update` ne voit pas un
     * geste que le serveur lui refuserait.
     *
     * `has_phone` dit si l'annonce sert un numéro (TCK-3308, P278.07) : la règle de la fiche publique,
     * contacts sur place compris. Le booléen seul, jamais le numéro.
     *
     * @return array{data: mixed, primary_contact: array{user_id: int|null, collaborator_id: int|null, designated_collaborator_id: int|null, source: string|null, has_phone: bool}, can_designate: bool}
     */
    private function collaboratorsPayload(Property $property, ?User $viewer): array
    {
        $property->load([...PrimaryPropertyContact::eagerLoads(), 'contacts']);

        $principal = PrimaryPropertyContact::collaborateurPrincipal($property);
        $contact = PrimaryPropertyContact::for($property);
        $marque = $property->collaborators->first(fn (PropertyCollaborator $c) => $c->is_primary === true);

        // La forme d'avant (`with('user')`, sans les médias que le contact principal charge), chaque
        // ligne passée par sa ressource (TCK-1047, P61.01) : le compte n'en sort que projeté.
        $lignes = $property->collaborators()->with('user')->orderBy('id')->get();
        // TCK-2364 (P241.01) — la ressource juge la lecture de la part sur le bien, déjà en main.
        $lignes->each->setRelation('property', $property);
        IncludedUserResource::preload($lignes);

        return [
            'data' => PropertyCollaboratorResource::collection($lignes)->resolve(request()),
            'primary_contact' => [
                'user_id' => $contact?->id,
                'collaborator_id' => $principal?->id,
                'designated_collaborator_id' => $marque?->id,
                'source' => match (true) {
                    $principal?->is_primary === true => 'designated',
                    $marque !== null => 'designated_unavailable',
                    $principal !== null => 'invitation_order',
                    $contact !== null => 'owner',
                    default => null,
                },
                'has_phone' => PropertyContactNumbers::hasPhone($property, $contact),
            ],
            'can_designate' => app(DroitsSousSuspension::class)->rendu($property, $viewer?->can('update', $property) === true),
        ];
    }

    /**
     * Sum existing collaborator shares with a row-level lock so concurrent
     * writers serialize on the same rows and the 100% cap is enforced
     * atomically. Must be called inside a DB::transaction.
     */
    protected function assertCommissionWithinCapLocked(
        Property $property,
        float $candidateShare,
        ?int $excludingCollaboratorId = null,
    ): void {
        // ⚠ Le verrou porte sur le BIEN, pas sur les lignes de collaborateurs — et ce
        // n'est pas une contrainte de syntaxe, c'est une correction de fond.
        //
        // La version précédente écrivait `->lockForUpdate()->sum('commission_share')`.
        // PostgreSQL le REFUSE (« FOR UPDATE is not allowed with aggregate functions »),
        // ce qui a rendu le défaut visible — mais le défaut ne venait pas de là.
        //
        // Verrouiller les lignes EXISTANTES ne ferme pas la course que ce code garde :
        // deux écrivains simultanés qui insèrent chacun 30 % sur un bien à 50 % lisent
        // tous deux 50, concluent tous deux que 80 ≤ 100, et le bien finit à 110. C'est
        // un INSERT concurrent, pas une modification de ligne existante — aucun verrou
        // de ligne ne le voit. MySQL en REPEATABLE READ le bloquait par un verrou
        // d'intervalle, mais c'était un effet de bord du moteur, jamais une intention
        // écrite ici ; PostgreSQL en READ COMMITTED n'en pose pas.
        //
        // Verrouiller la ligne du BIEN sérialise TOUS les écrivains de ce bien —
        // insertions comprises — sur les deux moteurs. C'est le point de sérialisation
        // portable, et il est plus fort que ce que la version précédente obtenait.
        //
        // ⚠⚠ Aucun test n'exerçait ce verrou. `test_store_commission_cap_runs_inside_transaction`
        // le dit dans son propre commentaire : « SQLite does not emit a literal FOR UPDATE
        // clause (the grammar strips it) », et il assertait donc le niveau de transaction,
        // pas le verrou. Le verrou était du code jamais exécuté par la suite.
        Property::query()->whereKey($property->getKey())->lockForUpdate()->firstOrFail();

        // TCK-4090 (P86.03) — le grand livre ne sert que le rôle `agent` : la part restée sur une autre ligne ne prend pas de place.
        $query = $property->collaborators()->where('role', CollaboratorRole::Agent->value);
        if ($excludingCollaboratorId !== null) {
            $query->where('id', '!=', $excludingCollaboratorId);
        }
        $currentTotal = (float) $query->sum('commission_share');

        if (round($currentTotal + $candidateShare, 2) > 100.0) {
            throw ValidationException::withMessages([
                'commission_share' => [__('validation.commission_share_exceeds_cap')],
            ]);
        }
    }
}
