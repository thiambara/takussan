<?php

namespace Tests\Feature\Api\Property;

use App\Models\Agency;
use App\Models\Enums\PropertyStatus;
use App\Models\Enums\PropertyVisibility;
use App\Models\Property;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\ApiTestCase;
use Tests\Concerns\CreatesAgencyMembers;
use Tests\Support\PubliePret;

/**
 * P147.02 (TCK-1431) — archiver par le `PATCH` du bien, et en sortir, écrit les mêmes colonnes que
 * `PUT …/status` : les deux passent par `PropertyPublication`. Avant, le `PATCH` n'écrivait que le
 * statut : le bien archivé restait public et publié, et un retour à `available` le remettait au
 * catalogue sans republication.
 */
class PropertyArchivageParPatchTest extends ApiTestCase
{
    use CreatesAgencyMembers;
    use PubliePret;
    use RefreshDatabase;

    private const COLONNES = ['status', 'visibility', 'published_at', 'archived_at'];

    private Agency $agency;

    private User $agent;

    protected function setUp(): void
    {
        parent::setUp();

        $this->agency = Agency::factory()->create(['moderation_required' => false]);
        $this->agent = $this->agencyAgent($this->agency);
        $this->rendrePubliable($this->agent);
        $this->actingAsApi($this->agent);
    }

    private function bienEnLigne(): Property
    {
        return Property::factory()->create([
            'user_id' => $this->agent->id,
            'agency_id' => $this->agency->id,
            'status' => PropertyStatus::Available,
            'visibility' => PropertyVisibility::Public,
            'published_at' => now()->subDay(),
            'archived_at' => null,
        ]);
    }

    /**
     * Les colonnes écrites, `archived_at` réduit à posé/nul (l'heure diffère d'un appel à l'autre).
     *
     * @return array<string, mixed>
     */
    private function colonnes(Property $bien): array
    {
        $bien->refresh();

        return [
            'status' => $bien->status,
            'visibility' => $bien->visibility,
            'published_at' => $bien->published_at?->toIso8601String(),
            'archived_at' => $bien->archived_at !== null,
        ];
    }

    public function test_archiver_par_le_patch_ecrit_ce_qu_ecrit_put_status(): void
    {
        $parPatch = $this->bienEnLigne();
        $parPut = $this->bienEnLigne();

        $this->patchJson("/api/properties/{$parPatch->id}", ['status' => 'archived'])->assertOk();
        $this->putJson("/api/properties/{$parPut->id}/status", ['status' => 'archived'])->assertOk();

        $this->assertSame($this->colonnes($parPut), $this->colonnes($parPatch));
        $this->assertSame([
            'status' => PropertyStatus::Archived,
            'visibility' => PropertyVisibility::Private,
            'published_at' => null,
            'archived_at' => true,
        ], $this->colonnes($parPatch));
    }

    public function test_sortir_d_archive_par_le_patch_ecrit_ce_qu_ecrit_put_status(): void
    {
        $parPatch = $this->bienEnLigne();
        $parPut = $this->bienEnLigne();
        $this->putJson("/api/properties/{$parPatch->id}/status", ['status' => 'archived'])->assertOk();
        $this->putJson("/api/properties/{$parPut->id}/status", ['status' => 'archived'])->assertOk();

        $this->patchJson("/api/properties/{$parPatch->id}", ['status' => 'unavailable'])->assertOk();
        $this->putJson("/api/properties/{$parPut->id}/status", ['status' => 'unavailable'])->assertOk();

        $this->assertSame($this->colonnes($parPut), $this->colonnes($parPatch));
        $this->assertFalse($this->colonnes($parPatch)['archived_at']);
    }

    public function test_un_bien_archive_par_le_patch_ne_revient_pas_au_catalogue_sans_republication(): void
    {
        $bien = $this->bienEnLigne();

        $this->patchJson("/api/properties/{$bien->id}", ['status' => 'archived'])->assertOk();
        $this->patchJson("/api/properties/{$bien->id}", ['status' => 'available'])->assertOk();

        $this->assertFalse(Property::query()->public()->whereKey($bien->id)->exists());
    }

    /** TCK-4063 (P363.01) — « Publier » un bien archivé l'en sort tout à fait : sa date d'archivage s'efface. */
    public function test_publier_un_bien_archive_efface_sa_date_d_archivage(): void
    {
        $bien = $this->bienEnLigne();
        $this->putJson("/api/properties/{$bien->id}/status", ['status' => 'archived'])->assertOk();

        $this->postJson("/api/properties/{$bien->id}/publish")->assertOk();

        $this->assertFalse($this->colonnes($bien)['archived_at']);
        $this->assertTrue($bien->isOnline());
    }

    /** TCK-4063 (P363.02) — le changement de statut dit si le bien est en ligne : sorti d'archive, il ne l'est pas. */
    public function test_le_changement_de_statut_dit_si_le_bien_est_en_ligne(): void
    {
        $bien = $this->bienEnLigne();
        $changer = fn (string $statut) => $this->putJson("/api/properties/{$bien->id}/status", ['status' => $statut])->assertOk();

        $changer('unavailable')->assertJsonPath('data.is_online', false);
        $changer('available')->assertJsonPath('data.is_online', true);
        $changer('archived');
        $changer('available')->assertJsonPath('data.status', 'available')->assertJsonPath('data.is_online', false);
    }

    public function test_la_migration_efface_la_date_des_seuls_biens_rouverts(): void
    {
        $rouvert = $this->bienEnLigne();
        $archive = $this->bienEnLigne();
        DB::table('properties')->where('id', $rouvert->id)->update(['archived_at' => now()]);
        DB::table('properties')->where('id', $archive->id)->update(['archived_at' => now(), 'status' => 'archived']);

        (require database_path('migrations/2026_12_27_363010_clear_archived_at_of_reopened_properties.php'))->up();

        $this->assertFalse($this->colonnes($rouvert)['archived_at']);
        $this->assertTrue($this->colonnes($archive)['archived_at']);
    }
}
