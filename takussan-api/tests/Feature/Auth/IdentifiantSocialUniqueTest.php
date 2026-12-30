<?php

namespace Tests\Feature\Auth;

use App\Models\User;
use App\Services\Auth\OAuthProvisioningService;
use Illuminate\Database\Events\TransactionRolledBack;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Notification;
use Laravel\Socialite\Contracts\User as SocialiteUser;
use Mockery;
use PHPUnit\Framework\Attributes\TestWith;
use RuntimeException;
use Tests\Support\RetourDuFournisseur;
use Tests\TestCase;

/** P296.10 (TCK-3592) — un identifiant Google ou Facebook ne désigne qu'un compte, même si deux retours se croisent. */
class IdentifiantSocialUniqueTest extends TestCase
{
    use RefreshDatabase;
    use RetourDuFournisseur;

    #[TestWith(['google_id'])]
    #[TestWith(['facebook_id'])]
    public function test_un_doublon_est_refuse_par_la_base(string $colonne): void
    {
        User::factory()->count(2)->create([$colonne => null]);
        User::factory()->create([$colonne => 'pris']);

        $this->expectException(UniqueConstraintViolationException::class);
        User::factory()->create([$colonne => 'pris']);
    }

    #[TestWith(['google', 'croise@example.com'])]
    #[TestWith(['google', null])]
    #[TestWith(['facebook', null])]
    public function test_deux_retours_croises_menent_au_meme_compte(string $fournisseur, ?string $email): void
    {
        Notification::fake();
        $creerLAutre = fn (): User => User::factory()->create([$fournisseur.'_id' => 'meme', 'email' => $email]);
        // Le second retour insère entre la recherche du premier et son insertion : l'index refuse le premier.
        $croise = false;
        User::creating(function () use (&$croise, $creerLAutre): void {
            if (! $croise) {
                $croise = true;
                $creerLAutre();
            }
        });
        // Une seule connexion joue les deux : l'annulation du premier emporte aussi le second, qu'on remet ici comme
        // l'aurait laissé sa propre transaction, validée.
        $gagnant = null;
        Event::listen(TransactionRolledBack::class, function () use (&$gagnant, $creerLAutre): void {
            $gagnant ??= $creerLAutre()->id;
        });

        $this->retourAvecProfil($fournisseur, ['sub' => 'meme', 'id' => 'meme', 'name' => 'Awa Ndiaye', 'email' => $email, 'email_verified' => true])
            ->assertOk()
            ->assertJsonPath('data.user.id', $gagnant);

        $this->assertNotNull($gagnant);
        $this->assertSame(1, User::query()->where($fournisseur.'_id', 'meme')->count());
    }

    public function test_un_compte_cree_avant_le_controle_de_l_adresse_est_le_sien(): void
    {
        // L'adresse se lit après la recherche par identifiant : l'autre retour est passé entre les deux.
        $profil = Mockery::mock(SocialiteUser::class);
        $profil->shouldReceive('getId')->andReturn('meme');
        $profil->shouldReceive('getName')->andReturn('Awa Ndiaye');
        $autre = null;
        $profil->shouldReceive('getEmail')->andReturnUsing(function () use (&$autre): string {
            $autre ??= User::factory()->create(['google_id' => 'meme', 'email' => 'croise@example.com']);

            return 'croise@example.com';
        });

        $compte = app(OAuthProvisioningService::class)->provision('google', $profil);

        $this->assertTrue($autre->is($compte));
        $this->assertSame(1, User::query()->count());
    }

    public function test_la_migration_s_arrete_sur_un_doublon_sans_rien_effacer(): void
    {
        $migration = $this->migration();
        $migration->down();
        User::factory()->count(2)->create(['google_id' => 'double']);

        try {
            $migration->up();
            $this->fail('La migration devait s\'arrêter.');
        } catch (RuntimeException $e) {
            $this->assertStringContainsString('google_id : 1', $e->getMessage());
            $this->assertStringNotContainsString('double', $e->getMessage());
        }

        $this->assertSame(2, User::query()->where('google_id', 'double')->count());
        $this->assertSame(0, $this->index());
    }

    public function test_la_migration_va_et_revient(): void
    {
        $this->assertSame(2, $this->index());
        $this->migration()->down();
        $this->assertSame(0, $this->index());
        $this->migration()->up();
        $this->assertSame(2, $this->index());
    }

    private function index(): int
    {
        return DB::table('pg_indexes')->where('tablename', 'users')
            ->whereIn('indexname', ['users_google_id_unique', 'users_facebook_id_unique'])->count();
    }

    private function migration(): Migration
    {
        return require database_path('migrations/2026_12_25_359200_add_unique_indexes_on_social_ids_to_users_table.php');
    }
}
