<?php

namespace Tests\Feature\Admin\Platform;

use App\Models\Agency;
use App\Models\Booking;
use App\Models\Customer;
use App\Models\Document;
use App\Models\Enums\ContractType;
use App\Models\Enums\Currency;
use App\Models\Enums\DocumentType;
use App\Models\Enums\DossierPiece;
use App\Models\Enums\RentPeriod;
use App\Models\Lease;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Property;
use App\Models\User;
use App\Services\Booking\BookingDossierService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Tests\Support\SessionsDImpersonation;
use Tests\TestCase;

/**
 * TCK-3316 (P276.03, ADR-0055 § 3 amendée le 2026-12-23) — sous impersonation, une pièce (`id_card`, `rib`,
 * `ninea`) est refusée QUEL QUE SOIT SON PORTEUR : celles qu'un candidat dépose dans son dossier de réservation,
 * garant compris, comme celles d'un profil ({@see ImpersonationProfilePiecesTest}). Le dossier garde l'état de
 * chaque pièce, sans nom de fichier, identifiant ni URL.
 *
 * Chaque cas porte son versant ouvert : la même lecture, sous le jeton de la personne.
 */
class ImpersonationDossierPiecesTest extends TestCase
{
    use RefreshDatabase;
    use SessionsDImpersonation;

    private Agency $agence;

    private User $admin;

    private User $candidat;

    private Customer $fiche;

    private Booking $candidature;

    private Document $identite;

    private Document $identiteDuGarant;

    private Document $ordinaire;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();

        $this->agence = Agency::factory()->create();
        $this->admin = User::factory()->create();
        AgencyAdminProfile::factory()->create(['user_id' => $this->admin->id, 'agency_id' => $this->agence->id]);
        $this->candidat = User::factory()->create();
        $this->fiche = Customer::factory()->create(['agency_id' => $this->agence->id, 'user_id' => $this->candidat->id]);
        $bien = Property::factory()->published()->create([
            'agency_id' => $this->agence->id, 'currency' => Currency::XOF,
            'contract_type' => ContractType::Rent, 'rent_period' => RentPeriod::Monthly, 'price' => '300000',
        ]);

        Sanctum::actingAs($this->admin);
        $this->candidature = Booking::query()->findOrFail($this->postJson('/api/bookings', [
            'kind' => 'application', 'property_id' => $bien->id,
            'customer_id' => $this->fiche->id, 'start_date' => now()->addMonth()->toDateString(),
        ])->assertCreated()->json('data.id'));
        app(BookingDossierService::class)->addPieces($this->candidature, DossierPiece::forGuarantor());

        Sanctum::actingAs($this->candidat);
        $this->identite = $this->deposer('identity', 'cni-du-candidat.pdf');
        $this->identiteDuGarant = $this->deposer('guarantor_identity', 'cni-du-garant.pdf');
        $this->ordinaire = $this->deposer('payslips', 'bulletins.pdf');

