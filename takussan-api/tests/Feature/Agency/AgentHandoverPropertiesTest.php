<?php

namespace Tests\Feature\Agency;

use App\Models\Agency;
use App\Models\Enums\CollaboratorRole;
use App\Models\Profiles\OwnerProfile;
use App\Models\Property;
use App\Models\PropertyCollaborator;
use App\Models\User;
use App\Services\Property\PrimaryAgentDesignator;
use App\Services\Property\PrimaryPropertyContact;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Notification;
use Spatie\Activitylog\Models\Activity;
use Tests\ApiTestCase;
use Tests\Support\FabriqueDemandesEtVisites;

/**
 * TCK-603 AC5 (part « biens » d'AC12 de TCK-591, ADR-0036, ADR-0059 §3) — la passation transmet les
 * biens du partant : la MARQUE d'agent responsable passe au repreneur sans toucher au propriétaire
 * (`responsible_properties`), et seuls les biens qu'il a saisis changent de titulaire
 * (`held_properties`).
 */
class AgentHandoverPropertiesTest extends ApiTestCase
{
    use FabriqueDemandesEtVisites;
    use RefreshDatabase;

    private Agency $agency;

    private User $admin;

    private User $leaver;

    private User $successor;

    private User $b;

    /** Le bien du bailleur B, dont le partant est l'agent responsable. */
    private Property $deB;

    /** Le bien saisi par le partant (`user_id` = lui). */
    private Property $saisi;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        Http::preventStrayRequests();

        $this->agency = $this->agence();
        $this->admin = $this->personnel($this->agency, 'agency_admin', attributes: [
            'two_factor_enabled' => true, 'two_factor_secret' => self::TEST_TWO_FACTOR_SECRET,
        ]);
        $this->leaver = $this->personnel($this->agency);
        $this->successor = $this->personnel($this->agency);
        $this->b = $this->bailleur($this->agency);

