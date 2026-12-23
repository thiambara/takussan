<?php

namespace Tests\Feature\Agency;

use App\Models\Agency;
use App\Models\Conversation;
use App\Models\ConversationParticipant;
use App\Models\Enums\ConversationStatus;
use App\Models\Enums\ConversationType;
use App\Models\Enums\MessageType;
use App\Models\Enums\ParticipantRole;
use App\Models\Lease;
use App\Models\Message;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\User;
use App\Services\Agency\AgencyMemberRemovalService;
use App\Services\Membership\TeamMemberSuspensionService;
use App\Support\TempsReel\CodeDeSignal;
use App\Support\TempsReel\TempsReel;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Support\MaintenanceActors;
use Tests\TestCase;

/**
 * P252.03 (TCK-3100) — le groupe d'une agence garde un administrateur quand celui qui l'administrait seul
 * est retiré de l'agence (à un collègue présent, sinon au bailleur, sinon au plus ancien participant), ou
 * suspendu (à un collègue présent seulement).
 */
class RelaisDAdministrateurDuGroupeTest extends TestCase
{
    use MaintenanceActors, RefreshDatabase;

    private Agency $agence;

    private Lease $bail;

    private User $agent;

    private User $locataire;

    private User $bailleur;

    private User $direction;

    protected function setUp(): void
    {
        parent::setUp();
        ['agency' => $this->agence, 'property' => $bien, 'tenant' => $this->locataire, 'landlord' => $this->bailleur] = $this->maintenanceScenario();
        $this->bail = Lease::query()->where('property_id', $bien->id)->sole();
        $this->bail->forceFill(['agency_id' => $this->agence->id])->save();
        $this->agent = $this->agentOf($this->agence);
        $this->direction = User::factory()->create();
        AgencyAdminProfile::query()->create(['user_id' => $this->direction->id, 'agency_id' => $this->agence->id]);
    }

    /**
     * Un groupe du bail, `$agent` seul administrateur ; les autres membres du plus ancien au plus récent.
     *
     * @param  list<User>  $membres
     */
    private function groupe(array $membres): Conversation
    {
        $fil = Conversation::create([
            'type' => ConversationType::Group->value,
            'status' => ConversationStatus::Active->value,
            'subject' => 'Bail',
            'created_by' => $this->agent->id,
            'lease_id' => $this->bail->id,
            'property_id' => $this->bail->property_id,
        ]);
        $fil->participants()->attach($this->agent->id, ['role' => ParticipantRole::Admin->value, 'joined_at' => now()->subDays(30)]);
        foreach ($membres as $i => $membre) {
            $fil->participants()->attach($membre->id, ['role' => ParticipantRole::Member->value, 'joined_at' => now()->subDays(20 - $i)]);
        }

        return $fil;
    }

    private function retirer(): void
    {
        app(AgencyMemberRemovalService::class)->remove($this->agence, $this->agent, $this->direction, leaveUnassigned: true);
    }

    private function suspendre(User $membre): void
    {
        app(TeamMemberSuspensionService::class)->suspend($this->agence, $membre, $this->direction);
    }

    /** @return list<int> */
    private function administrateurs(Conversation $fil): array
    {
        return ConversationParticipant::query()
            ->where('conversation_id', $fil->id)
            ->where('role', ParticipantRole::Admin->value)
            ->whereNull('left_at')
            ->orderBy('user_id')
            ->pluck('user_id')
            ->all();
    }

    private function avis(Conversation $fil): array
    {
        return Message::query()->where('conversation_id', $fil->id)->where('type', MessageType::System->value)->get()->all();
    }

    public function test_retire_le_role_passe_au_plus_ancien_collegue_actif_du_groupe_et_l_avis_est_ecrit(): void
    {
        [$ancien, $recent] = [$this->agentOf($this->agence), $this->agentOf($this->agence)];
        // Le bailleur et le locataire sont là depuis plus longtemps : le collègue passe quand même avant eux.
        $fil = $this->groupe([$this->locataire, $this->bailleur, $ancien, $recent]);
        TempsReel::fake();

        $this->retirer();

        $this->assertSame([$ancien->id], $this->administrateurs($fil));
        $avis = $this->avis($fil);
        $this->assertCount(1, $avis);
        $this->assertSame('participant_removed', $avis[0]->metadata['event']);
        $this->assertSame($this->agent->id, $avis[0]->metadata['target_id']);
        $this->assertTrue($avis[0]->metadata['self_leave'], '« X a quitté le groupe », pas « Y a retiré X »');
        TempsReel::assertSignale(CodeDeSignal::MessageCreated, "sujet.conversation.{$fil->id}", "conversation:{$fil->id}", 1);

        Sanctum::actingAs($ancien->fresh());
        $this->patchJson("/api/conversations/{$fil->id}", ['subject' => 'Bail repris'])->assertOk();
    }

