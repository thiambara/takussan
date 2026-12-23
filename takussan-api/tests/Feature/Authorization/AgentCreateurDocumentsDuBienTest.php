<?php

namespace Tests\Feature\Authorization;

use App\Models\Customer;
use App\Models\Document;
use App\Models\DocumentShareLink;
use App\Models\Enums\DocumentType;
use App\Models\Enums\LeaseStatus;
use App\Models\Lease;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\Property;
use App\Models\User;
use App\Services\Agency\AgencyMemberRemovalService;
use App\Services\Membership\TeamMemberSuspensionService;
use App\Services\Model\DocumentShareLinkService;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\BuildsBookingStakeholders;
use Tests\Support\FichiersReels;
use Tests\TestCase;

/**
 * TCK-2027 (P190.05, décision du porteur) — `DocumentPolicy::reaches` jugeait la branche du
 * bailleur par l'identité en lecture et par `landlordWrites` en écriture : l'agent qui a saisi le
 * bien (`properties.user_id`), suspendu ou retiré, lisait les documents du bien et en joignait de
 * nouveaux. Les colonnes de bailleur passent par `BailleurDuBien` (lecture) et `bailleurEcrit`
 * (écriture) ; `landlordWrites` reste pour les colonnes d'auteur.
 *
 * TCK-3144 (P260.01) — la même règle vaut pour les liens de partage : `DocumentPolicy::share` lisait
 * encore `properties.user_id` par l'identité.
 */
