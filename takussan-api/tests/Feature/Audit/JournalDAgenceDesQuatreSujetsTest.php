<?php

namespace Tests\Feature\Audit;

use App\Models\Activity;
use App\Models\Agency;
use App\Models\Customer;
use App\Models\Document;
use App\Models\Enums\DocumentType;
use App\Models\Inventory;
use App\Models\Lease;
use App\Models\Profiles\OwnerProfile;
use App\Models\Property;
use App\Models\Task;
use App\Models\TenantOnboardingChecklist;
use App\Models\User;
use App\Services\Agency\AgenceDeLObjet;
use App\Services\Tenant\TenantOnboardingService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\ApiTestCase;
use Tests\Concerns\CreatesAgencyMembers;

/**
 * TCK-4024 (P348.04 ; ADR-0044, amendement « ce que l'agence lit au journal », point 4) — une tâche, un état des lieux,
 * la liste d'entrée d'un locataire et un document entrent au journal de l'agence de leur parent, parent supprimé
 * compris. Une pièce de profil (carte d'identité, RIB) n'est d'aucune agence : ses lignes restent à la console.
 */
class JournalDAgenceDesQuatreSujetsTest extends ApiTestCase
{
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private const MIGRATION = 'migrations/2026_12_26_402400_backfill_agency_id_of_child_subjects_on_activity_log.php';

    private Agency $agence;

    private User $admin;

    private User $voisin;