        $this->assertTrue($this->identite->isPiece() && $this->identiteDuGarant->isPiece());
        $this->assertFalse($this->identite->isProfilePiece() || $this->ordinaire->isPiece());
    }

    public function test_le_candidat_ne_se_fait_lire_aucune_piece_sous_session(): void
    {
        $this->sousSonJeton($this->candidat);
        $this->assertLitLesPieces();
        $this->assertContainsEquals($this->identite->id, $this->idsDe('/api/documents'));
        $this->assertStringContainsString("\"document_id\":{$this->identite->id}", $this->corps('/api/me/document-vault'));
        $this->assertContainsEquals($this->identite->id, $this->getJson('/api/dashboard/tenant')->assertOk()->json('data.documents.recent.*.id'));

        $this->sousSession($this->candidat);
        $this->assertNeLitQueLOrdinaire();
        $this->assertEqualsCanonicalizing([$this->ordinaire->id], $this->idsDe('/api/documents'));
        $coffre = $this->corps('/api/me/document-vault');
        $this->assertStringContainsString("\"document_id\":{$this->ordinaire->id}", $coffre);
        $this->assertSansTraceDesPieces($coffre);
        $recents = $this->corps('/api/dashboard/tenant');
        $this->assertStringContainsString($this->ordinaire->name, $recents);
        $this->assertSansTraceDesPieces($recents);
    }

    public function test_l_admin_de_l_agence_non_plus_ni_par_la_fiche_du_client(): void
    {
        $cible = '/api/documents?filter[documentable_type]=booking&filter[documentable_id]='.$this->candidature->id;
        $commun = ['documentable_type' => Customer::class, 'documentable_id' => $this->fiche->id, 'uploaded_by' => $this->candidat->id, 'is_internal' => false];
        Document::factory()->create($commun + ['type' => DocumentType::IdCard, 'name' => 'cni-du-candidat-fiche.pdf']);
        Document::factory()->create($commun + ['type' => DocumentType::Other, 'name' => 'attestation.pdf']);
        $fiche = "/api/customers/{$this->fiche->id}?include=documents";

        $this->sousSonJeton($this->admin);
        $this->assertLitLesPieces();
        $this->assertContainsEquals($this->identite->id, $this->idsDe($cible));
        $this->assertStringContainsString('cni-du-candidat', $this->corps($fiche));

        $this->sousSession($this->admin);
        $this->assertNeLitQueLOrdinaire();
        $this->assertEqualsCanonicalizing([$this->ordinaire->id], $this->idsDe($cible));
        $corps = $this->corps($fiche);
        $this->assertStringContainsString('attestation.pdf', $corps);
        $this->assertSansTraceDesPieces($corps);
    }

    /** Les trois portées de la liste qui ne passent pas par une fiche : l'agence, un bien avec ses baux, un bail. */
    public function test_les_pieces_d_un_bail_sortent_de_l_agence_du_bien_et_du_compte(): void
    {
        $bien = Property::factory()->create(['agency_id' => $this->agence->id]);
        $bail = Lease::factory()->create(['agency_id' => $this->agence->id, 'property_id' => $bien->id, 'status' => 'active']);
        $commun = ['documentable_type' => Lease::class, 'documentable_id' => $bail->id, 'uploaded_by' => $this->admin->id, 'is_internal' => false];
        $rib = Document::factory()->create($commun + ['type' => DocumentType::Rib]);
        $autre = Document::factory()->create($commun + ['type' => DocumentType::Other]);
        $listes = [
            '/api/documents?filter[agency]=current',
            "/api/documents?filter[property_with_leases]={$bien->id}",
            "/api/documents?filter[documentable_type]=lease&filter[documentable_id]={$bail->id}",
        ];
        $compte = "/api/leases/{$bail->id}?include=documentsCount";

        $this->sousSonJeton($this->admin);
        foreach ($listes as $liste) {
            $this->assertEqualsCanonicalizing([$rib->id, $autre->id], $this->idsDe($liste), $liste);
        }
        $avant = $this->getJson($compte)->assertOk()->json('data.documents_count');

        $this->sousSession($this->admin);
        foreach ($listes as $liste) {
            $this->assertEqualsCanonicalizing([$autre->id], $this->idsDe($liste), $liste);
        }
        $this->assertSame($avant - 1, $this->getJson($compte)->assertOk()->json('data.documents_count'));
    }

    private function deposer(string $piece, string $nom): Document
    {
        $this->post("/api/bookings/{$this->candidature->id}/dossier/{$piece}/document", [
            'file' => UploadedFile::fake()->create($nom, 12, 'application/pdf'),
        ], ['Accept' => 'application/json'])->assertCreated();

        return Document::query()->latest('id')->firstOrFail();
    }

    private function sousSonJeton(User $personne): void
    {
        $this->avecLeJeton($personne->createToken('mobile')->plainTextToken);
    }

    private function sousSession(User $personne): void
    {
        $this->avecLeJeton($this->ouvrirUneSession(cible: $personne)['jeton']);
    }

    private function assertLitLesPieces(): void
    {
        foreach ([$this->identite, $this->identiteDuGarant, $this->ordinaire] as $document) {
            $this->getJson("/api/documents/{$document->id}")->assertOk();
        }
        $this->assertSame($this->identite->id, $this->piecesDuDossier()['identity']['document']['id']);
        $this->assertSame($this->identiteDuGarant->id, $this->piecesDuDossier()['guarantor_identity']['document']['id']);
    }

    private function assertNeLitQueLOrdinaire(): void
    {
        foreach ([$this->identite, $this->identiteDuGarant] as $piece) {
            $this->getJson("/api/documents/{$piece->id}")->assertForbidden();
            $this->getJson("/api/documents/{$piece->id}/versions")->assertForbidden();
        }
        $this->getJson("/api/documents/{$this->ordinaire->id}")->assertOk();

        // Le dossier garde l'ÉTAT : reçue, et quand. Jamais le fichier.
        $pieces = $this->piecesDuDossier();
        foreach (['identity', 'guarantor_identity'] as $piece) {
            $this->assertTrue($pieces[$piece]['received']);
            $this->assertNotNull($pieces[$piece]['received_at']);
            $this->assertNull($pieces[$piece]['document']);
        }
        $this->assertSame($this->ordinaire->id, $pieces['payslips']['document']['id']);
        $this->assertSansTraceDesPieces($this->corps("/api/bookings/{$this->candidature->id}/dossier"));
    }

    private function assertSansTraceDesPieces(string $corps): void
    {
        $this->assertStringNotContainsString('cni-du-candidat', $corps);
        $this->assertStringNotContainsString('cni-du-garant', $corps);
    }

    /** @return array<string, array<string, mixed>> */
    private function piecesDuDossier(): array
    {
        return collect($this->getJson("/api/bookings/{$this->candidature->id}/dossier")->assertOk()->json('data.pieces'))
            ->keyBy('piece')->all();
    }

    /** @return list<int> */
    private function idsDe(string $adresse): array
    {
        return $this->getJson($adresse)->assertOk()->json('data.*.id');
    }

    private function corps(string $adresse): string
    {
        return (string) $this->getJson($adresse)->assertOk()->getContent();
    }
}
