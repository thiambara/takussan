<?php

namespace Tests\Feature\Seo;

use App\Models\Address;
use App\Models\Agency;
use App\Models\Enums\AgencyStatus;
use App\Models\Enums\UserStatus;
use App\Models\Property;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\ApiTestCase;

/**
 * TCK-3021 — le `updated_at` des deux index publics de profils, qui fait le `<lastmod>` du sitemap.
 * Cf. `App\Services\Seo\DatesDeProfil` : le portefeuille public, jamais `users.updated_at`.
 */
class DatesDeProfilTest extends ApiTestCase
{
    use RefreshDatabase;

    private function bienPublic(array $attributs, string $quand): Property
    {
        $bien = Property::factory()->published()->create($attributs);
        Address::factory()->create(['addressable_type' => Property::class, 'addressable_id' => $bien->id, 'city' => 'Dakar']);
        DB::table('properties')->where('id', $bien->id)->update(['updated_at' => $quand]);

        return $bien;
    }

    public function test_un_agent_date_de_son_dernier_bien_public_pas_de_sa_derniere_connexion(): void
    {
        $agent = User::factory()->create(['status' => UserStatus::Active, 'listed_in_public_directory' => true]);
        $this->bienPublic(['user_id' => $agent->id], '2026-03-01 10:00:00');
        $this->bienPublic(['user_id' => $agent->id], '2026-05-01 10:00:00');
        // Une connexion récente avance `users.updated_at` : la fiche n'a pas changé pour autant.
        DB::table('users')->where('id', $agent->id)->update(['updated_at' => '2026-11-27 08:00:00']);

        $ligne = collect($this->getJson('/api/public/agents?per_page=48')->assertOk()->json('data'))
            ->firstWhere('id', $agent->id);

        $this->assertSame('2026-05-01T10:00:00+00:00', $ligne['updated_at']);
    }

    public function test_une_agence_date_de_la_plus_tardive_de_sa_fiche_et_de_son_portefeuille(): void
    {
        $agence = Agency::factory()->create(['status' => AgencyStatus::Active]);
        $this->bienPublic(['agency_id' => $agence->id], '2026-04-01 10:00:00');
        DB::table('agencies')->where('id', $agence->id)->update(['updated_at' => '2026-02-01 10:00:00']);

        $lire = fn () => collect($this->getJson('/api/public/agencies?per_page=48')->assertOk()->json('data'))
            ->firstWhere('id', $agence->id)['updated_at'];

        $this->assertSame('2026-04-01T10:00:00+00:00', $lire());

        DB::table('agencies')->where('id', $agence->id)->update(['updated_at' => '2026-06-01 10:00:00']);
        $this->assertSame('2026-06-01T10:00:00+00:00', $lire());
    }
}