    private Lease $bail;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake(config('media-library.disk_name'));
        Storage::fake(config('media-library.public_disk_name'));
        $this->agence = Agency::factory()->create();
        $this->admin = $this->agencyAdmin($this->agence);
        $this->voisin = $this->agencyAdmin(Agency::factory()->create());
        $this->bail = Lease::factory()->create([
            'agency_id' => $this->agence->id, 'property_id' => Property::factory()->create(['agency_id' => $this->agence->id])->id,
        ]);
    }

    /** @return list<string> les événements lus par `$qui` au journal de son agence, pour un type de sujet */
    private function lus(User $qui, string $sujet): array
    {
        $this->actingAsApi($qui);

        return collect($this->apiGet('/api/audit-log?per_page=100')->assertOk()->json('data'))
            ->where('subject_type', $sujet)->sortBy('id')->pluck('event')->values()->all();
    }

    public function test_une_tache_creee_puis_supprimee_se_lit_dans_le_journal_et_dans_son_historique(): void
    {
        $fiche = Customer::factory()->create(['agency_id' => $this->agence->id]);
        $this->actingAsApi($this->admin);
        $id = $this->apiPost('/api/tasks', ['title' => 'Rappeler', 'taskable_type' => Customer::class, 'taskable_id' => $fiche->id])->assertCreated()->json('data.id');
        $fiche->delete(); // parent supprimé compris
        $this->apiDelete("/api/tasks/{$id}")->assertSuccessful();

        $this->assertSame(['created', 'deleted'], $this->lus($this->admin, Task::class));
        $this->assertCount(2, $this->apiGet("/api/audit-log/task/{$id}")->assertOk()->json('data'));
        $this->assertSame([], $this->lus($this->voisin, Task::class));
    }

    public function test_une_version_de_document_se_lit(): void
    {
        $document = Document::factory()->create([
            'documentable_type' => Lease::class, 'documentable_id' => $this->bail->id, 'uploaded_by' => $this->admin->id,
            'type' => DocumentType::LeaseContract, 'is_verified' => true, 'verified_by' => $this->admin->id,
        ]);
        $this->bail->delete();
        $this->actingAsApi($this->admin);
        $this->postJson("/api/documents/{$document->id}/versions", ['file' => UploadedFile::fake()->create('v1.pdf', 100, 'application/pdf')])->assertCreated();

        $lus = $this->lus($this->admin, Document::class);
        $this->assertEqualsCanonicalizing(['document_verification_reset', 'document.version.uploaded'], $lus);
        $this->assertSame([], $this->lus($this->voisin, Document::class));
    }

    public function test_un_etat_des_lieux_remis_en_brouillon_se_lit(): void
    {
        $etat = Inventory::factory()->pendingSignature()->create([
            'lease_id' => $this->bail->id, 'property_id' => $this->bail->property_id, 'tenant_id' => $this->bail->tenant_id, 'conducted_by' => $this->admin->id,
        ]);
        $this->actingAsApi($this->admin);
        $this->postJson("/api/inventories/{$etat->id}/return-to-draft")->assertOk();

        $this->assertNotSame([], $this->lus($this->admin, Inventory::class));
        $this->assertSame([], $this->lus($this->voisin, Inventory::class));
    }

    public function test_la_liste_d_entree_se_lit(): void
    {
        $liste = TenantOnboardingChecklist::factory()->create(['lease_id' => $this->bail->id]);
        app(TenantOnboardingService::class)->markItem($liste, TenantOnboardingChecklist::ITEM_WELCOME_SEEN);

        $this->assertSame(['tenant_checklist_item_completed'], $this->lus($this->admin, TenantOnboardingChecklist::class));
        $this->assertSame([], $this->lus($this->voisin, TenantOnboardingChecklist::class));
    }

    /** La pièce de profil n'est d'aucune agence au JOURNAL ; l'agence de l'objet, elle, ne change pas (ADR-0048). */
    public function test_une_piece_de_profil_ne_rend_aucune_agence(): void
    {
        $profil = $this->profilDeLAgence();
        foreach (Document::PIECE_TYPES as $type) {
            $piece = Document::factory()->create(['documentable_type' => OwnerProfile::class, 'documentable_id' => $profil->id, 'type' => $type, 'is_verified' => true, 'verified_by' => $this->admin->id]);
            $this->assertNull($piece->auditAgencyId(), $type->value);
            $this->assertSame($this->agence->id, app(AgenceDeLObjet::class)->pour($piece), $type->value);
            $piece->logVerificationReset($this->admin);
        }
        $this->assertSame(3, Activity::query()->where('subject_type', Document::class)->whereNull('agency_id')->count());
        $this->assertSame([], $this->lus($this->admin, Document::class));

        $autre = Document::factory()->create(['documentable_type' => OwnerProfile::class, 'documentable_id' => $profil->id, 'type' => DocumentType::ManagementMandate]);
        $this->assertSame($this->agence->id, $autre->auditAgencyId());
    }

    public function test_l_agence_est_celle_du_parent_et_nulle_sans_parent(): void
    {
        $this->assertSame($this->agence->id, Document::factory()->create(['documentable_type' => Agency::class, 'documentable_id' => $this->agence->id, 'type' => 'other'])->auditAgencyId());
        $this->assertNull(Document::factory()->create(['documentable_type' => User::class, 'documentable_id' => $this->admin->id, 'type' => 'other'])->auditAgencyId());
        $this->assertNull(Task::factory()->create(['taskable_type' => null, 'taskable_id' => null])->auditAgencyId());
        $bien = Property::factory()->create(['agency_id' => $this->agence->id]);
        $etat = Inventory::factory()->create(['lease_id' => Lease::factory()->create(['agency_id' => null, 'property_id' => $bien->id])->id, 'property_id' => $bien->id]);
        $bien->delete();
        $this->assertSame($this->agence->id, $etat->refresh()->auditAgencyId());
    }

    public function test_la_migration_rattache_les_lignes_passees_sauf_les_pieces_de_profil(): void
    {
        $bien = Property::factory()->create(['agency_id' => $this->agence->id]);
        $profil = $this->profilDeLAgence();
        $etat = Inventory::factory()->create(['lease_id' => $this->bail->id, 'property_id' => $bien->id]);
        $document = fn (string $type, int $id, string $nature = 'other') => Document::factory()->create(['documentable_type' => $type, 'documentable_id' => $id, 'type' => $nature])->id;
        $autre = Agency::factory()->create();
        $tache = Task::factory()->create(['taskable_type' => Property::class, 'taskable_id' => $bien->id]);
        $bien->delete();
        DB::table('activity_log')->delete();

        $lignes = [
            'tache' => [$this->ligne(Task::class, $tache->id), $this->agence->id],
            'tache_sans_parent' => [$this->ligne(Task::class, Task::factory()->create(['taskable_type' => null, 'taskable_id' => null])->id), null],
            'etat' => [$this->ligne(Inventory::class, $etat->id), $this->agence->id],
            'liste' => [$this->ligne(TenantOnboardingChecklist::class, TenantOnboardingChecklist::factory()->create(['lease_id' => $this->bail->id])->id), $this->agence->id],
            'document_du_bail' => [$this->ligne(Document::class, $document(Lease::class, $this->bail->id)), $this->agence->id],
            'document_de_l_etat' => [$this->ligne(Document::class, $document(Inventory::class, $etat->id)), $this->agence->id],
            'document_de_l_agence' => [$this->ligne(Document::class, $document(Agency::class, $this->agence->id)), $this->agence->id],
            'mandat_d_un_profil' => [$this->ligne(Document::class, $document(OwnerProfile::class, $profil->id, 'management_mandate')), $this->agence->id],
            'piece_de_profil' => [$this->ligne(Document::class, $document(OwnerProfile::class, $profil->id, 'id_card')), null],
            'document_d_un_compte' => [$this->ligne(Document::class, $document(User::class, $this->admin->id)), null],
            'sujet_disparu' => [$this->ligne(Document::class, 999_999_999), null],
            'deja_rattachee' => [$this->ligne(Task::class, $tache->id, $autre->id), $autre->id],
            'autre_sujet' => [$this->ligne(User::class, $this->admin->id), null],
        ];
        $migration = require database_path(self::MIGRATION);
        $migration->up();
        foreach ($lignes as $nom => [$id, $attendu]) {
            $this->assertSame($attendu, Activity::query()->findOrFail($id)->agency_id, $nom);
        }

        // Rejouable, et sans retour en arrière : la ligne rattachée dit vrai, l'ancien code l'ignore.
        $migration->down();
        $migration->up();
        $this->assertSame($this->agence->id, Activity::query()->findOrFail($lignes['tache'][0])->agency_id);
        $this->assertSame($autre->id, Activity::query()->findOrFail($lignes['deja_rattachee'][0])->agency_id);
    }

    private function profilDeLAgence(): OwnerProfile
    {
        return OwnerProfile::factory()->create(['agency_id' => $this->agence->id]);
    }

    /** Une ligne « d'avant » : écrite sans passer par le modèle, donc sans rattachement. */
    private function ligne(string $sujet, int $id, ?int $agence = null): int
    {
        return DB::table('activity_log')->insertGetId([
            'log_name' => 'default', 'description' => 'avant', 'event' => 'updated', 'subject_type' => $sujet, 'subject_id' => $id,
            'agency_id' => $agence, 'properties' => '{}', 'created_at' => now(), 'updated_at' => now(),
        ]);
    }
}