class AgentCreateurDocumentsDuBienTest extends TestCase
{
    use BuildsBookingStakeholders, RefreshDatabase;

    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buildStakeholders();
        $this->admin = User::factory()->create();
        AgencyAdminProfile::query()->create(['user_id' => $this->admin->id, 'agency_id' => $this->agency->id]);
    }

    /** Un document du bien dont `user_id` désigne `$auteur`, déposé par un tiers. */
    private function documentDuBienDe(User $auteur): Document
    {
        $this->property->forceFill(['user_id' => $auteur->id])->save();

        return Document::factory()->create([
            'documentable_id' => $this->property->id,
            'documentable_type' => Property::class,
            'uploaded_by' => User::factory()->create()->id,
        ]);
    }

    /** Un document du bail dont `landlord_id` désigne `$auteur`, déposé par un tiers. */
    private function documentDuBailDe(User $auteur): Document
    {
        $lease = Lease::factory()->create([
            'property_id' => $this->property->id,
            'agency_id' => $this->agency->id,
            'landlord_id' => $auteur->id,
            'tenant_id' => Customer::factory()->create()->id,
            'status' => LeaseStatus::Active,
        ]);

        return Document::factory()->create([
            'documentable_id' => $lease->id,
            'documentable_type' => Lease::class,
            'uploaded_by' => User::factory()->create()->id,
        ]);
    }

    private function joindre(): TestResponse
    {
        return $this->postJson('/api/documents', [
            'documentable_type' => 'property',
            'documentable_id' => $this->property->id,
            'name' => 'Pièce',
            'type' => DocumentType::Other->value,
            'file' => FichiersReels::pdf(),
        ]);
    }

    private function assertPlusRien(User $agent, Document $document, Document $documentDuBail): void
    {
        Sanctum::actingAs($agent->fresh());
        $avant = Document::query()->count();

        $this->getJson("/api/documents/{$document->id}")->assertForbidden();
        $this->getJson("/api/documents/{$documentDuBail->id}")->assertForbidden();
        $this->joindre()->assertNotFound()->assertJsonPath('code', 'document.owner_not_found');
        $this->assertSame($avant, Document::query()->count());
    }

    public function test_l_agent_createur_suspendu_ne_lit_ni_ne_joint(): void
    {
        $document = $this->documentDuBienDe($this->agent);
        $documentDuBail = $this->documentDuBailDe($this->agent);
        app(TeamMemberSuspensionService::class)->suspend($this->agency, $this->agent, $this->admin);

        $this->assertPlusRien($this->agent, $document, $documentDuBail);
    }

    public function test_l_agent_createur_retire_ne_lit_ni_ne_joint(): void
    {
        $document = $this->documentDuBienDe($this->agent);
        $documentDuBail = $this->documentDuBailDe($this->agent);
        app(AgencyMemberRemovalService::class)->remove($this->agency, $this->agent, $this->admin, leaveUnassigned: true);

        $this->assertPlusRien($this->agent, $document, $documentDuBail);
    }

    /** Témoin : le bailleur du bien, bloqué, garde la lecture, plus le rattachement. */
    public function test_le_bailleur_bloque_lit_sans_joindre(): void
    {
        $document = $this->documentDuBienDe($this->landlord);
        $documentDuBail = $this->documentDuBailDe($this->landlord);
        OwnerProfile::query()->where('user_id', $this->landlord->id)->update(['status' => 'blocked']);

        Sanctum::actingAs($this->landlord);
        $this->getJson("/api/documents/{$document->id}")->assertOk();
        $this->getJson("/api/documents/{$documentDuBail->id}")->assertOk();
        $this->joindre()->assertNotFound()->assertJsonPath('code', 'document.owner_not_found');
    }

    /** Témoin : le bailleur actif lit et joint. */
    public function test_le_bailleur_actif_lit_et_joint(): void
    {
        $document = $this->documentDuBienDe($this->landlord);
        $documentDuBail = $this->documentDuBailDe($this->landlord);

        Sanctum::actingAs($this->landlord);
        $this->getJson("/api/documents/{$document->id}")->assertOk();
        $this->getJson("/api/documents/{$documentDuBail->id}")->assertOk();
        $this->joindre()->assertCreated();
    }

    /** Témoin : le personnel actif de l'agence lit et joint par sa propre branche. */
    public function test_l_agent_actif_lit_et_joint_au_titre_du_personnel(): void
    {
        $document = $this->documentDuBienDe($this->agent);

        Sanctum::actingAs($this->agent);
        $this->getJson("/api/documents/{$document->id}")->assertOk();
        $this->joindre()->assertCreated();
    }

    /**
     * Un document déposé par l'admin sur ce porteur, avec un lien public que l'admin a créé.
     *
     * @return array{0: Document, 1: DocumentShareLink}
     */
    private function partageParLAdmin(Model $porteur): array
    {
        $document = Document::factory()->create([
            'documentable_id' => $porteur->getKey(),
            'documentable_type' => $porteur::class,
            'uploaded_by' => $this->admin->id,
        ]);

        return [$document, app(DocumentShareLinkService::class)->create($document, $this->admin)];
    }

    private function assertAucunGesteDePartage(User $agent, Document $document, DocumentShareLink $lien): void
    {
        Sanctum::actingAs($agent->fresh());

        $this->getJson("/api/documents/{$document->id}/share-links")->assertForbidden();
        $this->postJson("/api/documents/{$document->id}/share", [])->assertForbidden();
        $this->deleteJson("/api/documents/{$document->id}/share/{$lien->id}")->assertForbidden();
        $this->assertSame(1, $document->shareLinks()->count());
        $this->assertNull($lien->fresh()->revoked_at);
    }

    private function assertTousLesGestesDePartage(User $user, Document $document, DocumentShareLink $lien): void
    {
        Sanctum::actingAs($user->fresh());

        $this->getJson("/api/documents/{$document->id}/share-links")->assertOk()->assertJsonCount(1, 'data');
        $this->postJson("/api/documents/{$document->id}/share", [])->assertCreated();
        $this->deleteJson("/api/documents/{$document->id}/share/{$lien->id}")->assertNoContent();
        $this->assertNotNull($lien->fresh()->revoked_at);
    }

    public function test_l_agent_createur_suspendu_n_a_aucun_geste_de_partage(): void
    {
        $this->property->forceFill(['user_id' => $this->agent->id])->save();
        [$document, $lien] = $this->partageParLAdmin($this->property);
        app(TeamMemberSuspensionService::class)->suspend($this->agency, $this->agent, $this->admin);

        $this->assertAucunGesteDePartage($this->agent, $document, $lien);
    }

    public function test_l_agent_createur_retire_n_a_aucun_geste_de_partage(): void
    {
        $this->property->forceFill(['user_id' => $this->agent->id])->save();
        [$document, $lien] = $this->partageParLAdmin($this->property);
        app(AgencyMemberRemovalService::class)->remove($this->agency, $this->agent, $this->admin, leaveUnassigned: true);

        $this->assertAucunGesteDePartage($this->agent, $document, $lien);
    }

    /** Témoins : le bailleur du bien, le propriétaire d'un bien sans agence et le sujet d'une fiche client. */
    public function test_le_bailleur_et_le_sujet_d_une_fiche_gardent_le_partage(): void
    {
        $this->property->forceFill(['user_id' => $this->landlord->id])->save();
        $this->assertTousLesGestesDePartage($this->landlord, ...$this->partageParLAdmin($this->property));

        $particulier = User::factory()->create();
        $bien = Property::factory()->create(['user_id' => $particulier->id, 'agency_id' => null]);
        $this->assertTousLesGestesDePartage($particulier, ...$this->partageParLAdmin($bien));

        $sujet = User::factory()->create();
        $fiche = Customer::factory()->create(['agency_id' => $this->agency->id, 'user_id' => $sujet->id]);
        $this->assertTousLesGestesDePartage($sujet, ...$this->partageParLAdmin($fiche));
    }
}
