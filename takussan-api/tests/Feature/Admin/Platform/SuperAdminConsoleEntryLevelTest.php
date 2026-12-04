<?php

namespace Tests\Feature\Admin\Platform;

use App\Models\Enums\PlatformProfileLevel;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Route;
use Tests\Support\OperateursPlateforme;
use Tests\TestCase;

/**
 * TCK-3040 (ADR-0142) — l'entrée de la console refusée faute de second facteur dit À L'APPELANT son
 * propre niveau : l'écran « Confirmez que c'est bien vous » annonce « Vous entrez dans la console en
 * tant que Support ». Le niveau est celui du `PlatformProfile` actif de l'appelant, rien d'autre — ni
 * celui d'un autre opérateur, ni la matrice des gestes.
 *
 * Sur `/api/admin/*`, c'est `RequireTwoFactor` (groupe `api`) qui répond le premier ; `EnsureSuperAdmin`
 * porte le même refus si la route quitte un jour ce préfixe. Les deux sont éprouvés.
 */
class SuperAdminConsoleEntryLevelTest extends TestCase
{
    use OperateursPlateforme;
    use RefreshDatabase;

    /** Un vrai jeton, sans second facteur saisi : la preuve est à redemander. */
    private function sansPreuve(User $user): void
    {
        $this->withToken($user->createToken('sans-preuve')->plainTextToken);
    }

    public function test_un_support_sans_preuve_recoit_le_refus_avec_son_niveau(): void
    {
        $this->sansPreuve($this->operateur(PlatformProfileLevel::Support));

        $this->getJson('/api/admin/me/abilities')
            ->assertForbidden()
            ->assertJsonPath('code', 'two_factor_step_up_required')
            ->assertJsonPath('level', 'support');
    }

    public function test_un_viewer_sans_preuve_recoit_le_refus_avec_son_niveau(): void
    {
        $this->sansPreuve($this->operateur(PlatformProfileLevel::Viewer));

        $this->getJson('/api/admin/me/abilities')
            ->assertForbidden()
            ->assertJsonPath('code', 'two_factor_step_up_required')
            ->assertJsonPath('level', 'viewer');
    }

    public function test_un_operateur_sans_double_facteur_recoit_le_refus_avec_son_niveau(): void
    {
        $this->actingAs($this->operateur(PlatformProfileLevel::Support, ['two_factor_enabled' => false]));

        $this->getJson('/api/admin/me/abilities')
            ->assertForbidden()
            ->assertJsonPath('code', 'two_factor_required')
            ->assertJsonPath('level', 'support');
    }

    public function test_le_refus_ne_porte_que_le_niveau_de_l_appelant(): void
    {
        $this->operateur(PlatformProfileLevel::SuperAdmin);
        $this->sansPreuve($this->operateur(PlatformProfileLevel::Viewer));

        $reponse = $this->getJson('/api/admin/me/abilities')->assertForbidden();

        $this->assertSame('viewer', $reponse->json('level'));
        $this->assertSame(['message', 'code', 'level'], array_keys($reponse->json()));
    }

    public function test_un_profil_revoque_ne_rend_aucun_niveau(): void
    {
        $user = $this->operateur(PlatformProfileLevel::Support);
        $user->platformProfile()->update(['revoked_at' => now()]);
        $this->sansPreuve($user->fresh());

        $reponse = $this->getJson('/api/admin/me/abilities')->assertForbidden();

        $this->assertNull($reponse->json('level'));
    }

    /** `EnsureSuperAdmin` seul, hors du préfixe `/api/admin` que garde `RequireTwoFactor`. */
    private function routeHorsPrefixe(): string
    {
        Route::middleware(['api', 'auth:sanctum', 'super-admin'])
            ->get('/api/tck-3040-hors-prefixe', fn () => response()->json(['ok' => true]));

        return '/api/tck-3040-hors-prefixe';
    }

    public function test_ensure_super_admin_porte_le_niveau_dans_le_refus_de_preuve(): void
    {
        $route = $this->routeHorsPrefixe();
        $this->sansPreuve($this->operateur(PlatformProfileLevel::Support));

        $this->getJson($route)
            ->assertForbidden()
            ->assertJsonPath('code', 'two_factor_step_up_required')
            ->assertJsonPath('level', 'support');
    }

    public function test_ensure_super_admin_porte_le_niveau_dans_le_refus_sans_double_facteur(): void
    {
        $route = $this->routeHorsPrefixe();
        $this->actingAs($this->operateur(PlatformProfileLevel::Viewer, ['two_factor_enabled' => false]));

        $this->getJson($route)
            ->assertForbidden()
            ->assertJsonPath('code', 'two_factor_required')
            ->assertJsonPath('level', 'viewer');
    }
}
