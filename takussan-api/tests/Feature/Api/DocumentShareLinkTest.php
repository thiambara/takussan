<?php

namespace Tests\Feature\Api;

use App\Models\Agency;
use App\Models\Document;
use App\Models\DocumentShareLink;
use App\Models\Enums\DocumentType;
use App\Models\Enums\UserStatus;
use App\Models\Property;
use App\Models\User;
use App\Services\Model\DocumentShareLinkService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\CreatesAgencyMembers;
use Tests\TestCase;

class DocumentShareLinkTest extends TestCase
{
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private function createDocument(User $owner): Document
    {
        $property = Property::factory()->create(['user_id' => $owner->id]);

        return Document::create([
            'documentable_id' => $property->id,
            'documentable_type' => Property::class,
            'uploaded_by' => $owner->id,
            'name' => 'Test Document',
            'type' => DocumentType::Other,
        ]);
    }

    public function test_owner_can_create_share_link(): void
    {
        $owner = User::factory()->create();
        $document = $this->createDocument($owner);

        Sanctum::actingAs($owner);

        $this->postJson("/api/documents/{$document->id}/share", [
            'expires_at' => now()->addDays(7)->toDateTimeString(),
        ])->assertStatus(201)
            ->assertJsonStructure(['data' => ['token', 'expires_at', 'has_password']]);

        $this->assertDatabaseHas('document_share_links', ['document_id' => $document->id]);
    }

    public function test_non_owner_cannot_create_share_link(): void
    {
        $owner = User::factory()->create();
        $other = User::factory()->create();
        $document = $this->createDocument($owner);

        Sanctum::actingAs($other);

        $this->postJson("/api/documents/{$document->id}/share")
            ->assertForbidden();
    }

    public function test_public_access_via_valid_token(): void
    {
        $owner = User::factory()->create();
        $document = $this->createDocument($owner);

        Sanctum::actingAs($owner);

        $token = $this->postJson("/api/documents/{$document->id}/share")
            ->json('data.token');

        $this->getJson("/api/share/{$token}")
            ->assertOk()
            ->assertJsonStructure(['data' => ['token', 'document']]);
    }

    public function test_expired_link_returns_410(): void
    {
        $owner = User::factory()->create();
        $document = $this->createDocument($owner);

        $link = DocumentShareLink::create([
            'document_id' => $document->id,
            'created_by_id' => $owner->id,
            'token' => 'expired-token-123',
            'expires_at' => now()->subDay(),
            'downloads_count' => 0,
        ]);

        $this->getJson("/api/share/{$link->token}")->assertStatus(410);
    }

    public function test_revoked_link_returns_410(): void
    {
        $owner = User::factory()->create();
        $document = $this->createDocument($owner);

        $link = DocumentShareLink::create([
            'document_id' => $document->id,
            'created_by_id' => $owner->id,
            'token' => 'revoked-token-456',
            'expires_at' => now()->addDays(7),
            'revoked_at' => now(),
            'downloads_count' => 0,
        ]);

        $this->getJson("/api/share/{$link->token}")->assertStatus(410);
    }

    /**
     * TCK-3146 (P260.02) — `Document` se supprime en douceur : le lien survit à son document. Il rend
     * 410 comme un lien révoqué (que la page de réception sait dire), à la lecture comme au
     * téléchargement, et avant de demander un mot de passe.
     */
    public function test_a_link_to_a_deleted_document_returns_410(): void
    {
        $owner = User::factory()->create();
        $document = $this->createDocument($owner);
        Sanctum::actingAs($owner);
        $token = $this->postJson("/api/documents/{$document->id}/share")->json('data.token');
        $protege = $this->postJson("/api/documents/{$document->id}/share", ['password' => 'secret1234'])->json('data.token');
        $this->getJson("/api/share/{$token}")->assertOk();

        $this->deleteJson("/api/documents/{$document->id}")->assertNoContent();

        foreach ([$token, $protege] as $jeton) {
            $this->getJson("/api/share/{$jeton}")->assertStatus(410)->assertJsonPath('code', 'share_link.revoked');
            $this->getJson("/api/share/{$jeton}/download")->assertStatus(410)->assertJsonPath('code', 'share_link.revoked');
        }
    }

    public function test_unknown_token_returns_404(): void
    {
        $this->getJson('/api/share/nonexistent-token')->assertStatus(404);
    }

