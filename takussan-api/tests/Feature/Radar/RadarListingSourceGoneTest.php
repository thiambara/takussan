<?php

namespace Tests\Feature\Radar;

use App\Models\Enums\PlatformProfileLevel;
use App\Models\Enums\RadarListingStage;
use App\Models\Property;
use App\Models\RadarListing;
use App\Services\Radar\Observatory\RadarObservatory;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Queue;
use Tests\Feature\Radar\Observatory\ConstruitLeMarche;
use Tests\Support\OperateursPlateforme;
use Tests\TestCase;

/**
 * TCK-3064 (AC2, décision 6a) — la file des sources disparues : `filter[source_gone]=1` rend les annonces dont la source a
 * disparu et qui représentent un bien ENCORE public — publié par le Radar, ou doublon d'une annonce publiée —, de la
 * disparition la plus récente à la plus ancienne, avec le bien. Son total est `source_gone_online` du tableau de bord ; la
 * section `gone_sources` de l'observatoire, qui partage la jointure, garde les biens qui ne sont plus publics.
 */
class RadarListingSourceGoneTest extends TestCase
{
    use ConstruitLeMarche, OperateursPlateforme, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Queue::fake();
        $this->freezeSecond();
    }

    private function publiee(Property $bien, ?string $disparue): RadarListing
    {
        return $this->disparue($this->annonceCollectee(['stage' => RadarListingStage::Published, 'property_id' => $bien->id]), $disparue);
    }

    private function disparue(RadarListing $annonce, ?string $quand): RadarListing
    {
        $annonce->forceFill(['source_gone_at' => $quand])->save();

        return $annonce;
    }

    public function test_la_file_ne_garde_que_les_biens_encore_publics(): void
    {
        $this->agirEnOperateur(PlatformProfileLevel::Support);
        $public = Property::factory()->published()->create();
        $plusPublic = Property::factory()->draft()->create();
        $autrePublic = Property::factory()->published()->create();

        $ancienne = $this->publiee($public, '2026-11-20 08:00:00');
        $this->publiee($plusPublic, '2026-11-30 08:00:00');
        $this->publiee($autrePublic, null);
        // Le doublon d'une annonce publiée représente son bien.
        $racine = $this->publiee($autrePublic, null);
        $doublon = $this->disparue($this->annonceCollectee(['stage' => RadarListingStage::Duplicate, 'duplicate_of_listing_id' => $racine->id]), '2026-11-28 08:00:00');
        // Une annonce disparue qui ne représente aucun bien n'est pas de la file.
        $this->disparue($this->annonceCollectee(), '2026-11-29 08:00:00');

        $reponse = $this->getJson('/api/admin/radar/listings?filter[source_gone]=1&fields[radar_listings]=id,source_site,source_gone_at')
            ->assertOk();

        $this->assertSame([$doublon->id, $ancienne->id], array_column($reponse->json('data'), 'id'), 'Plus récente disparition d\'abord.');
        $this->assertSame('2026-11-28T08:00:00+00:00', $reponse->json('data.0.source_gone_at'));
        $this->assertSame([
            'id' => $autrePublic->id, 'title' => $autrePublic->title, 'reference_number' => $autrePublic->reference_number,
            'slug' => $autrePublic->slug, 'is_public' => true,
        ], $reponse->json('data.0.property'));
        $this->assertSame($public->id, $reponse->json('data.1.property.id'));

        $this->assertSame(2, $reponse->json('meta.total'));
        $this->getJson('/api/admin/radar/dashboard')->assertOk()->assertJsonPath('data.source_gone_online', 2);

        // Hors de la file, rien ne change : ni `property`, ni filtre.
        $this->assertArrayNotHasKey('property', $this->getJson('/api/admin/radar/listings?fields[radar_listings]=id')->json('data.0'));
        $this->assertSame(6, $this->getJson('/api/admin/radar/listings?filter[source_gone]=0')->json('meta.total'));

        // L'observatoire liste toujours le bien qui n'est plus public, drapeau baissé.
        $observees = collect(app(RadarObservatory::class)->compute(['gone_sources'], [])['gone_sources']);
        $this->assertSame([false], $observees->where('property.id', $plusPublic->id)->pluck('property.public')->all());
        $this->assertCount(3, $observees);
    }

    /** Un bien qui quitte le public quitte la file : aucun acquittement à poser. */
    public function test_un_bien_depublie_sort_de_la_file(): void
    {
        $this->agirEnOperateur(PlatformProfileLevel::Support);
        $bien = Property::factory()->published()->create();
        $this->publiee($bien, '2026-11-20 08:00:00');
        $this->getJson('/api/admin/radar/dashboard')->assertJsonPath('data.source_gone_online', 1);

        $bien->forceFill(['visibility' => 'private'])->save();

        $this->getJson('/api/admin/radar/listings?filter[source_gone]=1')->assertOk()->assertJsonPath('meta.total', 0);
        $this->getJson('/api/admin/radar/dashboard')->assertJsonPath('data.source_gone_online', 0);
    }
}
