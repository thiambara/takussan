<?php

namespace Tests\Feature\Documents;

use App\Models\Booking;
use App\Models\Customer;
use App\Models\Document;
use App\Models\Enums\DocumentType;
use App\Models\Enums\LeaseStatus;
use App\Models\Guarantor;
use App\Models\Lease;
use App\Models\Property;
use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Storage;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\ApiTestCase;
use Tests\Feature\Lecture\ActeursDeLecture;

/**
 * ADR-0138, amendement du 2026-12-23 (P267.02, P267.07) — supprimer le porteur d'un document ne change pas QUI
 * agit dessus : chaque geste rend, porteur en corbeille, le verdict du porteur en place. Une exception, écrite par
 * P260.04 : personne ne crée de lien public vers un document au porteur supprimé. Les attendus « en place » sont
 * écrits à la main, pour que deux erreurs égales ne passent pas.
 */
class GestesSurUnPorteurEnCorbeilleTest extends ApiTestCase
{
    use ActeursDeLecture;
    use RefreshDatabase;

    private const LUS_PAR_LE_BAILLEUR = ['property', 'lease', 'booking'];

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake(config('media-library.disk_name'));
        $this->poserLesActeurs();
    }

    /** @return array<string, array{string, bool}> */
    public static function porteurs(): array
    {
        $cas = [];
        foreach (['property' => 'bien', 'lease' => 'bail', 'booking' => 'réservation', 'customer' => 'fiche client'] as $type => $nom) {
            $cas["{$nom} en place"] = [$type, false];
            $cas["{$nom} en corbeille"] = [$type, true];
        }

        return $cas;
    }

    private function porteur(string $type): Model
    {
        $bien = fn (): Property => Property::factory()->create([
            'agency_id' => $this->a->id, 'user_id' => $this->acteur(self::BAILLEUR)->id,
        ]);

        return match ($type) {
            'property' => $bien(),
            'lease' => Lease::factory()->create([
                'property_id' => $bien()->id, 'agency_id' => $this->a->id, 'status' => LeaseStatus::Expired,
                'landlord_id' => $this->acteur(self::BAILLEUR)->id, 'tenant_id' => Customer::factory()->create(['agency_id' => $this->a->id])->id,
            ]),
            'booking' => Booking::factory()->create([
                'property_id' => $bien()->id, 'agency_id' => $this->a->id, 'created_by_id' => User::factory(),
                'customer_id' => Customer::factory()->create(['agency_id' => $this->a->id])->id,
            ]),
            'customer' => Customer::factory()->create(['agency_id' => $this->a->id]),
        };
    }

    private function piece(Model $porteur, User $auteur, bool $interne = false): Document
    {
        return Document::factory()->create([
            'documentable_type' => $porteur::class, 'documentable_id' => $porteur->getKey(),
            'uploaded_by' => $auteur->id, 'type' => DocumentType::Other, 'is_internal' => $interne,
        ]);
    }

    private function supprimer(Model $porteur): void
    {
        // Sans la règle qui révoque les liens ni celle qui refuse la suppression : seul le droit de lecture se juge.
        $porteur::withoutEvents(fn () => $porteur->delete());
        // Le bien d'une réservation ou d'un bail part souvent avec elle : le bailleur se lit encore par lui.
        if ($porteur instanceof Booking) {
            Property::withoutEvents(fn () => $porteur->property->delete());
        }
    }

    /** @return array<string, int> geste => statut */
    private function gestes(string $nom, Document $document, string $type): array
    {
        $this->actingAsApi($this->acteur($nom)->fresh());
        $url = "/api/documents/{$document->id}";

        return [
            'lire' => $this->getJson($url)->getStatusCode(),
            'déposer une version' => $this->postJson("{$url}/versions", [
                'file' => UploadedFile::fake()->create('neuve.pdf', 10, 'application/pdf'),
            ])->getStatusCode(),
            'partager' => $this->postJson("{$url}/share", [])->getStatusCode(),
            'lister les liens' => $this->getJson("{$url}/share-links")->getStatusCode(),
            // La liste de la cible rend le document si, et seulement si, la fiche l'ouvre.
            'listé' => (int) $this->listeContient($document, "filter[documentable_type]={$type}&filter[documentable_id]={$document->documentable_id}"),
            'supprimer' => $this->deleteJson($url)->getStatusCode(),
        ];
    }

    private function listeContient(Document $document, string $filtre = ''): bool
    {
        return in_array($document->id, array_column($this->getJson("/api/documents?{$filtre}")->assertOk()->json('data'), 'id'), true);
    }

    #[DataProvider('porteurs')]
    public function test_chaque_geste_rend_le_verdict_du_porteur_en_place(string $type, bool $corbeille): void
    {
        $partage = $corbeille ? 403 : 201;
        $refus = ['lire' => 403, 'déposer une version' => 403, 'partager' => 403, 'lister les liens' => 403, 'listé' => 0, 'supprimer' => 403];
        $personnel = ['lire' => 200, 'déposer une version' => 403, 'partager' => $partage, 'lister les liens' => 200, 'listé' => 1, 'supprimer' => 403];
        $bailleurLit = in_array($type, self::LUS_PAR_LE_BAILLEUR, true);
        // Le titulaire d'un bien partage (TCK-3144) ; un bail et une réservation n'ont pas de titulaire `user_id`.
        $bailleurPartage = $type === 'property';

        foreach ([
            // acteur => [auteur du document, attendu]
            self::PARTI => [self::PARTI, $refus],
            self::ADMIN => [self::PARTI, $personnel],
            self::AGENT => [self::AGENT, ['déposer une version' => 201, 'supprimer' => 204] + $personnel],
            self::BAILLEUR => [self::PARTI, [
                'lire' => $bailleurLit ? 200 : 403, 'listé' => (int) $bailleurLit,
                'partager' => $bailleurPartage ? $partage : 403, 'lister les liens' => $bailleurPartage ? 200 : 403,
            ] + $refus],
            self::ETRANGER => [self::PARTI, $refus],
        ] as $nom => [$auteur, $attendu]) {
            $porteur = $this->porteur($type);
            $document = $this->piece($porteur, $this->acteur($auteur));
            if ($corbeille) {
                $this->supprimer($porteur);
            }

            ksort($attendu);
            $lu = $this->gestes($nom, $document, $type);
            ksort($lu);
            $this->assertSame($attendu, $lu, $nom);
        }
    }

    /** La liste sans cible (« mes téléversements ») : le téléverseur en place garde sa pièce, l'agent parti non. */
    #[DataProvider('porteurs')]
    public function test_la_liste_des_televersements_suit_la_fiche(string $type, bool $corbeille): void
    {
        $porteur = $this->porteur($type);
        $pieces = [];
        foreach ([self::AGENT, self::PARTI] as $nom) {
            $pieces[$nom] = $this->piece($porteur, $this->acteur($nom));
        }
        if ($corbeille) {
            $this->supprimer($porteur);
        }

        foreach ([self::AGENT => true, self::PARTI => false] as $nom => $lu) {
            $this->actingAsApi($this->acteur($nom)->fresh());
            $this->assertSame($lu, $this->listeContient($pieces[$nom]), $nom);
        }
    }

    public function test_un_document_interne_garde_ses_lecteurs_quand_sa_fiche_est_supprimee(): void
    {
        foreach ([false, true] as $corbeille) {
            $sujet = $this->acteur(self::CLIENT);
            $fiche = Customer::factory()->create(['agency_id' => $this->a->id, 'user_id' => $sujet->id]);
            $interne = $this->piece($fiche, $this->acteur(self::PARTI), interne: true);
            if ($corbeille) {
                $this->supprimer($fiche);
            }

            foreach ([
                self::ADMIN => true, self::AGENT => true,
                self::PARTI => false, self::ETRANGER => false, self::CLIENT => false, self::BAILLEUR => false,
            ] as $nom => $lu) {
                $this->actingAsApi($this->acteur($nom)->fresh());
                $cas = $nom.($corbeille ? ' / corbeille' : ' / en place');
                $this->assertSame($lu ? 200 : 403, $this->getJson("/api/documents/{$interne->id}")->getStatusCode(), $cas);
                $this->assertSame($lu, $this->listeContient($interne, "filter[documentable_type]=customer&filter[documentable_id]={$fiche->id}"), $cas);
            }

            $this->actingAsApi($this->acteur(self::PARTI)->fresh())
                ->patchJson("/api/documents/{$interne->id}/visibility", ['is_internal' => false])->assertForbidden();
            $this->actingAsApi($this->acteur(self::ADMIN)->fresh())
                ->patchJson("/api/documents/{$interne->id}/visibility", ['is_internal' => false])->assertOk()
                ->assertJsonPath('data.is_internal', false);
        }
    }

    /** La liste SQL ne lit que les porteurs de `Document::PORTEURS` : un modèle neuf qui porte des documents doit y entrer. */
    public function test_la_liste_des_porteurs_est_complete(): void
    {
        $porteurs = [...array_values(Document::TARGET_ALIASES), ...Document::PROFILE_TYPES];
        foreach (File::allFiles(app_path('Models')) as $fichier) {
            if (str_contains($fichier->getContents(), "morphMany(Document::class, 'documentable')")) {
                $porteurs[] = 'App\\Models\\'.str_replace(['/', '.php'], ['\\', ''], $fichier->getRelativePathname());
            }
        }

        $this->assertContains(Guarantor::class, $porteurs, 'le relevé lit les modèles');
        $this->assertSame([], array_values(array_diff($porteurs, Document::PORTEURS)));
    }

    public function test_un_porteur_reellement_absent_vaut_refus(): void
    {
        $bien = $this->porteur('property');
        $document = $this->piece($bien, $this->acteur(self::AGENT));
        $bien->forceDelete();

        $attendu = ['lire' => 403, 'déposer une version' => 403, 'partager' => 403, 'lister les liens' => 403, 'listé' => 0, 'supprimer' => 403];
        foreach ([self::AGENT, self::ADMIN, self::BAILLEUR] as $nom) {
            $this->assertSame($attendu, $this->gestes($nom, $document, 'property'), $nom);
        }
        $this->actingAsApi($this->acteur(self::AGENT)->fresh());
        $this->assertFalse($this->listeContient($document));
    }
}