    public function test_owner_can_revoke_link(): void
    {
        $owner = User::factory()->create();
        $document = $this->createDocument($owner);

        Sanctum::actingAs($owner);

        $linkId = $this->postJson("/api/documents/{$document->id}/share")
            ->json('data.id');

        $this->deleteJson("/api/documents/{$document->id}/share/{$linkId}")
            ->assertNoContent();

        $link = DocumentShareLink::find($linkId);
        $this->assertNotNull($link?->revoked_at);
    }

    public function test_password_protected_link_requires_password(): void
    {
        $owner = User::factory()->create();
        $document = $this->createDocument($owner);

        Sanctum::actingAs($owner);

        $token = $this->postJson("/api/documents/{$document->id}/share", [
            'password' => 'secret1234',
        ])->json('data.token');

        $this->getJson("/api/share/{$token}")->assertStatus(401);

        // TCK-587 §8 — le mot de passe passe par le corps d'un POST, jamais par l'URL.
        $this->postJson("/api/share/{$token}", ['password' => 'secret1234'])->assertOk();
    }

    /**
     * TCK-078 — the new index endpoint surfaces only active links: no
     * revoked ones, no expired ones. Admin-only listing is not needed —
     * document owner/admin access mirrors the store/destroy guard.
     */
    public function test_index_returns_only_active_share_links(): void
    {
        $owner = User::factory()->create();
        $document = $this->createDocument($owner);

        Sanctum::actingAs($owner);

        // One active link.
        $this->postJson("/api/documents/{$document->id}/share")
            ->assertCreated();

        // One revoked link.
        $revokedToken = $this->postJson("/api/documents/{$document->id}/share")
            ->json('data.token');
        $revokedLink = DocumentShareLink::where('token_hash', DocumentShareLink::hashToken($revokedToken))->firstOrFail();
        $revokedLink->update(['revoked_at' => now()]);

        // One expired link — create active then expire via DB update so we
        // bypass the `after:now` validator on `expires_at`.
        $expiredToken = $this->postJson("/api/documents/{$document->id}/share", [
            'expires_at' => now()->addDay()->toDateTimeString(),
        ])->json('data.token');
        DocumentShareLink::where('token_hash', DocumentShareLink::hashToken($expiredToken))
            ->update(['expires_at' => now()->subHour()]);

        $this->getJson("/api/documents/{$document->id}/share-links")
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('meta.total', 1);
    }

    /**
     * TCK-078 follow-up — an exhausted link (downloads_count >= max_downloads)
     * is considered inactive by the service-layer `validate()`, so the index
     * must not advertise it as a live URL.
     */
    public function test_index_hides_exhausted_share_links(): void
    {
        $owner = User::factory()->create();
        $document = $this->createDocument($owner);

        DocumentShareLink::create([
            'document_id' => $document->id,
            'created_by_id' => $owner->id,
            'token' => 'exhausted-token-789',
            'max_downloads' => 2,
            'downloads_count' => 2,
        ]);

        Sanctum::actingAs($owner);

        $this->getJson("/api/documents/{$document->id}/share-links")
            ->assertOk()
            ->assertJsonCount(0, 'data')
            ->assertJsonPath('meta.total', 0);
    }

    public function test_index_is_forbidden_for_unrelated_user(): void
    {
        $owner = User::factory()->create();
        $outsider = User::factory()->create();
        $document = $this->createDocument($owner);

        Sanctum::actingAs($outsider);

        $this->getJson("/api/documents/{$document->id}/share-links")
            ->assertForbidden();
    }

    /**
     * TCK-2743 (AC4) — un lien expire à l'heure dite. `after:now` juge l'instant : l'heure murale
     * « maintenant − 30 min » écrite en `-01:00` désigne « maintenant + 30 min », passe la règle, et
     * s'écrivait déjà expirée.
     */
    public function test_l_expiration_recue_avec_decalage_est_l_instant_designe(): void
    {
        $this->travelTo('2026-11-12 10:00:00');
        $owner = User::factory()->create();
        $document = $this->createDocument($owner);
        Sanctum::actingAs($owner);

        $this->postJson("/api/documents/{$document->id}/share", ['expires_at' => '2026-11-12T09:30:00-01:00'])->assertCreated();

        $lien = DocumentShareLink::query()->where('document_id', $document->id)->sole();
        $this->assertSame('2026-11-12 10:30:00', $lien->getRawOriginal('expires_at'));
        $this->assertFalse($lien->expires_at->isPast(), 'le lien n\'est pas né expiré');
    }

