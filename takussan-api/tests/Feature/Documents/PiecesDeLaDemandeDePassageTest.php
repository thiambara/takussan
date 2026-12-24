<?php

namespace Tests\Feature\Documents;

use App\Models\Agency;
use App\Models\AgencyUpgradeRequest;
use App\Models\Customer;
use App\Models\Document;
use App\Models\DocumentShareLink;
use App\Models\Enums\AgentProfileStatus;
use App\Models\Inventory;
use App\Models\Lease;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\Property;
use App\Models\User;
use App\Policies\DocumentPolicy;
use App\Services\Model\DocumentShareLinkService;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Auth;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * TCK-3321 (P273.04) — les pièces d'une demande de passage en agence se lisent et se partagent par les seuls lecteurs
 * de la demande ; et, pour tout porteur, qui ne lit pas un document n'en publie pas de lien.
 */
class PiecesDeLaDemandeDePassageTest extends TestCase
{
    use RefreshDatabase;

    private Agency $agence;

    private User $deposant;

    private User $second;

    private User $agent;

    private Document $statuts;

    protected function setUp(): void
    {
        parent::setUp();
        $this->agence = Agency::factory()->create();
        [$this->deposant, $this->second, $this->agent] = User::factory()->count(3)->create()->all();
        foreach ([$this->deposant, $this->second] as $admin) {
            AgencyAdminProfile::query()->create(['user_id' => $admin->id, 'agency_id' => $this->agence->id]);
        }
        AgentProfile::query()->create(['user_id' => $this->agent->id, 'agency_id' => $this->agence->id]);
        $this->statuts = $this->piece(AgencyUpgradeRequest::factory()->create([
            'agency_id' => $this->agence->id, 'submitted_by' => $this->deposant->id,
        ]), $this->deposant);
        $this->statuts->addMedia(UploadedFile::fake()->createWithContent('statuts.pdf', 'statuts'))->toMediaCollection('file');
    }

    private function piece(Model $porteur, User $auteur): Document
    {
        return Document::factory()->create([
            'documentable_type' => $porteur::class, 'documentable_id' => $porteur->getKey(), 'uploaded_by' => $auteur->id,
        ]);
    }

    private function connecter(User $user): void
    {
        Auth::forgetGuards();
        Sanctum::actingAs($user->fresh());
    }

    private function url(string $suite = ''): string
    {
        return "/api/documents/{$this->statuts->id}{$suite}";
    }

    public function test_un_agent_ne_lit_ni_ne_publie_les_statuts(): void
    {
        $lien = app(DocumentShareLinkService::class)->create($this->statuts, $this->deposant);
        $this->connecter($this->agent);

        $this->getJson($this->url())->assertForbidden();
        $this->getJson($this->url('/share-links'))->assertForbidden()->assertDontSee($lien->token);
        $this->postJson($this->url('/share'), [])->assertForbidden();
        $this->deleteJson($this->url("/share/{$lien->id}"))->assertForbidden();
        $this->assertSame(1, DocumentShareLink::query()->count());
    }

    public function test_un_second_administrateur_les_lit_et_les_partage(): void
    {
        foreach ([$this->second, $this->deposant] as $admin) {
            $this->connecter($admin);
            $this->getJson($this->url())->assertOk()->assertJsonPath('data.abilities.share', true);
            $this->getJson($this->url('/share-links'))->assertOk();
            $this->postJson($this->url('/share'), [])->assertCreated();
        }
        // Lire et partager, rien de plus : ni modifier la pièce d'un autre, ni en joindre une.
        $this->assertFalse($this->second->can('update', $this->statuts));
        $this->assertFalse(app(DocumentPolicy::class)->attachTo($this->second, $this->statuts->documentable));
    }

    public function test_le_deposant_redevenu_agent_ne_les_lit_plus(): void
    {
        AgencyAdminProfile::query()->where('user_id', $this->deposant->id)->delete();
        AgentProfile::query()->create(['user_id' => $this->deposant->id, 'agency_id' => $this->agence->id]);
        $this->connecter($this->deposant);

        $this->getJson($this->url())->assertForbidden();
        $this->postJson($this->url('/share'), [])->assertForbidden();
        $this->getJson('/api/documents')->assertOk()->assertJsonCount(0, 'data');
    }

    /** Le balayage : porteur par porteur, acteur par acteur, aucun partage ouvert sur un document qu'on ne lit pas. */
    public function test_aucun_porteur_n_ouvre_le_partage_sans_la_lecture(): void
    {
        $bailleur = User::factory()->create();
        $profil = OwnerProfile::query()->create(['user_id' => $bailleur->id, 'agency_id' => $this->agence->id]);
        $client = User::factory()->create();
        $fiche = Customer::factory()->create(['agency_id' => $this->agence->id, 'user_id' => $client->id]);
        $bien = Property::factory()->create(['agency_id' => $this->agence->id, 'user_id' => $bailleur->id]);
        $bail = Lease::factory()->create(['agency_id' => $this->agence->id, 'property_id' => $bien->id, 'landlord_id' => $bailleur->id, 'tenant_id' => $fiche->id]);
        $suspendu = User::factory()->create();
        AgentProfile::query()->create(['user_id' => $suspendu->id, 'agency_id' => $this->agence->id, 'status' => AgentProfileStatus::Suspended->value]);
        $tiers = User::factory()->create();
        $pieces = [$this->statuts];
        foreach ([$bien, $bail, $fiche, $profil, $this->agence, Inventory::factory()->create(['property_id' => $bien->id])] as $porteur) {
            array_push($pieces, $this->piece($porteur, $tiers), $this->piece($porteur, $suspendu));
        }

        $partages = 0;
        foreach ([$this->deposant, $this->second, $this->agent, $bailleur, $client, $suspendu, $tiers] as $acteur) {
            foreach ($pieces as $piece) {
                $this->connecter($acteur);
                $lit = $acteur->fresh()->can('view', $piece->fresh());
                foreach (['share', 'manageShareLinks'] as $geste) {
                    $peut = $acteur->fresh()->can($geste, $piece->fresh());
                    $partages += (int) $peut;
                    $this->assertFalse($peut && ! $lit, "{$geste} sans lecture : {$piece->documentable_type}, acteur {$acteur->id}");
                }
            }
        }
        $this->assertGreaterThan(0, $partages);
    }

    public function test_la_migration_revoque_les_liens_de_qui_ne_lit_pas_la_demande(): void
    {
        $service = app(DocumentShareLinkService::class);
        $ancienAdmin = User::factory()->create();
        AgencyAdminProfile::query()->create(['user_id' => $ancienAdmin->id, 'agency_id' => $this->agence->id])->delete();
        $bien = $this->piece(Property::factory()->create(['agency_id' => $this->agence->id]), $this->agent);
        $fermes = [$service->create($this->statuts, $this->agent), $service->create($this->statuts, $ancienAdmin)];
        $gardes = [$service->create($this->statuts, $this->second), $service->create($bien, $this->agent)];

        (require database_path('migrations/2026_12_23_332100_revoke_share_links_of_upgrade_request_documents.php'))->up();

        foreach ($fermes as $lien) {
            $this->assertNotNull($lien->fresh()->revoked_at);
        }
        foreach ($gardes as $lien) {
            $this->assertNull($lien->fresh()->revoked_at);
        }
    }
}