    public function test_retire_un_collegue_suspendu_ne_recoit_pas_le_role_le_bailleur_si(): void
    {
        $suspendu = $this->agentOf($this->agence);
        $fil = $this->groupe([$suspendu, $this->locataire, $this->bailleur]);
        $this->suspendre($suspendu);

        $this->retirer();

        $this->assertSame([$this->bailleur->id], $this->administrateurs($fil));
    }

    public function test_retire_un_co_administrateur_suspendu_ne_compte_pas_le_role_passe(): void
    {
        $suspendu = $this->agentOf($this->agence);
        $fil = $this->groupe([$suspendu, $this->locataire]);
        $fil->participants()->updateExistingPivot($suspendu->id, ['role' => ParticipantRole::Admin->value]);
        $this->suspendre($suspendu);

        $this->retirer();

        $this->assertContains($this->locataire->id, $this->administrateurs($fil), 'le suspendu ne lit plus le fil : il n’administre plus rien');
    }

    public function test_retire_sans_collegue_ni_bailleur_le_role_passe_au_plus_ancien_participant(): void
    {
        $autre = User::factory()->create();
        $fil = $this->groupe([$this->locataire, $autre]);

        $this->retirer();

        $this->assertSame([$this->locataire->id], $this->administrateurs($fil));
    }

    public function test_retire_un_autre_administrateur_reste_le_seul_et_l_avis_est_ecrit(): void
    {
        $collegue = $this->agentOf($this->agence);
        $fil = $this->groupe([$collegue, $this->locataire]);
        $fil->participants()->updateExistingPivot($this->locataire->id, ['role' => ParticipantRole::Admin->value]);

        $this->retirer();

        $this->assertSame([$this->locataire->id], $this->administrateurs($fil));
        $this->assertCount(1, $this->avis($fil));
    }

    public function test_retire_seul_dans_le_groupe_personne_n_herite_et_rien_n_echoue(): void
    {
        $fil = $this->groupe([]);

        $this->retirer();

        $this->assertSame([], $this->administrateurs($fil));
        $this->assertNotNull($fil->participants()->where('users.id', $this->agent->id)->first()->pivot->left_at);
    }

    public function test_suspendu_le_role_passe_au_collegue_et_le_suspendu_reste_participant(): void
    {
        $collegue = $this->agentOf($this->agence);
        $fil = $this->groupe([$this->locataire, $this->bailleur, $collegue]);

        $this->suspendre($this->agent);

        $this->assertSame([$collegue->id], $this->administrateurs($fil));
        $this->assertNull($fil->participants()->where('users.id', $this->agent->id)->first()->pivot->left_at);
        $this->assertSame([], $this->avis($fil), 'il n’a pas quitté le groupe');
    }

    public function test_suspendu_sans_collegue_rien_ne_change(): void
    {
        $fil = $this->groupe([$this->locataire, $this->bailleur]);

        $this->suspendre($this->agent);

        $this->assertSame([$this->agent->id], $this->administrateurs($fil));
        $this->assertSame([], $this->avis($fil));
    }

    public function test_suspendu_avec_un_autre_administrateur_rien_ne_change(): void
    {
        $collegue = $this->agentOf($this->agence);
        $fil = $this->groupe([$collegue, $this->locataire]);
        $fil->participants()->updateExistingPivot($this->locataire->id, ['role' => ParticipantRole::Admin->value]);

        $this->suspendre($this->agent);

        $attendus = [$this->agent->id, $this->locataire->id];
        sort($attendus);
        $this->assertSame($attendus, $this->administrateurs($fil));
    }

    public function test_suspendu_un_groupe_hors_de_l_agence_n_est_pas_touche(): void
    {
        $collegue = $this->agentOf($this->agence);
        $fil = $this->groupe([$collegue]);
        $fil->forceFill(['lease_id' => null, 'property_id' => null])->save();

        $this->suspendre($this->agent);

        $this->assertSame([$this->agent->id], $this->administrateurs($fil), 'il lit et administre encore ce groupe');
    }
}