    /**
     * TCK-3227 (P263.05) — bloquer un particulier ferme les liens qu'il a créés, le temps du blocage :
     * rien n'est écrit sur le lien, qui resert au rétablissement. Le lien d'un collègue sur la même pièce ne bouge pas.
     */
    public function test_le_lien_d_un_particulier_bloque_rend_410_jusqu_a_son_retablissement(): void
    {
        $agence = Agency::factory()->create();
        $proprietaire = User::factory()->create();
        $document = $this->documentDeLAgence($agence, $proprietaire);
        $lien = $this->lienDe($document, $proprietaire);
        $protege = $this->lienDe($document, $proprietaire, 'secret1234');
        $duCollegue = $this->lienDe($document, $this->agencyAgent($agence));
        $this->getJson("/api/share/{$lien->token}")->assertOk();

        $proprietaire->forceFill(['status' => UserStatus::Blocked])->save();

        foreach ([$lien, $protege] as $ferme) {
            $this->getJson("/api/share/{$ferme->token}")->assertStatus(410)->assertJsonPath('code', 'share_link.revoked');
            $this->getJson("/api/share/{$ferme->token}/download")->assertStatus(410)->assertJsonPath('code', 'share_link.revoked');
        }
        $this->getJson("/api/share/{$duCollegue->token}")->assertOk();
        $this->assertNull($lien->fresh()->revoked_at);

        $proprietaire->forceFill(['status' => UserStatus::Active])->save();

        $this->getJson("/api/share/{$lien->token}")->assertOk();
    }

    /** TCK-3227 (P263.05) — sans agence, il n'y a pas de personnel : le créateur est un particulier. */
    public function test_le_lien_d_un_bien_sans_agence_suit_son_createur_bloque(): void
    {
        $proprietaire = User::factory()->create();
        $document = $this->createDocument($proprietaire);
        $document->documentable->forceFill(['agency_id' => null])->save();
        $lien = $this->lienDe($document, $proprietaire);

        $proprietaire->forceFill(['status' => UserStatus::Blocked])->save();

        $this->getJson("/api/share/{$lien->token}")->assertStatus(410);
    }

    /** TCK-3227 (P263.05) — le lien d'un membre du personnel appartient à l'agence : ouvert, et révocable par elle. */
    public function test_le_lien_d_un_agent_bloque_reste_ouvert_et_l_agence_le_revoque(): void
    {
        $agence = Agency::factory()->create();
        $agent = $this->agencyAgent($agence);
        $document = $this->documentDeLAgence($agence, User::factory()->create());
        $lien = $this->lienDe($document, $agent);

        $agent->forceFill(['status' => UserStatus::Blocked])->save();

        $this->getJson("/api/share/{$lien->token}")->assertOk();

        Sanctum::actingAs($this->agencyAdmin($agence));
        $this->deleteJson("/api/documents/{$document->id}/share/{$lien->id}")->assertNoContent();
        $this->getJson("/api/share/{$lien->token}")->assertStatus(410);
    }

    /** TCK-3227 (P263.05) — être du personnel d'une AUTRE agence ne garde pas le lien ouvert. */
    public function test_le_personnel_d_une_autre_agence_est_ici_un_particulier(): void
    {
        $proprietaire = $this->agencyAgent(Agency::factory()->create());
        $document = $this->documentDeLAgence(Agency::factory()->create(), $proprietaire);
        $lien = $this->lienDe($document, $proprietaire);

        $proprietaire->forceFill(['status' => UserStatus::Blocked])->save();

        $this->getJson("/api/share/{$lien->token}")->assertStatus(410);
    }

    private function documentDeLAgence(Agency $agence, User $proprietaire): Document
    {
        $document = $this->createDocument($proprietaire);
        $document->documentable->forceFill(['agency_id' => $agence->id])->save();

        return $document;
    }

    private function lienDe(Document $document, User $createur, ?string $motDePasse = null): DocumentShareLink
    {
        return app(DocumentShareLinkService::class)->create($document, $createur, array_filter(['password' => $motDePasse]));
    }
}
