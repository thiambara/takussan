<?php

namespace Tests\Feature\Account;

use App\Models\Booking;
use App\Models\Customer;
use App\Models\Document;
use App\Models\DocumentShareLink;
use App\Models\Enums\DocumentType;
use App\Models\Lease;
use App\Models\Profiles\OwnerProfile;
use App\Models\Property;
use App\Models\User;
use App\Services\Account\AccountDeletionService;
use App\Services\Model\DocumentShareLinkService;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\Support\FichiersReels;
use Tests\Support\RemoteDiskFake;
use Tests\TestCase;

/**
 * TCK-3200 (P260.03) — ce que l'effacement d'un compte fait de ses pièces : celles déposées sur le compte
 * partent, fichier compris ; celles qu'il a déposées dans un dossier d'agence dont il est le client restent,
 * sans nom de personne et datées pour leur purge, comme les pièces de profil ; aucun lien qu'il a créé vers
 * elles ne répond plus.
 */
class EffacementDesPiecesDuCompteTest extends TestCase
{
    use RefreshDatabase;

    private const NOM = 'CNI_Aminata_Diop';

    private User $user;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->user = User::factory()->create();
    }

    /** Une pièce avec son fichier, au nom de la personne, et un lien public créé par `$auteur`. */
    private function piece(Model $porteur, ?User $auteur = null, DocumentType $type = DocumentType::IdCard): Document
    {
        $auteur ??= $this->user;
        $document = Document::factory()->create([
            'documentable_type' => $porteur::class,
            'documentable_id' => $porteur->getKey(),
            'uploaded_by' => $auteur->id,
            'name' => self::NOM,
            'type' => $type->value,
        ]);
        $document->addMedia(FichiersReels::pdf(self::NOM.'.pdf'))->toMediaCollection('file');

        return $document;
    }

    private function lien(Document $document, User $auteur): DocumentShareLink
    {
        return app(DocumentShareLinkService::class)->create($document, $auteur);
    }

    private function assertRenommee(Document $document): void
    {
        $document->refresh();
        $media = $document->getFirstMedia('file');
        $this->assertSame('id_card', $document->name);
        $this->assertSame('id_card', $media->name);
        $this->assertSame('id_card.pdf', $media->file_name);
        Storage::disk($media->disk)->assertExists($media->getPathRelativeToRoot());
        $this->assertCount(1, Storage::disk($media->disk)->allFiles((string) $media->id));
    }

    public function test_les_pieces_deposees_sur_le_compte_partent_avec_leur_fichier_et_leurs_liens(): void
    {
        Sanctum::actingAs($this->user);
        $id = $this->postJson('/api/documents', [
            'documentable_type' => 'user', 'documentable_id' => $this->user->id,
            'name' => self::NOM, 'type' => 'id_card', 'file' => FichiersReels::pdf(self::NOM.'.pdf'),
        ])->assertCreated()->json('data.id');
        $token = $this->postJson("/api/documents/{$id}/share")->assertCreated()->json('data.token');
        $media = Document::query()->findOrFail($id)->getFirstMedia('file');
        $chemin = $media->getPathRelativeToRoot();
        Storage::disk($media->disk)->assertExists($chemin);
        $supprimee = $this->piece($this->user);
        $supprimee->delete();
        $autre = User::factory()->create();
        $dUnAutre = $this->piece($autre, $autre);

        app(AccountDeletionService::class)->anonymize($this->user);

        $this->app['auth']->forgetGuards();
        $this->getJson("/api/share/{$token}")->assertNotFound();
        $this->getJson("/api/share/{$token}/download")->assertNotFound();
        $this->assertSame([$dUnAutre->id], Document::withTrashed()->pluck('id')->all());
        Storage::disk($media->disk)->assertMissing($chemin);
        $this->assertSame(self::NOM, $dUnAutre->fresh()->name);
    }

    public function test_une_piece_de_son_dossier_d_agence_reste_renommee_datee_et_sans_lien_de_sa_main(): void
    {
        // Le chemin d'un disque distant n'est pas un fichier local : le renommage passe par le disque.
        RemoteDiskFake::install();
        $fiche = Customer::factory()->create(['user_id' => $this->user->id]);
        $agent = User::factory()->create();
        $dossiers = [
            $fiche,
            Booking::factory()->create(['customer_id' => $fiche->id]),
            Lease::factory()->create(['tenant_id' => $fiche->id]),
        ];
        $pieces = array_map(fn (Model $dossier) => $this->piece($dossier), $dossiers);
        $deLaPersonne = array_map(fn (Document $d) => $this->lien($d, $this->user), $pieces);
        $deLAgence = $this->lien($pieces[0], $agent);
        // Ce que l'agence a déposé elle-même au dossier garde son nom.
        $deLAgent = $this->piece($fiche, $agent);

        app(AccountDeletionService::class)->anonymize($this->user);

        foreach ($pieces as $piece) {
            $this->assertRenommee($piece);
            $this->assertSame(now()->toDateString(), $piece->metadata[Document::RELATION_ENDED_AT]);
        }
        foreach ($deLaPersonne as $lien) {
            $this->getJson("/api/share/{$lien->token}")->assertStatus(410);
        }
        $this->getJson("/api/share/{$deLAgence->token}")->assertOk()->assertJsonPath('data.document.name', 'id_card');
        $this->assertSame(self::NOM, $deLAgent->fresh()->name);
        $this->assertNull($deLAgent->fresh()->metadata);
    }

    /** L'agent qui efface son compte ne débaptise pas les documents qu'il a rangés pour l'agence. */
    public function test_les_documents_ranges_pour_l_agence_gardent_leur_nom(): void
    {
        $document = $this->piece(Property::factory()->create(['user_id' => $this->user->id]));

        app(AccountDeletionService::class)->anonymize($this->user);

        $this->assertSame(self::NOM, $document->fresh()->name);
    }

    public function test_les_pieces_de_profil_perdent_aussi_le_nom_de_leur_fichier_et_leurs_liens(): void
    {
        $piece = $this->piece(OwnerProfile::factory()->create(['user_id' => $this->user->id]));
        $lien = $this->lien($piece, $this->user);

        app(AccountDeletionService::class)->anonymize($this->user);

        $this->assertRenommee($piece);
        $this->assertNotNull($lien->fresh()->revoked_at);
    }

    /** `kyc:prune-ended-pieces` : cinq ans après la date posée, les seules pièces de vérification. */
    public function test_les_pieces_datees_partent_cinq_ans_apres_l_effacement(): void
    {
        $fiche = Customer::factory()->create(['user_id' => $this->user->id]);
        $identite = $this->piece($fiche);
        $autreType = $this->piece($fiche, type: DocumentType::Other);
        app(AccountDeletionService::class)->anonymize($this->user);
        $nonDatee = $this->piece($fiche, User::factory()->create());

        $this->travel(5)->years();
        $this->artisan('kyc:prune-ended-pieces')->assertSuccessful();
        $this->assertNotNull($identite->fresh());

        $this->travel(2)->days();
        $this->artisan('kyc:prune-ended-pieces')->assertSuccessful();
        $this->assertNull(Document::withTrashed()->find($identite->id));
        $this->assertNotNull($autreType->fresh());
        $this->assertNotNull($nonDatee->fresh());
    }
}
