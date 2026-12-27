<?php

namespace Tests\Feature\Radar;

use App\Models\Agency;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Property;
use App\Models\RadarAdvertiser;
use App\Models\User;
use App\Services\Radar\RadarMandateTakeBack;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Queue;
use Laravel\Sanctum\Sanctum;
use Tests\Support\FixturesDuMandatRadar;
use Tests\Support\OperateursPlateforme;
use Tests\TestCase;

/**
 * TCK-3235 (P265.06 ; ADR-0079, amendement du 2026-12-23, § 2) — la copie d'un bien sous mandat échapperait au STOP et à la
 * reprise, qui trouvent les biens par leur annonce : elle est refusée. Repris par son annonceur, le bien se copie.
 */
class RadarMandateDuplicationTest extends TestCase
{
    use FixturesDuMandatRadar;
    use OperateursPlateforme;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->installerLeMandat();
        Queue::fake();
    }

    /** @return array{bool, bool} l'aptitude `duplicate` du premier bien : [fiche, ligne de liste] */
    private function aptitude(User $lecteur): array
    {
        $this->app['auth']->forgetGuards();
        Sanctum::actingAs($lecteur);
        $lignes = collect($this->getJson('/api/properties?include=abilities&fields[properties]=id,title')->assertOk()->json('data'))->keyBy('id');

        return [
            $this->getJson("/api/properties/{$this->biens[0]}")->assertOk()->json('data.abilities.duplicate'),
            $lignes[$this->biens[0]]['abilities']['duplicate'],
        ];
    }

    public function test_ac1_ac2_un_bien_sous_mandat_ne_se_copie_pas(): void
    {
        $this->assertSame([false, false], $this->aptitude($this->gerant));
        $avant = Property::withTrashed()->count();

        $this->postJson("/api/properties/{$this->biens[0]}/duplicate", ['copy_media' => true], ['Accept-Language' => 'fr'])
            ->assertStatus(422)
            ->assertJsonPath('code', 'property.mandate_not_duplicable')
            ->assertJsonPath('message', 'Ce bien est publié sous mandat : il ne peut pas être copié.');

        $this->assertSame($avant, Property::withTrashed()->count());
    }

    public function test_ac3_repris_par_son_annonceur_il_se_copie_dans_son_compte(): void
    {
        $titulaire = User::factory()->create(['phone' => self::NUMERO_ANNONCEUR, 'phone_verified_at' => now()]);
        $sien = Agency::factory()->create(['primary_admin_id' => $titulaire->id, 'kind' => 'individual']);
        AgencyAdminProfile::factory()->create(['user_id' => $titulaire->id, 'agency_id' => $sien->id]);
        app(RadarMandateTakeBack::class)->takeBack(RadarAdvertiser::query()->findOrFail($this->annonceur->id), $titulaire, $sien);

        $this->assertSame([true, true], $this->aptitude($titulaire));
        $copie = $this->postJson("/api/properties/{$this->biens[0]}/duplicate")->assertCreated()->json('data.id');

        $this->assertSame($sien->id, (int) Property::query()->findOrFail($copie)->agency_id);
    }
}
