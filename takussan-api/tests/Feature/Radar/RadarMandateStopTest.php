<?php

namespace Tests\Feature\Radar;

use App\Exceptions\ApiError;
use App\Models\Agency;
use App\Models\Enums\PropertyStatus;
use App\Models\Enums\PropertyVisibility;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Property;
use App\Models\RadarAdvertiser;
use App\Models\User;
use App\Services\Radar\RadarMandateTakeBack;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Queue;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Support\FixturesDuMandatRadar;
use Tests\Support\OperateursPlateforme;
use Tests\TestCase;

/**
 * TCK-3233 (P265.02 ; ADR-0079, amendement du 2026-12-23, § 1) — un STOP est définitif pour le bien sous mandat : aucune voie
 * ne le remet en ligne. Le bien que l'annonceur tient dans son propre compte n'est pas touché.
 */
class RadarMandateStopTest extends TestCase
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

    private function enTantQue(User $compte): void
    {
        $this->app['auth']->forgetGuards();
        Sanctum::actingAs($compte);
    }

    /** @return array<string, array{string, string, array<string, mixed>}> chaque voie qui remettait le bien en ligne */
    public static function voies(): array
    {
        return [
            'publish' => ['POST', '/publish', []],
            'status' => ['PUT', '/status', ['status' => 'available']],
            'visibility' => ['PUT', '/visibility', ['visibility' => 'public']],
            'patch public' => ['PATCH', '', ['visibility' => 'public']],
            'patch disponible et public' => ['PATCH', '', ['status' => 'available', 'visibility' => 'public']],
        ];
    }

    /** @param  array<string, mixed>  $corps */
    #[DataProvider('voies')]
    public function test_ac1_apres_le_stop_aucune_voie_ne_remet_le_bien_en_ligne(string $verbe, string $suite, array $corps): void
    {
        $bien = $this->bien();
        $this->revoquerLAnnonceur();
        $this->enTantQue($this->gerant);

        $this->json($verbe, "/api/properties/{$bien->id}{$suite}", $corps)
            ->assertStatus(422)->assertJsonPath('code', 'property.advertiser_opted_out');

        $this->assertSame([PropertyStatus::Archived, PropertyVisibility::Private, null], [$bien->refresh()->status, $bien->visibility, $bien->published_at]);
        $this->getJson("/api/public/properties/{$bien->slug}")->assertNotFound();
        $this->getJson("/api/public/properties/{$bien->slug}/contact")->assertNotFound();
    }

    /** L'approbation d'un bien par la modération lève la garde de modération, jamais celle du STOP. */
    public function test_ac1_l_exemption_de_moderation_ne_leve_pas_le_stop(): void
    {
        $bien = $this->bien();
        $this->revoquerLAnnonceur();

        $this->assertThrows(
            fn () => Property::withoutModerationGate(fn () => $bien->fresh()->update(['status' => PropertyStatus::Available])),
            fn (ApiError $e): bool => $e->errorCode === 'property.advertiser_opted_out',
        );
        $this->assertSame(PropertyStatus::Archived, $bien->fresh()->status);
    }

    public function test_ac2_les_aptitudes_le_disent_sur_la_fiche_et_dans_la_liste(): void
    {
        $lire = function (string $statut): array {
            $this->enTantQue($this->gerant);
            $fiche = $this->getJson("/api/properties/{$this->biens[0]}")->assertOk()->json('data.abilities');
            $ligne = collect($this->getJson('/api/properties?include=abilities&fields[properties]=id,title&filter[status]='.$statut)->assertOk()->json('data'))->keyBy('id')[$this->biens[0]]['abilities'];

            return [[$fiche['publish'], $fiche['make_available'], $fiche['change_status']], [$ligne['publish'], $ligne['make_available'], $ligne['change_status']]];
        };
        $this->assertSame([[true, true, true], [true, true, true]], $lire('available'));

        $this->revoquerLAnnonceur();

        $this->assertSame([[false, false, true], [false, false, true]], $lire('archived'));
    }

    public function test_ac3_un_bien_repris_par_l_annonceur_se_republie_apres_le_stop(): void
    {
        $titulaire = User::factory()->create(['first_name' => 'Awa', 'phone' => self::NUMERO_ANNONCEUR, 'phone_verified_at' => now(), 'terms_accepted_at' => now()]);
        $sien = Agency::factory()->create(['primary_admin_id' => $titulaire->id, 'kind' => 'individual']);
        AgencyAdminProfile::factory()->create(['user_id' => $titulaire->id, 'agency_id' => $sien->id]);
        app(RadarMandateTakeBack::class)->takeBack(RadarAdvertiser::query()->findOrFail($this->annonceur->id), $titulaire, $sien);
        $this->revoquerLAnnonceur();
        $this->assertFalse($this->bien()->isOnline());

        $this->enTantQue($titulaire);
        $this->postJson("/api/properties/{$this->biens[0]}/publish")->assertOk();

        $this->assertTrue($this->bien()->isOnline());
    }

    public function test_ac4_sans_stop_un_bien_sous_mandat_se_depublie_et_se_republie(): void
    {
        $this->enTantQue($this->gerant);

        $this->postJson("/api/properties/{$this->biens[0]}/unpublish")->assertOk();
        $this->postJson("/api/properties/{$this->biens[0]}/publish")->assertOk();

        $this->assertTrue($this->bien()->isOnline());
    }
}