        $this->deB = $this->bienDe($this->agency, $this->b);
        app(PrimaryAgentDesignator::class)->designate($this->deB, $this->collaborateur($this->deB, $this->leaver), $this->admin);
        $this->saisi = $this->bienDe($this->agency, $this->leaver);
    }

    private function url(string $suffix, ?User $member = null): string
    {
        $member ??= $this->leaver;

        return "/api/agencies/{$this->agency->id}/members/{$member->id}/{$suffix}";
    }

    private function contactDe(Property $property): ?int
    {
        return PrimaryPropertyContact::for($property->fresh()->load(PrimaryPropertyContact::eagerLoads()))?->id;
    }

    public function test_les_biens_sont_comptes_et_transmissibles(): void
    {
        $this->actingAsApi($this->admin)->apiGet($this->url('portfolio'))->assertOk()
            ->assertJsonPath('data.portfolio.responsible_properties', 1)
            ->assertJsonPath('data.portfolio.held_properties', 1)
            ->assertJsonPath('data.portfolio.collaborations', 1)
            ->assertJsonPath('data.pending', [])
            ->assertJsonPath('data.transferable', [
                'tasks', 'visits', 'maintenance', 'responsible_properties', 'held_properties', 'collaborations', 'customers',
                'contact_leads', 'owner_referents',
            ]);
    }

    /** AC5 — le bien de B change d'agent responsable, B en reste propriétaire ; le bien saisi change de titulaire. */
    public function test_la_passation_transmet_la_marque_et_le_bien_saisi_sans_deposseder_le_bailleur(): void
    {
        $this->actingAsApi($this->admin)->apiPost($this->url('handover'), [
            'successor_id' => $this->successor->id,
            'remove_after' => true,
        ])->assertOk()
            ->assertJsonPath('data.removed', true)
            ->assertJsonPath('data.moved.responsible_properties', 1)
            ->assertJsonPath('data.moved.held_properties', 1)
            ->assertJsonPath('data.portfolio.responsible_properties', 0)
            ->assertJsonPath('data.portfolio.held_properties', 0);

        $this->assertSame($this->successor->id, $this->contactDe($this->deB));
        $this->assertSame($this->b->id, (int) $this->deB->fresh()->user_id);
        $this->assertSame($this->successor->id, (int) $this->saisi->fresh()->user_id);
        $this->assertSame(0, PropertyCollaborator::query()->where('user_id', $this->leaver->id)->count());

        $journal = Activity::query()->where('log_name', 'AgentHandover')->get()->keyBy('event');
        $this->assertSame([$this->deB->id], $journal['responsible_properties']->properties['ids']);
        $this->assertSame([$this->saisi->id], $journal['held_properties']->properties['ids']);
        $this->assertArrayHasKey('collaborations', $journal->all());

        // ADR-0059 §4 — aucune écriture de `user_id` ne porte la signature que lit la réparation.
        $this->assertSame(0, Activity::query()->where('log_name', 'Property')->where('event', 'updated')
            ->whereRaw("attribute_changes->'attributes'->>'user_id' IS NOT NULL")->count());
    }

    /** AC5 — une erreur injectée à mi-parcours (après les biens, sur les collaborations) ne déplace rien. */
    public function test_une_panne_a_mi_parcours_ne_deplace_aucun_bien(): void
    {
        DB::listen(function ($query) {
            if (str_starts_with($query->sql, 'delete from "property_collaborators"')
                || str_starts_with($query->sql, 'update "property_collaborators" set "user_id"')) {
                throw new \RuntimeException('panne injectée');
            }
        });

        $this->withoutExceptionHandling();
        try {
            $this->actingAsApi($this->admin)->apiPost($this->url('handover'), ['successor_id' => $this->successor->id]);
            $this->fail('La panne injectée aurait dû remonter.');
        } catch (\RuntimeException $e) {
            $this->assertSame('panne injectée', $e->getMessage());
        }

        $this->assertSame($this->leaver->id, $this->contactDe($this->deB));
        $this->assertSame($this->leaver->id, (int) $this->saisi->fresh()->user_id);
        $this->assertSame(0, Activity::query()->where('log_name', 'AgentHandover')->count());
        $this->assertDatabaseMissing('property_collaborators', ['user_id' => $this->successor->id]);
    }

    /** ADR-0053 « Conséquences » — le repreneur collabore déjà : la marque passe à SA ligne avant que celle du partant ne parte. */
    public function test_la_collision_transmet_la_marque_au_lieu_de_la_laisser_tomber(): void
    {
        $premier = $this->personnel($this->agency);
        // Un agent invité AVANT le partant : sans la reprise, le repli le désignerait.
        $this->collaborateur($this->deB, $premier, '2025-01-01 09:00:00');
        PropertyCollaborator::query()->create([
            'property_id' => $this->deB->id, 'user_id' => $this->successor->id, 'role' => CollaboratorRole::Viewer, 'invited_at' => now(),
        ]);

        // Seules les collaborations ont un repreneur : la marque n'a pas été transmise avant.
        $this->actingAsApi($this->admin)->apiPost($this->url('handover'), [
            'successors' => ['collaborations' => $this->successor->id],
            'leave_unassigned' => true,
        ])->assertOk()->assertJsonPath('data.moved.collaborations', 1);

        $this->assertSame($this->successor->id, $this->contactDe($this->deB));
        $this->assertDatabaseHas('property_collaborators', [
            'property_id' => $this->deB->id, 'user_id' => $this->successor->id, 'role' => 'agent', 'is_primary' => true,
        ]);
        $this->assertDatabaseMissing('property_collaborators', ['property_id' => $this->deB->id, 'user_id' => $this->leaver->id]);
        $this->assertSame($this->b->id, (int) $this->deB->fresh()->user_id);
    }

    /**
     * TCK-1253 (P121.03, ADR-0059 § 3) — le repreneur des biens est refusé (co-propriétaire) : la
     * marque tombe dans le repli. Le repreneur des collaborations reprend la ligne du partant, mais
     * jamais la marque qu'elle portait, et la réponse dit le bien non attribué.
     */
    public function test_un_repreneur_des_biens_refuse_ne_laisse_pas_la_marque_au_repreneur_des_collaborations(): void
    {
        $coProprietaire = $this->personnel($this->agency);
        PropertyCollaborator::query()->create([
            'property_id' => $this->deB->id, 'user_id' => $coProprietaire->id, 'role' => CollaboratorRole::CoOwner, 'invited_at' => now(),
        ]);

        $this->actingAsApi($this->admin)->apiPost($this->url('handover'), [
            'successors' => [
                'responsible_properties' => $coProprietaire->id,
                'collaborations' => $this->successor->id,
            ],
            'leave_unassigned' => true,
        ])->assertOk()
            ->assertJsonPath('data.unassigned.responsible_properties', 1)
            ->assertJsonPath('data.moved.collaborations', 1);

        $this->assertDatabaseHas('property_collaborators', [
            'property_id' => $this->deB->id, 'user_id' => $this->successor->id, 'role' => 'agent', 'is_primary' => false,
        ]);
        $this->assertSame(0, PropertyCollaborator::query()->where('property_id', $this->deB->id)->where('is_primary', true)->count());
    }

    /**
     * TCK-1331 (P121.02, décision du porteur) — le repreneur collabore déjà au bien comme lecteur :
     * sa ligne passe en `agent`, comme dans `ResponsibleAgentAssigner`, et reprend la part de
     * commission du partant. Le bien n'était pas marqué au nom du partant : la marque ne bouge pas.
     */
    public function test_un_repreneur_lecteur_du_bien_devient_agent_et_reprend_la_part_du_partant(): void
    {
        $bien = $this->bienDe($this->agency, $this->b);
        app(PrimaryAgentDesignator::class)->designate($bien, $this->collaborateur($bien, $this->personnel($this->agency)), $this->admin);
        $this->collaborateur($bien, $this->leaver)->update(['commission_share' => 30]);
        PropertyCollaborator::query()->create([
            'property_id' => $bien->id, 'user_id' => $this->successor->id, 'role' => CollaboratorRole::Viewer, 'invited_at' => now(),
        ]);

        $this->actingAsApi($this->admin)->apiPost($this->url('handover'), [
            'successors' => ['collaborations' => $this->successor->id],
            'leave_unassigned' => true,
        ])->assertOk()
            ->assertJsonPath('data.moved.collaborations', 2)
            ->assertJsonMissingPath('data.unassigned.collaborations');

        $ligne = PropertyCollaborator::query()->where('property_id', $bien->id)->where('user_id', $this->successor->id)->sole();
        $this->assertSame(CollaboratorRole::Agent, $ligne->role);
        $this->assertSame('30.00', (string) $ligne->commission_share);
        $this->assertFalse($ligne->is_primary);
        $this->assertDatabaseMissing('property_collaborators', ['property_id' => $bien->id, 'user_id' => $this->leaver->id]);
    }

    /**
     * TCK-1331 (P121.02) — le repreneur est co-propriétaire du bien : sa ligne ne devient pas
     * `agent`, et la ligne d'agent du partant est rangée en `unassigned.collaborations`, plus
     * comptée « déplacée ».
     */
    public function test_un_repreneur_co_proprietaire_du_bien_laisse_la_collaboration_non_attribuee(): void
    {
        $bien = $this->bienDe($this->agency, $this->b);
        $duPartant = $this->collaborateur($bien, $this->leaver);
        PropertyCollaborator::query()->create([
            'property_id' => $bien->id, 'user_id' => $this->successor->id, 'role' => CollaboratorRole::CoOwner, 'invited_at' => now(),
        ]);

        $this->actingAsApi($this->admin)->apiPost($this->url('handover'), [
            'successors' => ['collaborations' => $this->successor->id],
            'leave_unassigned' => true,
        ])->assertOk()
            ->assertJsonPath('data.moved.collaborations', 1)
            ->assertJsonPath('data.unassigned.collaborations', 1);

        $this->assertDatabaseHas('property_collaborators', [
            'property_id' => $bien->id, 'user_id' => $this->successor->id, 'role' => 'co_owner',
        ]);
        $journal = Activity::query()->where('log_name', 'AgentHandover')->where('event', 'collaborations')->sole();
        $this->assertSame([$duPartant->id], $journal->properties['unassigned_ids']);
    }

    /**
     * TCK-1333 (P121.04, décision du porteur) — `leave_unassigned` avec `remove_after` : le retrait
     * ôte la marque d'agent principal de la ligne du retiré, sans supprimer la ligne. Le bien dont
     * le repreneur a été refusé est alors vraiment désassigné ; ce que le retiré garde encore est
     * compté à part.
     */
    public function test_le_retrait_ote_au_retire_la_marque_d_agent_principal(): void
    {
        $coProprietaire = $this->personnel($this->agency);
        PropertyCollaborator::query()->create([
            'property_id' => $this->deB->id, 'user_id' => $coProprietaire->id, 'role' => CollaboratorRole::CoOwner, 'invited_at' => now(),
        ]);
        $repreneurBailleur = $this->personnel($this->agency);
        OwnerProfile::factory()->create(['user_id' => $repreneurBailleur->id, 'agency_id' => $this->agency->id]);

        $this->actingAsApi($this->admin)->apiPost($this->url('handover'), [
            'successors' => [
                'responsible_properties' => $coProprietaire->id,
                'held_properties' => $repreneurBailleur->id,
            ],
            'leave_unassigned' => true,
            'remove_after' => true,
        ])->assertOk()
            ->assertJsonPath('data.removed', true)
            ->assertJsonPath('data.unassigned.responsible_properties', 1)
            ->assertJsonMissingPath('data.unassigned.held_properties')
            ->assertJsonPath('data.left_to_member.held_properties', 1)
            ->assertJsonMissingPath('data.left_to_member.responsible_properties')
            ->assertJsonPath('data.portfolio.responsible_properties', 0);

        $this->assertDatabaseHas('property_collaborators', [
            'property_id' => $this->deB->id, 'user_id' => $this->leaver->id, 'role' => 'agent', 'is_primary' => false,
        ]);
        $this->assertSame(0, PropertyCollaborator::query()->where('user_id', $this->leaver->id)->where('is_primary', true)->count());
        $this->assertSame($this->leaver->id, (int) $this->saisi->fresh()->user_id);
    }

    /**
     * TCK-1333 (P121.04) — sans retrait, le bien dont le repreneur a été refusé garde la marque du
     * partant : il lui est laissé, et la réponse le dit.
     */
    public function test_sans_retrait_le_bien_refuse_est_laisse_au_partant(): void
    {
        $coProprietaire = $this->personnel($this->agency);
        PropertyCollaborator::query()->create([
            'property_id' => $this->deB->id, 'user_id' => $coProprietaire->id, 'role' => CollaboratorRole::CoOwner, 'invited_at' => now(),
        ]);

        $this->actingAsApi($this->admin)->apiPost($this->url('handover'), [
            'successors' => ['responsible_properties' => $coProprietaire->id],
        ])->assertOk()
            ->assertJsonPath('data.left_to_member.responsible_properties', 1)
            ->assertJsonMissingPath('data.unassigned.responsible_properties');

        $this->assertSame($this->leaver->id, $this->contactDe($this->deB));
    }

    /** ADR-0036 question 2 — jamais d'un bailleur, jamais vers un bailleur. */
    public function test_les_biens_d_un_bailleur_ne_changent_jamais_de_titulaire(): void
    {
        // Le partant est aussi bailleur de l'agence : son bien n'est pas « saisi pour l'agence ».
        OwnerProfile::factory()->create(['user_id' => $this->leaver->id, 'agency_id' => $this->agency->id]);
        $this->actingAsApi($this->admin)->apiGet($this->url('portfolio'))
            ->assertJsonPath('data.portfolio.held_properties', 0);
        $this->actingAsApi($this->admin)->apiPost($this->url('handover'), ['successor_id' => $this->successor->id])
            ->assertOk();
        $this->assertSame($this->leaver->id, (int) $this->saisi->fresh()->user_id);
        $this->assertSame($this->successor->id, $this->contactDe($this->deB));

        // Un repreneur bailleur de l'agence ne reçoit pas le bien saisi : laissé au partant, compté
        // comme tel (TCK-1333, P121.04) et non « désassigné ».
        $autre = $this->personnel($this->agency);
        $saisiParAutre = $this->bienDe($this->agency, $autre);
        $repreneurBailleur = $this->personnel($this->agency);
        OwnerProfile::factory()->create(['user_id' => $repreneurBailleur->id, 'agency_id' => $this->agency->id]);
        $this->actingAsApi($this->admin)->apiPost($this->url('handover', $autre), [
            'successor_id' => $repreneurBailleur->id, 'leave_unassigned' => true,
        ])->assertOk()
            ->assertJsonPath('data.left_to_member.held_properties', 1)
            ->assertJsonMissingPath('data.unassigned.held_properties');
        $this->assertSame($autre->id, (int) $saisiParAutre->fresh()->user_id);
    }

    /** Un bien de B dont le partant n'est QUE collaborateur non marqué n'entre pas dans `responsible_properties`. */
    public function test_un_bien_sans_la_marque_du_partant_n_est_pas_un_bien_dont_il_est_responsable(): void
    {
        $autreBien = $this->bienDe($this->agency, $this->b);
        $marque = $this->personnel($this->agency);
        app(PrimaryAgentDesignator::class)->designate($autreBien, $this->collaborateur($autreBien, $marque), $this->admin);
        $this->collaborateur($autreBien, $this->leaver, '2025-01-01 09:00:00');

        $this->actingAsApi($this->admin)->apiGet($this->url('portfolio'))
            ->assertJsonPath('data.portfolio.responsible_properties', 1)
            ->assertJsonPath('data.portfolio.collaborations', 2);

        $this->actingAsApi($this->admin)->apiPost($this->url('handover'), ['successor_id' => $this->successor->id])->assertOk();
        $this->assertSame($marque->id, $this->contactDe($autreBien));
    }

    /** verif-603 m5 (V3) — un profil bailleur SUPPRIMÉ ne fait plus du partant un bailleur : son bien saisi se transmet. */
    public function test_un_profil_bailleur_supprime_n_exclut_pas_le_bien_saisi(): void
    {
        OwnerProfile::factory()->create(['user_id' => $this->leaver->id, 'agency_id' => $this->agency->id])->delete();

        $this->actingAsApi($this->admin)->apiGet($this->url('portfolio'))
            ->assertJsonPath('data.portfolio.held_properties', 1);
        $this->actingAsApi($this->admin)->apiPost($this->url('handover'), ['successor_id' => $this->successor->id])
            ->assertOk()->assertJsonPath('data.moved.held_properties', 1);
        $this->assertSame($this->successor->id, (int) $this->saisi->fresh()->user_id);
    }

    /**
     * Rejoue, dans la transaction de la passation, ce qu'une autre session validerait entre le verrou
     * des biens et leur traitement : `$apparition` s'exécute une fois, juste après ce verrou.
     */
    private function apresLeVerrouDesBiens(\Closure $apparition): void
    {
        $fait = false;
        DB::listen(function ($query) use (&$fait, $apparition) {
            if (! $fait && str_starts_with($query->sql, 'select "id" from "properties"') && str_contains($query->sql, 'for update')) {
                $fait = true;
                $apparition();
            }
        });
    }

    /**
     * verif-603 m3 (ADR-0059 §6) — une ligne du partant apparue après le verrou des biens, sur un bien
     * hors de l'ensemble : la traiter verrouillerait ce bien APRÈS des lignes (40P01 reproduit par
     * verif-603). La passation est refusée en 409 rejouable, et rien n'a bougé.
     */
    public function test_une_ligne_apparue_apres_le_verrou_refuse_la_passation(): void
    {
        $horsEnsemble = $this->bienDe($this->agency, $this->b);
        $leaver = $this->leaver;
        $this->apresLeVerrouDesBiens(fn () => PropertyCollaborator::query()->create([
            'property_id' => $horsEnsemble->id, 'user_id' => $leaver->id, 'role' => CollaboratorRole::Agent, 'invited_at' => now(),
        ]));

        $this->actingAsApi($this->admin)->apiPost($this->url('handover'), ['successor_id' => $this->successor->id])
            ->assertStatus(409)
            ->assertJsonPath('code', 'agency_member.handover_conflict');

        $this->assertSame($this->leaver->id, $this->contactDe($this->deB));
        $this->assertSame($this->leaver->id, (int) $this->saisi->fresh()->user_id);
        $this->assertSame(0, Activity::query()->where('log_name', 'AgentHandover')->count());
    }

    /** m3 — de même pour un bien saisi au nom du partant après le verrou. */
    public function test_un_bien_saisi_apres_le_verrou_refuse_la_passation(): void
    {
        $agency = $this->agency;
        $leaver = $this->leaver;
        $this->apresLeVerrouDesBiens(fn () => Property::factory()->create(['agency_id' => $agency->id, 'user_id' => $leaver->id]));

        $this->actingAsApi($this->admin)->apiPost($this->url('handover'), ['successor_id' => $this->successor->id])
            ->assertStatus(409)
            ->assertJsonPath('code', 'agency_member.handover_conflict');
        $this->assertSame($this->leaver->id, (int) $this->saisi->fresh()->user_id);
    }
}
