<?php

namespace Tests\Feature\Database;

use App\Models\Agency;
use App\Models\Enums\PropertyStatus;
use App\Models\Enums\PropertyVisibility;
use App\Models\Property;
use App\Models\User;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use RuntimeException;
use Spatie\Activitylog\Models\Activity;
use Tests\TestCase;

/** TCK-4035 (P341.08 ; ADR-0157) — chaque bien sans agence rejoint l'espace de son auteur, puis l'agence est obligatoire. */
class BienToujoursDansUneAgenceMigrationTest extends TestCase
{
    use RefreshDatabase;

    private function migration(): object
    {
        return require database_path('migrations/2026_12_26_403500_require_agency_id_on_properties.php');
    }

    /** L'état d'avant : la colonne nullable, et un bien que plus rien ne rattache. */
    private function orphelin(User $auteur, array $etat = []): Property
    {
        $bien = Property::factory()->create($etat + ['user_id' => $auteur->id, 'agency_id' => Agency::factory()->create()->id]);
        DB::table('properties')->where('id', $bien->id)->update(['agency_id' => null]);

        return $bien;
    }

    public function test_le_bien_orphelin_d_un_hote_rejoint_son_espace_sans_autre_changement(): void
    {
        $this->migration()->down();
        $hote = User::factory()->hoteIndividuel()->create();
        $espace = Agency::query()->where('primary_admin_id', $hote->id)->sole();
        $publie = $this->orphelin($hote, ['status' => PropertyStatus::Rented, 'visibility' => PropertyVisibility::Private]);
        $supprime = $this->orphelin($hote);
        DB::table('properties')->where('id', $supprime->id)->update(['deleted_at' => now()]);
        $ailleurs = Property::factory()->create(['agency_id' => Agency::factory()->create()->id]);
        $avant = (array) DB::table('properties')->find($publie->id);

        $this->migration()->up();

        $apres = (array) DB::table('properties')->find($publie->id);
        $this->assertSame($espace->id, $apres['agency_id']);
        $this->assertSame(
            array_diff_key($avant, ['agency_id' => 1, 'updated_at' => 1]),
            array_diff_key($apres, ['agency_id' => 1, 'updated_at' => 1]),
        );
        $this->assertSame($espace->id, DB::table('properties')->where('id', $supprime->id)->value('agency_id'));
        $this->assertSame($ailleurs->agency_id, $ailleurs->fresh()->agency_id);
        $this->assertSame(1, $espace->fresh()->properties_count, 'le bien supprimé ne compte pas');

        $ligne = Activity::query()->where('subject_type', Property::class)->where('subject_id', $publie->id)->latest('id')->first();
        $this->assertSame('updated', $ligne->event);
        $this->assertSame($espace->id, $ligne->agency_id);
        $this->assertSame($espace->id, data_get($ligne->attribute_changes, 'attributes.agency_id'));
    }

    public function test_un_bien_sans_espace_ou_aller_arrete_la_migration_sans_rien_ecrire(): void
    {
        $this->migration()->down();
        $hote = User::factory()->hoteIndividuel()->create();
        $rattachable = $this->orphelin($hote);
        $sansEspace = $this->orphelin(User::factory()->create());
        $deux = User::factory()->hoteIndividuel()->create();
        Agency::factory()->individual()->create(['primary_admin_id' => $deux->id]);
        $ambigu = $this->orphelin($deux);
        $lignes = Activity::query()->count();

        try {
            $this->migration()->up();
            $this->fail('la migration aurait dû s\'arrêter');
        } catch (RuntimeException $e) {
            $this->assertStringContainsString("#{$sansEspace->id} ", $e->getMessage());
            $this->assertStringContainsString("#{$ambigu->id} ", $e->getMessage());
            $this->assertStringNotContainsString("#{$rattachable->id} ", $e->getMessage());
        }

        $this->assertSame(3, DB::table('properties')->whereNull('agency_id')->count());
        $this->assertSame($lignes, Activity::query()->count());
        $this->assertSame(0, Agency::query()->where('primary_admin_id', $hote->id)->sole()->properties_count);
    }

    public function test_la_base_refuse_un_bien_sans_agence(): void
    {
        $bien = Property::factory()->create();

        $this->expectException(QueryException::class);
        $this->expectExceptionMessage('null value in column "agency_id"');
        DB::table('properties')->where('id', $bien->id)->update(['agency_id' => null]);
    }

    public function test_la_base_refuse_de_detruire_une_agence_qui_a_un_bien(): void
    {
        $bien = Property::factory()->create(['agency_id' => Agency::factory()->create()->id]);

        $this->expectException(QueryException::class);
        $this->expectExceptionMessage('properties_agency_id_foreign');
        DB::table('agencies')->where('id', $bien->agency_id)->delete();
    }

    public function test_down_rend_la_colonne_nullable_et_l_ancienne_cle(): void
    {
        $bien = Property::factory()->create(['agency_id' => Agency::factory()->create()->id]);

        $this->migration()->down();
        DB::table('agencies')->where('id', $bien->agency_id)->delete();

        $this->assertNull(DB::table('properties')->where('id', $bien->id)->value('agency_id'));
    }
}
