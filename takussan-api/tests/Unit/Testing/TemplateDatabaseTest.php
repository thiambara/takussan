<?php

namespace Tests\Unit\Testing;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Foundation\Testing\RefreshDatabaseState;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Tests\Support\TemplateDatabase;
use Tests\Support\TestDatabase;
use Tests\TestCase;

/** TCK-3096 — la base de test est un clone : ce qu'il faut pour qu'il vaille des migrations rejouées. */
class TemplateDatabaseTest extends TestCase
{
    use RefreshDatabase;

    public function test_le_clone_porte_toutes_les_migrations_du_depot(): void
    {
        $fichiers = array_map(fn (string $f): string => basename($f, '.php'), glob(database_path('migrations/*.php')) ?: []);

        $this->assertGreaterThan(300, count($fichiers));
        // Dans ce sens seulement : la base porte aussi celles des paquets.
        $this->assertSame([], array_values(array_diff($fichiers, DB::table('migrations')->pluck('migration')->all())));
    }

    public function test_une_transaction_validee_salit_la_base_et_le_test_suivant_en_recoit_une_neuve(): void
    {
        DB::statement('CREATE TABLE salissure (id int)');
        DB::commit();
        DB::disconnect();

        // Ce que `RefreshDatabase` fait en trouvant la transaction déjà close.
        RefreshDatabaseState::$migrated = false;
        TestDatabase::ensureCreated($this->app);
        DB::purge();

        $this->assertTrue(RefreshDatabaseState::$migrated);
        $this->assertFalse(DB::getSchemaBuilder()->hasTable('salissure'));
        $this->assertTrue(DB::getSchemaBuilder()->hasTable('users'));
    }

    public function test_le_gabarit_se_perime_avec_ce_dont_le_schema_depend(): void
    {
        $racine = sys_get_temp_dir().'/takussan-gabarit-'.bin2hex(random_bytes(6));
        $fichiers = ['database/migrations/a.php', 'config/app.php', 'app/Enum.php', 'app/Ailleurs.php', 'composer.lock'];
        foreach ($fichiers as $fichier) {
            File::ensureDirectoryExists(dirname("{$racine}/{$fichier}"));
            file_put_contents("{$racine}/{$fichier}", '1');
        }
        $empreinte = fn (): string => TemplateDatabase::digest(['app/Enum.php'], $racine);

        try {
            $avant = $empreinte();
            $this->assertSame($avant, $empreinte());

            file_put_contents("{$racine}/app/Ailleurs.php", '2');
            $this->assertSame($avant, $empreinte(), 'un fichier que les migrations n’ont pas chargé ne périme rien');

            foreach (['database/migrations/a.php', 'config/app.php', 'app/Enum.php', 'composer.lock'] as $fichier) {
                file_put_contents("{$racine}/{$fichier}", '2');
                $this->assertNotSame($avant, $empreinte(), $fichier);
                file_put_contents("{$racine}/{$fichier}", '1');
            }

            file_put_contents("{$racine}/database/migrations/b.php", '1');
            $this->assertNotSame($avant, $empreinte(), 'une migration ajoutée');
        } finally {
            File::deleteDirectory($racine);
        }
    }
}
