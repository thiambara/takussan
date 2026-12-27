<?php

namespace Tests\Feature\Messaging;

use App\Models\Conversation;
use App\Models\ConversationParticipant;
use App\Models\Enums\ConversationStatus;
use App\Models\Enums\ConversationType;
use App\Models\Enums\MessageType;
use App\Models\Enums\ParticipantRole;
use App\Models\Message;
use App\Models\Property;
use App\Models\User;
use App\Services\Messaging\GroupConversationService;
use App\Services\Messaging\PropertyConversationResolver;
use App\Services\Messaging\SallesDuFil;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Support\ScenesDeSalles;
use Tests\TestCase;

/**
 * P252.05 (TCK-3102) — ce que retrouve qui entre ou revient dans un fil, par ses trois chemins : le groupe,
 * la salle, le fil de prospect transmis. Un cas neuf et un cas de retour par chemin.
 */
class EntreeDansLeFilTest extends TestCase
{
    use RefreshDatabase, ScenesDeSalles;

    private function ecrire(Conversation $fil, User $auteur, int $n): void
    {
        for ($i = 0; $i < $n; $i++) {
            $message = Message::create(['conversation_id' => $fil->id, 'sender_id' => $auteur->id, 'content' => "m{$i}", 'type' => MessageType::Text->value]);
            $message->forceFill(['created_at' => now()->subHours(2)])->save();
        }
    }

    private function participation(Conversation $fil, User $user): ConversationParticipant
    {
        return ConversationParticipant::query()->where('conversation_id', $fil->id)->where('user_id', $user->id)->sole();
    }

    /** Rappel à cinq jours, « Traité », sourdine et archivage ; une lecture ancienne. */
    private function poserLesEtats(Conversation $fil, User $user): void
    {
        $this->participation($fil, $user)->forceFill([
            'last_read_at' => now()->subDays(3),
            'snoozed_until' => now()->addDays(5),
            'handled_at' => now()->subDay(),
            'archived_at' => now()->subDay(),
            'is_muted' => true,
        ])->save();
    }

    private function assertRepartANeuf(Conversation $fil, User $user): void
    {
        $p = $this->participation($fil, $user);
        $this->assertNull($p->left_at);
        $this->assertNull($p->snoozed_until, 'rappel');
        $this->assertNull($p->handled_at, '« Traité »');
        $this->assertNull($p->archived_at, 'archivage');
        $this->assertFalse($p->is_muted, 'sourdine');
    }

    private function nonLus(Conversation $fil, User $user): int
    {
        Sanctum::actingAs($user);
        $ligne = collect($this->getJson('/api/conversations')->assertOk()->json('data'))->firstWhere('id', $fil->id);
        $this->assertNotNull($ligne, 'le fil est dans la liste');

        return $ligne['unread_count'];
    }

    /** @param list<User> $membres */
    private function groupe(User $admin, array $membres): Conversation
    {
        $fil = Conversation::create([
            'type' => ConversationType::Group->value,
            'status' => ConversationStatus::Active->value,
            'subject' => 'Chantier',
            'created_by' => $admin->id,
        ]);
        $fil->participants()->attach($admin->id, ['role' => ParticipantRole::Admin->value, 'joined_at' => now()]);
        foreach ($membres as $membre) {
            $fil->participants()->attach($membre->id, ['role' => ParticipantRole::Member->value, 'joined_at' => now()]);
        }

        return $fil;
    }

    public function test_groupe_un_arrivant_voit_l_historique_deja_lu(): void
    {
        [$admin, $b, $arrivant] = User::factory()->count(3)->create()->all();
        $fil = $this->groupe($admin, [$b]);
        $this->ecrire($fil, $b, 5);

        $this->assertSame([$arrivant->id], app(GroupConversationService::class)->addParticipants($fil, $admin, [$arrivant->id]));

        $this->assertSame(0, $this->nonLus($fil, $arrivant));
        $contenus = collect($this->getJson("/api/conversations/{$fil->id}/messages")->assertOk()->json('data'))->where('type', 'text');
        $this->assertCount(5, $contenus, 'il voit tout l’historique');
    }

    public function test_groupe_un_membre_qui_revient_repart_a_neuf(): void
    {
        [$admin, $b, $revenant] = User::factory()->count(3)->create()->all();
        $fil = $this->groupe($admin, [$b, $revenant]);
        $this->poserLesEtats($fil, $revenant);
        $groupes = app(GroupConversationService::class);
        $groupes->removeParticipant($fil, $admin, $revenant);
        $this->ecrire($fil, $b, 1);

        $groupes->addParticipants($fil, $admin, [$revenant->id]);

        $this->assertRepartANeuf($fil, $revenant);
        $this->assertSame(0, $this->nonLus($fil, $revenant));
    }

    public function test_salle_un_nouveau_membre_garde_l_historique_non_lu(): void
    {
        ['lease' => $bail, 'tenant' => $locataire, 'agency' => $agence] = $this->sceneDuBail();
        $salle = app(SallesDuFil::class)->ouvrir($bail);
        $this->ecrire($salle, $locataire, 2);
        $nouveau = $this->agentDe($agence);

        $bail->update(['agent_id' => $nouveau->id]);
        app(SallesDuFil::class)->synchroniser($salle, $bail->fresh());

        $this->assertSame(2, $this->nonLus($salle, $nouveau));
    }

    public function test_salle_un_membre_qui_revient_repart_a_neuf(): void
    {
        ['lease' => $bail, 'agent' => $agent, 'tenant' => $locataire, 'agency' => $agence] = $this->sceneDuBail();
        $salles = app(SallesDuFil::class);
        $salle = $salles->ouvrir($bail);
        $this->poserLesEtats($salle, $agent);
        $bail->update(['agent_id' => $this->agentDe($agence)->id]);
        $salles->synchroniser($salle, $bail->fresh());
        $this->assertNotNull($this->participation($salle, $agent)->left_at, 'parti');
        $this->ecrire($salle, $locataire, 1);

        $bail->update(['agent_id' => $agent->id]);
        $salles->synchroniser($salle, $bail->fresh());

        $this->assertRepartANeuf($salle, $agent);
        $this->assertSame(0, $this->nonLus($salle, $agent));
    }

    public function test_prospect_le_fil_transmis_reste_non_lu_pour_un_nouveau_comme_pour_un_revenant(): void
    {
        [$prospect, $ancien, $relais] = User::factory()->count(3)->create()->all();
        $bien = Property::factory()->published()->create(['user_id' => $ancien->id]);
        $resolver = app(PropertyConversationResolver::class);
        $fil = $resolver->firstOrCreate($bien, $prospect, $ancien);
        $this->ecrire($fil, $prospect, 2);
        $this->poserLesEtats($fil, $ancien);

        $resolver->transmit($fil, $relais);
        $this->assertNull($this->participation($fil, $relais)->last_read_at);

        $resolver->transmit($fil, $ancien);
        $this->assertRepartANeuf($fil, $ancien);
        $this->assertNull($this->participation($fil, $ancien)->last_read_at);
        $this->assertSame(2, $this->nonLus($fil, $ancien));
    }

    public function test_un_participant_deja_actif_n_est_pas_touche(): void
    {
        [$admin, $b] = User::factory()->count(2)->create()->all();
        $fil = $this->groupe($admin, [$b]);
        $this->poserLesEtats($fil, $b);

        $this->assertSame([], app(GroupConversationService::class)->addParticipants($fil, $admin, [$b->id]));

        $this->assertTrue($this->participation($fil, $b)->is_muted);
        $this->assertNotNull($this->participation($fil, $b)->snoozed_until);
    }
}
