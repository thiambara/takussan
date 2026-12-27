<?php

namespace Tests\Feature\Messaging;

use App\Models\Agency;
use App\Models\Message;
use App\Models\User;
use App\Support\TempsReel\TempsReel;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Queue;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * TCK-3106 (P252.04, décision du porteur du 2026-12-23) — « Lu » veut dire affiché : l'écran envoie
 * `last_seen_message_id`, et `last_read_at` avance au `created_at` de ce message, jamais au-delà ni en arrière.
 * Répondre suit la même règle. Sans identifiant, `now()`, comme avant.
 */
class LuVeutDireAfficheTest extends TestCase
{
    use RefreshDatabase;

    private User $auteur;

    private User $lecteur;

    private int $fil;

    private int $affiche;

    /** « Un » est à l'écran du lecteur ; « Deux » arrive une minute après, sans y être. */
    protected function setUp(): void
    {
        parent::setUp();
        Queue::fake();
        $agence = Agency::factory()->create();
        $this->auteur = User::factory()->create();
        $this->lecteur = User::factory()->create();
        $this->materializeRoleProfile($this->auteur, 'agent', $agence);
        $this->materializeRoleProfile($this->lecteur, 'agent', $agence);

        Sanctum::actingAs($this->auteur);
        $this->fil = $this->postJson('/api/conversations', [
            'participants' => [$this->lecteur->id],
            'initial_message' => 'Un',
        ])->assertCreated()->json('data.id');
        $this->affiche = (int) Message::query()->where('conversation_id', $this->fil)->value('id');

        $this->travel(1)->minutes();
        $this->postJson("/api/conversations/{$this->fil}/messages", ['content' => 'Deux'])->assertCreated();
        $this->travel(1)->minutes();
        Sanctum::actingAs($this->lecteur);
    }

    /** @return array{0: int, 1: array<string, bool>} les non-lus du lecteur, et la coche de chaque message de l'auteur */
    private function etat(): array
    {
        Sanctum::actingAs($this->lecteur);
        $nonLus = (int) $this->getJson('/api/conversations')->assertOk()->json('data.0.unread_count');
        Sanctum::actingAs($this->auteur);
        $coches = collect($this->getJson("/api/conversations/{$this->fil}/messages")->assertOk()->json('data'))
            ->where('sender_id', $this->auteur->id)->pluck('read_by_recipient', 'content')->sortKeys()->all();
        Sanctum::actingAs($this->lecteur);

        return [$nonLus, $coches];
    }

    public function test_un_message_posterieur_a_celui_affiche_reste_non_lu_et_sans_coche(): void
    {
        $un = Message::query()->findOrFail($this->affiche);
        $this->putJson("/api/conversations/{$this->fil}/read", ['last_seen_message_id' => $this->affiche])
            ->assertOk()
            ->assertJsonPath('data.last_read_at', $un->created_at->toIso8601String());

        $this->assertSame([1, ['Deux' => false, 'Un' => true]], $this->etat());
    }

    public function test_repondre_ne_marque_pas_lu_un_message_non_affiche(): void
    {
        $this->postJson("/api/conversations/{$this->fil}/messages", ['content' => 'Ma réponse', 'last_seen_message_id' => $this->affiche])
            ->assertCreated();

        $this->assertSame([1, ['Deux' => false, 'Un' => true]], $this->etat());
    }

    public function test_la_lecture_ne_recule_jamais_et_ne_signale_que_ce_qui_change(): void
    {
        $this->putJson("/api/conversations/{$this->fil}/read")->assertOk();
        $lecture = $this->lecture();

        TempsReel::fake();
        $this->putJson("/api/conversations/{$this->fil}/read", ['last_seen_message_id' => $this->affiche])
            ->assertOk()
            ->assertJsonPath('data.last_read_at', $lecture);
        TempsReel::assertRienSignale();
        $this->postJson("/api/conversations/{$this->fil}/messages", ['content' => 'Ma réponse', 'last_seen_message_id' => $this->affiche])
            ->assertCreated();

        $this->assertSame($lecture, $this->lecture());
        $this->assertSame([0, ['Deux' => true, 'Un' => true]], $this->etat());
    }

    public function test_sans_identifiant_lire_et_repondre_marquent_tout_lu(): void
    {
        $this->putJson("/api/conversations/{$this->fil}/read")->assertOk();
        $this->assertSame([0, ['Deux' => true, 'Un' => true]], $this->etat());

        Sanctum::actingAs($this->auteur);
        $this->travel(1)->minutes();
        $this->postJson("/api/conversations/{$this->fil}/messages", ['content' => 'Trois'])->assertCreated();
        $this->travel(1)->minutes();
        Sanctum::actingAs($this->lecteur);
        $this->postJson("/api/conversations/{$this->fil}/messages", ['content' => 'Ma réponse'])->assertCreated();
        $this->assertSame([0, ['Deux' => true, 'Trois' => true, 'Un' => true]], $this->etat());
    }

    /** Supprimé entre l'affichage et l'envoi : la réponse part, et la lecture va jusqu'à lui. */
    public function test_le_message_affiche_puis_supprime_ne_bloque_ni_la_lecture_ni_la_reponse(): void
    {
        Message::query()->findOrFail($this->affiche)->delete();

        $this->postJson("/api/conversations/{$this->fil}/messages", ['content' => 'Ma réponse', 'last_seen_message_id' => $this->affiche])
            ->assertCreated();
        $this->assertNotNull($this->lecture());
        $this->assertSame([1, ['Deux' => false]], $this->etat());
    }

    public function test_un_identifiant_mal_forme_est_refuse_et_un_etranger_reste_dehors(): void
    {
        $this->putJson("/api/conversations/{$this->fil}/read", ['last_seen_message_id' => 'abc'])
            ->assertUnprocessable()->assertJsonValidationErrors('last_seen_message_id');

        Sanctum::actingAs(User::factory()->create());
        $this->putJson("/api/conversations/{$this->fil}/read", ['last_seen_message_id' => 'abc'])->assertForbidden();
    }

    private function lecture(): ?string
    {
        $participants = $this->getJson("/api/conversations/{$this->fil}?include=participants")->assertOk()->json('data.participants');

        return collect($participants)->firstWhere('user_id', $this->lecteur->id)['last_read_at'];
    }
}
