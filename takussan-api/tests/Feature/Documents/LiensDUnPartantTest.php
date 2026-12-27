<?php

namespace Tests\Feature\Documents;

use App\Models\Agency;
use App\Models\Customer;
use App\Models\Document;
use App\Models\DocumentShareLink;
use App\Models\Enums\DocumentType;
use App\Models\Property;
use App\Models\User;
use App\Services\Agency\AgentPortfolio;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Spatie\Activitylog\Models\Activity;
use Tests\ApiTestCase;

/**
 * P275.07 (TCK-3341 ; ADR-0099, amendement du 2026-12-23, § 4) — la passation d'un partant montre, à part du
 * portefeuille, les liens de partage encore ouverts qu'il a créés sur les pièces de l'agence, et propose de les révoquer.
 */
class LiensDUnPartantTest extends ApiTestCase
{
    use RefreshDatabase;

    private Agency $agence;

    private User $admin;

    private User $partant;

    private Property $bien;

    protected function setUp(): void
    {
        parent::setUp();

        $this->agence = Agency::factory()->create();
        $this->admin = User::factory()->create(['two_factor_enabled' => true, 'two_factor_secret' => self::TEST_TWO_FACTOR_SECRET]);
        $this->materializeRoleProfile($this->admin, 'agency_admin', $this->agence);
        $this->partant = User::factory()->create();
        $this->materializeRoleProfile($this->partant, 'agent', $this->agence);
        $this->bien = Property::factory()->create(['agency_id' => $this->agence->id, 'user_id' => $this->admin->id]);
    }

    /** @param array<string, mixed> $plus */
    private function lien(User $auteur, ?Model $porteur = null, array $plus = []): DocumentShareLink
    {
        $porteur ??= $this->bien;
        $document = Document::query()->create([
            'documentable_id' => $porteur->getKey(),
            'documentable_type' => $porteur::class,
            'uploaded_by' => $this->admin->id,
            'name' => 'Contrat',
            'type' => DocumentType::Other,
        ]);

        return DocumentShareLink::query()->create($plus + [
            'document_id' => $document->id,
            'created_by_id' => $auteur->id,
            'token' => Str::random(43),
            'expires_at' => now()->addYear(),
            'downloads_count' => 0,
        ]);
    }

    private function ouvrir(DocumentShareLink $lien): TestResponse
    {
        $this->app['auth']->forgetGuards();

        return $this->getJson("/api/share/{$lien->token}");
    }

    /** @param array<string, mixed> $corps */
    private function retirer(array $corps = []): TestResponse
    {
        return $this->actingAsApi($this->admin)
            ->deleteJson("/api/agencies/{$this->agence->id}/members/{$this->partant->id}", $corps);
    }

    public function test_la_passation_compte_ses_liens_encore_ouverts_a_part_du_portefeuille(): void
    {
        $ailleurs = Property::factory()->create(['agency_id' => Agency::factory()->create()->id]);
        $enCorbeille = Property::factory()->create(['agency_id' => $this->agence->id]);
        $this->lien($this->partant);
        $this->lien($this->partant, Customer::factory()->create(['agency_id' => $this->agence->id]), ['expires_at' => null]);
        $this->lien($this->partant, plus: ['max_downloads' => 3, 'downloads_count' => 2]);
        // Fermés, d'une autre agence, ou d'un collègue : hors du compte.
        $this->lien($this->partant, plus: ['revoked_at' => now()]);
        $this->lien($this->partant, plus: ['expires_at' => now()->subMinute()]);
        $this->lien($this->partant, plus: ['max_downloads' => 3, 'downloads_count' => 3]);
        $this->lien($this->partant, $ailleurs);
        $this->lien($this->partant)->document->delete();
        $surUnBienSupprime = $this->lien($this->partant, $enCorbeille);
        Property::withoutEvents(fn () => $enCorbeille->delete());
        $this->ouvrir($surUnBienSupprime)->assertStatus(410);
        $this->lien($this->admin);

        $reponse = $this->actingAsApi($this->admin)
            ->getJson("/api/agencies/{$this->agence->id}/members/{$this->partant->id}/portfolio")
            ->assertOk()->assertJsonPath('data.traces.open_share_links', 3);

        $this->assertSame(0, array_sum($reponse->json('data.portfolio')), 'le portefeuille ne les compte pas');
        $this->assertNotContains('open_share_links', AgentPortfolio::TRANSFERABLE);
    }

    public function test_case_cochee_ses_liens_sont_revoques_un_par_un_et_journalises(): void
    {
        $siens = [$this->lien($this->partant), $this->lien($this->partant)];
        $collegue = $this->lien($this->admin);
        $ailleurs = $this->lien($this->partant, Property::factory()->create(['agency_id' => Agency::factory()->create()->id]));

        $this->retirer(['revoke_share_links' => true])->assertOk()->assertJsonPath('data.traces.share_links_revoked', 2);

        foreach ($siens as $lien) {
            $this->ouvrir($lien)->assertStatus(410)->assertJsonPath('code', 'share_link.revoked');
        }
        $this->ouvrir($collegue)->assertOk();
        $this->ouvrir($ailleurs)->assertOk();
        $journal = Activity::query()->where('event', 'share_link_revoked')->get();
        $this->assertEqualsCanonicalizing([$siens[0]->id, $siens[1]->id], $journal->pluck('subject_id')->map(fn ($id) => (int) $id)->all());
        $this->assertSame([$this->admin->id], $journal->pluck('causer_id')->map(fn ($id) => (int) $id)->unique()->values()->all());
        $this->assertStringNotContainsString($siens[0]->token, (string) $journal->toJson());
    }

    public function test_case_decochee_ses_liens_restent_ouverts_et_le_retrait_passe(): void
    {
        $lien = $this->lien($this->partant);

        $this->retirer()->assertOk()->assertJsonPath('data.traces.share_links_revoked', 0);

        $this->ouvrir($lien)->assertOk();
    }

    public function test_la_passation_les_revoque_aussi(): void
    {
        $lien = $this->lien($this->partant);

        $this->actingAsApi($this->admin)
            ->postJson("/api/agencies/{$this->agence->id}/members/{$this->partant->id}/handover", [
                'successor_id' => $this->admin->id, 'remove_after' => true, 'revoke_share_links' => true,
            ])->assertOk()->assertJsonPath('data.traces.share_links_revoked', 1);

        $this->ouvrir($lien)->assertStatus(410);
    }

    /** Comme l'aveu `leave_unassigned` (TCK-612) : une URL ne révoque rien que personne n'a coché. */
    public function test_l_url_ne_revoque_rien(): void
    {
        $lien = $this->lien($this->partant);

        $this->actingAsApi($this->admin)
            ->deleteJson("/api/agencies/{$this->agence->id}/members/{$this->partant->id}?revoke_share_links=1")->assertOk();

        $this->ouvrir($lien)->assertOk();
    }
}
