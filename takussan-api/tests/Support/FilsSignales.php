<?php

namespace Tests\Support;

use App\Models\Agency;
use App\Models\Conversation;
use App\Models\ConversationReport;
use App\Models\Customer;
use App\Models\Enums\ConversationType;
use App\Models\Property;
use App\Models\User;
use Tests\TestCase;

/**
 * TCK-3051 — un fil signalé et ses personnes, pour les tests de la file des signalements de
 * conversation : une agence, un bien, une agente, une cliente de l'agence (Aïssatou Ba).
 *
 * @phpstan-require-extends TestCase
 */
trait FilsSignales
{
    protected Agency $agence;

    protected Property $bien;

    protected User $agente;

    protected User $cliente;

    protected function poserLAgence(): void
    {
        $this->agence = Agency::factory()->create(['name' => 'Agence Teranga']);
        $this->bien = Property::factory()->create(['agency_id' => $this->agence->id, 'title' => 'Villa des Almadies']);
        $this->agente = User::factory()->create([
            'first_name' => 'Fatou', 'last_name' => 'Diop', 'email' => 'fatou.diop@exemple.sn', 'phone' => '+221770000011',
        ]);
        $this->materializeRoleProfile($this->agente, 'agent', $this->agence);
        $this->cliente = User::factory()->create([
            'first_name' => 'Aïssatou', 'last_name' => 'Ba', 'email' => 'aissatou.ba@exemple.sn', 'phone' => '+221770000022',
        ]);
        Customer::factory()->create([
            'user_id' => $this->cliente->id, 'agency_id' => $this->agence->id,
            'email' => 'fiche.client@exemple.sn', 'phone' => '+221770000033',
        ]);
    }

    /** @param list<User> $membres */
    protected function fil(array $membres, ConversationType $type = ConversationType::Direct, array $attributs = []): Conversation
    {
        $fil = Conversation::factory()->create(['type' => $type, 'property_id' => $this->bien->id, ...$attributs]);
        foreach ($membres as $membre) {
            $fil->participants()->attach($membre->id, ['role' => 'member', 'joined_at' => now()]);
        }

        return $fil;
    }

    protected function signaler(Conversation $fil, User $auteur, string $motif = 'harassment', ?string $commentaire = null, $quand = null): ConversationReport
    {
        $report = ConversationReport::factory()->create([
            'conversation_id' => $fil->id, 'reporter_id' => $auteur->id, 'reason' => $motif, 'comment' => $commentaire,
        ]);
        if ($quand !== null) {
            $report->forceFill(['created_at' => $quand, 'updated_at' => $quand])->save();
        }

        return $report;
    }
}
