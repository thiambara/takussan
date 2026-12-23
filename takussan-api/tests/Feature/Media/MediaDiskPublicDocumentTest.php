<?php

namespace Tests\Feature\Media;

use App\Models\Document;
use App\Models\Property;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Tests\Support\RemoteDiskFake;
use Tests\TestCase;

/**
 * TCK-3206 (P260.09, décision du porteur) — un document de bien n'a plus aucune sortie publique. TCK-545 en
 * servait le fichier quand il portait `metadata.public` ; rien n'écrivait cette clé, et la route est retirée. L'ancienne
 * adresse rend 404 dans tous les cas, document marqué public compris, et la fiche publique ne le nomme pas.
 */
class MediaDiskPublicDocumentTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        RemoteDiskFake::install('r2-private');
    }

    public function test_un_document_marque_public_d_un_bien_public_ne_sort_plus(): void
    {
        $property = Property::factory()->published()->create();
        $document = $this->documentOf($property, public: true);
        $this->assertSame('r2-private', $document->getFirstMedia('file')->disk);

        $this->get($this->fileUrl($property, $document))->assertNotFound();
    }

    public function test_la_fiche_publique_ne_nomme_ni_le_document_ni_son_fichier(): void
    {
        $property = Property::factory()->published()->create();
        $document = $this->documentOf($property, public: true);

        $corps = $this->getJson("/api/public/properties/{$property->slug}")
            ->assertOk()
            ->assertJsonMissingPath('data.documents')
            ->getContent();

        $this->assertStringNotContainsString('plan-cadastral', $corps);
        $this->assertStringNotContainsString("documents\\/{$document->id}\\/file", $corps);
    }

    public function test_an_unpublished_document_is_not_found(): void
    {
        $property = Property::factory()->published()->create();
        $document = $this->documentOf($property, public: false);

        $this->get($this->fileUrl($property, $document))->assertNotFound();
    }

    public function test_a_document_of_another_property_is_not_found(): void
    {
        $property = Property::factory()->published()->create();
        $other = Property::factory()->published()->create();
        $document = $this->documentOf($other, public: true);

        $this->get($this->fileUrl($property, $document))->assertNotFound();
    }

    /**
     * P187.05 (TCK-1851) — `whereNumber()` laissait passer toute suite de chiffres, et l'action
     * typée `int` rendait 500 sur un identifiant que PHP lit en flottant. Un identifiant de route
     * trop long rend le 404 de tout autre échec.
     */
    public function test_an_identifier_beyond_bigint_is_not_found(): void
    {
        $property = Property::factory()->published()->create();
        $trop = '99999999999999999999';

        $this->get("/api/public/properties/{$property->id}/documents/{$trop}/file")->assertNotFound();
        $this->get("/api/public/properties/{$trop}/documents/1/file")->assertNotFound();
        $this->get('/api/public/properties/9999999999999999999/documents/1/file')->assertNotFound();
    }

    public function test_a_document_of_a_property_that_is_not_public_is_not_found(): void
    {
        $property = Property::factory()->draft()->create();
        $document = $this->documentOf($property, public: true);

        $this->get($this->fileUrl($property, $document))->assertNotFound();
    }

    private function documentOf(Property $property, bool $public): Document
    {
        $document = Document::factory()->create([
            'documentable_type' => Property::class,
            'documentable_id' => $property->id,
            'metadata' => ['public' => $public],
        ]);
        $document->addMedia(UploadedFile::fake()->create('plan-cadastral.pdf', 20, 'application/pdf'))
            ->toMediaCollection('file');

        return $document;
    }

    private function fileUrl(Property $property, Document $document): string
    {
        return "/api/public/properties/{$property->id}/documents/{$document->id}/file";
    }
}
