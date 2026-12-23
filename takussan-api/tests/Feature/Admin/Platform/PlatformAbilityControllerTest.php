<?php

namespace Tests\Feature\Admin\Platform;

use App\Models\Enums\PlatformAbility;
use App\Models\Enums\PlatformProfileLevel;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Support\OperateursPlateforme;
use Tests\TestCase;

/**
 * TCK-3037 (ADR-0142 § 2) — `GET /api/admin/me/abilities` rend, en plus des gestes de l'opérateur, le niveau le plus
 * bas qui porte chaque geste (`minimum_levels`) : l'état « Réservé » de la console nomme le niveau requis sans que le
 * front recopie la matrice (ADR-0047 § 2).
 */
class PlatformAbilityControllerTest extends TestCase
{
    use OperateursPlateforme;
    use RefreshDatabase;

    public function test_chaque_niveau_lit_le_meme_niveau_minimal_pour_chaque_geste(): void
    {
        foreach (PlatformProfileLevel::cases() as $level) {
            $this->agirEnOperateur($level);

            $reponse = $this->getJson('/api/admin/me/abilities')->assertOk();

            $minimaux = $reponse->json('data.minimum_levels');
            $this->assertSame('viewer', $minimaux['platform.console.access']);
            $this->assertSame('viewer', $minimaux['platform.agencies.view']);
            $this->assertSame('support', $minimaux['platform.users.view']);
            $this->assertSame('support', $minimaux['platform.radar.operate']);
            $this->assertSame('super_admin', $minimaux['platform.radar.publish']);
            $this->assertSame('super_admin', $minimaux['platform.users.erase']);
        }
    }

    public function test_tout_geste_de_l_enum_a_son_niveau_minimal_derive_de_la_matrice(): void
    {
        $this->agirEnOperateur(PlatformProfileLevel::Viewer);

        $minimaux = $this->getJson('/api/admin/me/abilities')->assertOk()->json('data.minimum_levels');

        // Un geste ajouté à l'énum apparaît ici sans autre changement : la clé se lit sur `cases()`, la valeur sur
        // `forLevel()`, du plus bas au plus haut.
        $this->assertSame(
            array_map(fn (PlatformAbility $a) => $a->value, PlatformAbility::cases()),
            array_keys($minimaux),
        );
        foreach (PlatformAbility::cases() as $geste) {
            $attendu = $geste->grantedTo(PlatformProfileLevel::Viewer) ? 'viewer'
                : ($geste->grantedTo(PlatformProfileLevel::Support) ? 'support' : 'super_admin');
            $this->assertSame($attendu, $minimaux[$geste->value], $geste->value);
        }
    }
}
