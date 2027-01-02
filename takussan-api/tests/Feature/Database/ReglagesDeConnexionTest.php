<?php

namespace Tests\Feature\Database;

use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** ADR-0177 — ce que chaque connexion PostgreSQL de l'application pose à son ouverture. */
class ReglagesDeConnexionTest extends TestCase
{
    public function test_le_jit_est_coupe_et_le_schema_est_public(): void
    {
        $this->assertSame('off', DB::scalar("select current_setting('jit')"));
        $this->assertSame('public', DB::scalar("select current_setting('search_path')"));
        $this->assertSame(0, (int) DB::scalar('select count(*) from pg_prepared_statements'));
    }

    public function test_la_connexion_ne_se_garde_d_une_requete_a_l_autre_que_sur_demande(): void
    {
        $this->assertFalse(config('database.connections.pgsql.options')[\PDO::ATTR_PERSISTENT]);
    }
}
