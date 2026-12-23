<?php

namespace Tests\Feature\Api\Admin;

use App\Models\Customer;
use App\Models\Enums\ConversationType;
use App\Models\Enums\PlatformProfileLevel;
use App\Models\Lease;
use App\Models\Message;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\ApiTestCase;
use Tests\Support\FilsSignales;
use Tests\Support\OperateursPlateforme;

/**
 * TCK-3051 (ADR-0114 § 2, ADR-0142 § 5) — la file des signalements de conversation ne rend JAMAIS le
 * contenu du fil (messages, aperçu du dernier message, titre du fil) ni aucune coordonnée (e-mail,
 * téléphone) d'un signalant, d'un participant, d'un client ou de l'opérateur — ni dans la lecture
 * (ouverte comme traitée), ni dans la réponse de la décision, ni dans le journal.
 */
class ConversationReportNoLeakTest extends ApiTestCase
{
    use FilsSignales;
    use OperateursPlateforme;
    use RefreshDatabase;

    public function test_ac2_ac3_no_message_content_and_no_contact_anywhere(): void
    {
        $this->poserLAgence();
        $locataire = User::factory()->create(['email' => 'locataire@exemple.sn', 'phone' => '+221770000044']);
        $bail = Lease::factory()->create([
            'property_id' => $this->bien->id,
            'agency_id' => $this->agence->id,
            'tenant_id' => Customer::factory()->create([
                'user_id' => $locataire->id, 'agency_id' => $this->agence->id,
                'email' => 'fiche.locataire@exemple.sn', 'phone' => '+221770000055',
            ])->id,
        ]);
        $fil = $this->fil([$this->cliente, $this->agente, $locataire], ConversationType::Group, [
            'lease_id' => $bail->id,
            'subject' => 'ZZ-SUJET',
            'last_message_preview' => 'ZZ-CONTENU-SECRET aperçu',
        ]);
        Message::factory()->create(['conversation_id' => $fil->id, 'sender_id' => $this->agente->id, 'content' => 'ZZ-CONTENU-SECRET message']);
        $this->signaler($fil, $this->cliente, 'harassment', 'Il insiste après mon refus.');
        $this->signaler($fil, $locataire, 'fraud');
        // Un antécédent de l'agente, pour que `prior` porte des personnes aussi.
        $autre = $this->fil([User::factory()->create(['email' => 'autre@exemple.sn', 'phone' => '+221770000066']), $this->agente], ConversationType::Direct, [
            'subject' => 'ZZ-SUJET', 'last_message_preview' => 'ZZ-CONTENU-SECRET',
        ]);
        $this->signaler($autre, $autre->participants()->where('users.id', '!=', $this->agente->id)->first(), 'spam', null, now()->subDays(3));

        $operateur = $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);

        // Le journal d'avant (créations des fixtures) n'est pas celui de la console.
        $journalAvant = (int) DB::table('activity_log')->max('id');
        $reponses = [];
        $lecture = $this->getJson('/api/admin/conversation-reports?per_page=50')->assertOk();
        $this->assertSame('tenant', collect($lecture->json('data'))->firstWhere('conversation.id', $fil->id)['participants'][2]['role']);
        $this->assertSame($bail->id, collect($lecture->json('data'))->firstWhere('conversation.id', $fil->id)['conversation']['lease']['id']);
        $this->assertNotEmpty(collect($lecture->json('data'))->firstWhere('conversation.id', $fil->id)['prior']);
        $reponses[] = $lecture->getContent();
        $reponses[] = $this->postJson("/api/admin/conversation-reports/conversations/{$fil->id}/handle", [
            'outcome' => 'property_withdrawn', 'note' => 'Bien retiré du site par la fiche.',
        ])->assertOk()->getContent();
        $reponses[] = $this->getJson('/api/admin/conversation-reports?filter[status]=handled')->assertOk()->getContent();
        $journal = DB::table('activity_log')->where('id', '>', $journalAvant)->get()->map(fn ($row) => json_encode($row))->implode("\n");
        $this->assertStringContainsString('conversation_reports_handled', $journal);

        $coordonnees = User::query()->get(['email', 'phone'])->toBase()
            ->concat(Customer::query()->get(['email', 'phone']))
            ->flatMap(fn ($p) => [$p->email, $p->phone])
            ->filter()->unique()->values();
        $this->assertContains($operateur->email, $coordonnees);
        $this->assertGreaterThanOrEqual(12, $coordonnees->count());

        foreach ([...$reponses, $journal] as $texte) {
            $this->assertStringNotContainsString('ZZ-CONTENU-SECRET', $texte);
            $this->assertStringNotContainsString('ZZ-SUJET', $texte);
            foreach ($coordonnees as $valeur) {
                $this->assertStringNotContainsString($valeur, $texte);
                // Le téléphone se lit aussi échappé dans le JSON (`+`, `+` brut), et sans indicatif.
                $this->assertStringNotContainsString(ltrim((string) $valeur, '+'), $texte);
            }
        }
    }
}
