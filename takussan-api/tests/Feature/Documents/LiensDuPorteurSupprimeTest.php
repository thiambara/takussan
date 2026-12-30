<?php

namespace Tests\Feature\Documents;

use App\Models\Customer;
use App\Models\Document;
use App\Models\DocumentShareLink;
use App\Models\Lease;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Property;
use App\Models\User;
use App\Services\Agency\AgencyMemberRemovalService;
use App\Services\Model\DocumentShareLinkService;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Concerns\BuildsBookingStakeholders;
use Tests\TestCase;

/**
 * TCK-3202 (P260.04) — un lien public se ferme avec le bien, le bail ou la fiche client de son document, et
 * la restauration ne le rouvre pas ; l'agence lit et révoque encore les liens d'un document au porteur supprimé.
 */
class LiensDuPorteurSupprimeTest extends TestCase
{
    use BuildsBookingStakeholders, RefreshDatabase;

    private User $admin;

    private User $collegue;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buildStakeholders();
        [$this->admin, $this->collegue] = User::factory()->count(2)->create()->all();
        foreach ([$this->admin, $this->collegue] as $user) {
            AgencyAdminProfile::query()->create(['user_id' => $user->id, 'agency_id' => $this->agency->id]);
        }
    }

    /** @return array<string, array{string}> */
    public static function porteurs(): array
    {
        return ['bien' => ['bien'], 'bail' => ['bail'], 'fiche client' => ['fiche']];
    }

    private function porteur(string $type): Model
    {
        return match ($type) {
            'bien' => $this->property,
            'bail' => Lease::factory()->create(['property_id' => $this->property->id, 'agency_id' => $this->agency->id]),
            'fiche' => Customer::factory()->create(['agency_id' => $this->agency->id]),
        };
    }

    /** @return array{0: Document, 1: DocumentShareLink} */
    private function partage(Model $porteur, ?User $auteur = null): array
    {
        $auteur ??= $this->admin;
        $document = Document::factory()->create([
            'documentable_type' => $porteur::class,
            'documentable_id' => $porteur->getKey(),
            'uploaded_by' => $auteur->id,
        ]);

        return [$document, app(DocumentShareLinkService::class)->create($document, $auteur)];
    }

    private function assertFerme(DocumentShareLink $lien): void
    {
        foreach (['', '/download'] as $suffixe) {
            $this->getJson("/api/share/{$lien->token}{$suffixe}")->assertStatus(410)->assertJsonPath('code', 'share_link.revoked');
        }
    }

    #[DataProvider('porteurs')]
    public function test_supprimer_le_porteur_revoque_ses_liens_et_la_restauration_ne_les_rouvre_pas(string $type): void
    {
        $porteur = $this->porteur($type);
        [, $lien] = $this->partage($porteur);
        [, $ailleurs] = $this->partage(Property::factory()->create());
        [, $dejaRevoque] = $this->partage($porteur);
        $dejaRevoque->update(['revoked_at' => $hier = now()->subDay()->startOfSecond()]);
        $this->getJson("/api/share/{$lien->token}")->assertOk();

        $porteur->delete();

        $this->assertNotNull($lien->fresh()->revoked_at);
        $this->assertTrue($hier->equalTo($dejaRevoque->fresh()->revoked_at));
        $this->assertFerme($lien);
        $this->getJson("/api/share/{$ailleurs->token}")->assertOk();

        $porteur->restore();
        $this->assertFerme($lien);
    }

    /** Un porteur supprimé avant cette règle : son lien, jamais révoqué, ne vaut déjà plus rien. */
    #[DataProvider('porteurs')]
    public function test_un_lien_dont_le_porteur_est_deja_supprime_ne_vaut_plus_meme_apres_restauration(string $type): void
    {
        $porteur = $this->porteur($type);
        [, $lien] = $this->partage($porteur);
        $porteur::withoutEvents(fn () => $porteur->delete());
        $this->assertNull($lien->fresh()->revoked_at);

        $this->assertFerme($lien);

        $porteur->restore();
        $this->assertFerme($lien);
    }

    #[DataProvider('porteurs')]
    public function test_un_collegue_liste_et_revoque_sans_pouvoir_en_creer(string $type): void
    {
        $porteur = $this->porteur($type);
        [$document, $lien] = $this->partage($porteur);
        $porteur::withoutEvents(fn () => $porteur->delete());

        Sanctum::actingAs($this->collegue);
        $this->getJson("/api/documents/{$document->id}/share-links")->assertOk()->assertJsonPath('data.0.id', $lien->id);
        $this->postJson("/api/documents/{$document->id}/share", [])->assertForbidden();
        $this->deleteJson("/api/documents/{$document->id}/share/{$lien->id}")->assertNoContent();
        $this->assertNotNull($lien->fresh()->revoked_at);

        // Le téléverseur non plus ne publie pas un document dont le porteur est supprimé.
        Sanctum::actingAs($this->admin);
        $this->postJson("/api/documents/{$document->id}/share", [])->assertForbidden();
    }

    #[DataProvider('porteurs')]
    public function test_une_autre_agence_et_le_televerseur_parti_n_y_ont_rien(string $type): void
    {
        $porteur = $this->porteur($type);
        [$document, $lien] = $this->partage($porteur, $this->agent);
        $porteur::withoutEvents(fn () => $porteur->delete());
        app(AgencyMemberRemovalService::class)->remove($this->agency, $this->agent, $this->admin, leaveUnassigned: true);
        $etranger = User::factory()->create();
        AgencyAdminProfile::factory()->create(['user_id' => $etranger->id]);

        foreach ([$this->agent, $etranger] as $user) {
            Sanctum::actingAs($user->fresh());
            $this->getJson("/api/documents/{$document->id}/share-links")->assertForbidden();
            $this->deleteJson("/api/documents/{$document->id}/share/{$lien->id}")->assertForbidden();
        }
        $this->assertNull($lien->fresh()->revoked_at);
    }
}
