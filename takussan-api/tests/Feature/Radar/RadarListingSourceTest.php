<?php

namespace Tests\Feature\Radar;

use App\Ai\Agents\RadarExtraction;
use App\Jobs\Radar\ExtractRadarListing;
use App\Jobs\Radar\PurgeRadarAdvertiser;
use App\Models\Activity;
use App\Models\Enums\PlatformProfileLevel;
use App\Models\Enums\RadarListingStage;
use App\Models\Enums\RadarSourceKind;
use App\Models\Enums\RadarSourceSite;
use App\Models\RadarAdvertiser;
use App\Models\RadarListing;
use App\Services\Ai\AiUsageRegistry;
use App\Services\Ai\PromptRepository;
use App\Services\Radar\RadarListingIntake;
use App\Support\RadarPhone;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;
use Tests\Support\Ai\SocleIaDEssai;
use Tests\Support\OperateursPlateforme;
use Tests\TestCase;

/**
 * TCK-3066 (audit 12, chantier D) — `POST /api/admin/radar/listings/{listing}/source` : une extraction échouée se
 * répare SUR la fiche. Un texte ou des captures s'ajoutent à la même annonce (son numéro, son empreinte), qui repart en
 * extraction — et le job lit bien la source neuve, pas la page refusée. 409 `radar.listing.not_failed` hors de
 * `extraction_failed` ; STOP comme à la saisie ; `viewer` 403.
 */
class RadarListingSourceTest extends TestCase
{
    use OperateursPlateforme;
    use RefreshDatabase;
    use SocleIaDEssai;

    private const TEXTE = 'Appartement F4 à louer aux Almadies, 3 chambres, 450.000f/mois. Contact Moussa 77 123 45 67';

    private const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

    protected function setUp(): void
    {
        parent::setUp();
        Queue::fake();
        $this->installerSocleDEssai();
        config([
            'ai.roles.vision' => [['provider' => 'anthropic', 'model' => 'modele-v', 'max_tokens' => 2000]],
            'ai.pricing.anthropic.modele-v' => ['input' => '3.0', 'output' => '15.0', 'cache_read' => '0.3', 'cache_write' => '3.75'],
        ]);
        $this->app->instance(AiUsageRegistry::class, new AiUsageRegistry);
        $this->app->instance(PromptRepository::class, new PromptRepository);
        Http::preventStrayRequests();
        Cache::flush();
    }

    /** Une annonce saisie par URL dont la lecture de la page a échoué (`robots.txt`). */
    private function echouee(array $attributs = []): RadarListing
    {
        $url = 'https://sn.coinafrique.com/annonce/42';

        return RadarListing::factory()->create($attributs + [
            'source_kind' => RadarSourceKind::Url,
            'source_site' => RadarSourceSite::Coinafrique,
            'source_url' => $url,
            'raw_text' => null,
            'content_fingerprint' => RadarListingIntake::urlFingerprint($url),
            'stage' => RadarListingStage::ExtractionFailed,
            'stage_reason' => 'radar.fetch.robots',
        ]);
    }

    /** @return array<string, mixed> */
    private function reponseComplete(): array
    {
        $vide = ['value' => null, 'confidence' => 'low', 'evidence' => null];
        $base = array_fill_keys([...RadarExtraction::PROPERTY_FIELDS, 'advertiser_name'], $vide);
        $base['advertiser_nature'] = ['value' => 'unknown', 'confidence' => 'low', 'evidence' => null];
        $base['nature_signals'] = [];

        return array_replace($base, [
            'property_type' => ['value' => 'apartment', 'confidence' => 'high', 'evidence' => 'Appartement F4'],
            'bedrooms' => ['value' => 3, 'confidence' => 'high', 'evidence' => '3 chambres'],
            'phones' => ['77 123 45 67'],
        ]);
    }

    private function lancerLeJob(RadarListing $listing): void
    {
        $this->app->call([(new ExtractRadarListing($listing->id))->withFakeQueueInteractions(), 'handle']);
    }

    public function test_a_pasted_text_is_added_to_the_same_listing_and_the_job_reads_it_not_the_refused_page(): void
    {
        $support = $this->agirEnOperateur(PlatformProfileLevel::Support);
        $listing = $this->echouee();
        $empreinte = $listing->content_fingerprint;

        $this->postJson("/api/admin/radar/listings/{$listing->id}/source", ['text' => self::TEXTE])
            ->assertOk()
            ->assertJsonPath('data.id', $listing->id)
            ->assertJsonPath('data.stage', 'captured')
            ->assertJsonPath('data.source_kind', 'text')
            ->assertJsonPath('data.stage_reason', null);

        $listing->refresh();
        $this->assertSame(1, RadarListing::query()->count(), 'la même fiche, pas une annonce neuve');
        $this->assertSame($empreinte, $listing->content_fingerprint, 'recoller l\'URL retrouve encore cette fiche');
        $this->assertSame(self::TEXTE, $listing->raw_text);
        $this->assertSame($support->id, $listing->captured_by);
        Queue::assertPushed(ExtractRadarListing::class, fn (ExtractRadarListing $job) => $job->listingId === $listing->id);
        $this->assertTrue(Activity::query()->where('subject_id', $listing->id)->where('event', 'radar_listing_source_added')->exists());

        // Le job lit le texte collé : aucune requête vers la page (`preventStrayRequests` lèverait), le modèle le reçoit.
        $recu = null;
        RadarExtraction::fake(function (string $prompt) use (&$recu) {
            $recu = $prompt;

            return $this->reponseComplete();
        });
        $this->lancerLeJob($listing);
        $this->assertStringContainsString('450.000f/mois', (string) $recu);
        $this->assertSame(RadarListingStage::Extracted, $listing->refresh()->stage);
    }

    public function test_captures_replace_the_source_and_reach_the_model_as_attachments(): void
    {
        $this->agirEnOperateur(PlatformProfileLevel::Support);
        $listing = $this->echouee();

        $this->post("/api/admin/radar/listings/{$listing->id}/source", [
            'captures' => [UploadedFile::fake()->createWithContent('page.png', base64_decode(self::PNG))],
        ], ['Accept' => 'application/json'])->assertOk()->assertJsonPath('data.source_kind', 'captures')->assertJsonCount(1, 'data.captures');

        $listing->refresh();
        $this->assertSame(RadarListingStage::Captured, $listing->stage);
        $this->assertCount(1, $listing->getMedia('radar_captures'));

        $pieces = null;
        RadarExtraction::fake(function (string $prompt, Collection $attachments) use (&$pieces) {
            $pieces = $attachments->count();

            return $this->reponseComplete();
        });
        $this->lancerLeJob($listing);
        $this->assertSame(1, $pieces);
        $this->assertSame(RadarListingStage::Extracted, $listing->refresh()->stage);
    }

    public function test_ac4_only_a_failed_extraction_takes_a_source(): void
    {
        $this->agirEnOperateur(PlatformProfileLevel::Support);
        foreach ([RadarListingStage::Extracted, RadarListingStage::Captured, RadarListingStage::Duplicate] as $stage) {
            $listing = $this->echouee(['stage' => $stage, 'stage_reason' => null, 'content_fingerprint' => hash('sha256', $stage->value)]);

            $this->postJson("/api/admin/radar/listings/{$listing->id}/source", ['text' => self::TEXTE])
                ->assertStatus(409)
                ->assertJsonPath('code', 'radar.listing.not_failed');

            $listing->refresh();
            $this->assertSame($stage, $listing->stage);
            $this->assertNull($listing->raw_text);
        }
        Queue::assertNotPushed(ExtractRadarListing::class);
    }

    public function test_a_stop_in_the_pasted_text_closes_the_listing_do_not_contact_without_extraction(): void
    {
        $this->agirEnOperateur(PlatformProfileLevel::Support);
        $stop = RadarAdvertiser::factory()->doNotContact()->create(['phone_hmac' => RadarPhone::hmac('+221771234567')]);
        $listing = $this->echouee();

        $this->postJson("/api/admin/radar/listings/{$listing->id}/source", ['text' => self::TEXTE])
            ->assertOk()
            ->assertJsonPath('data.stage', 'do_not_contact');

        $this->assertSame($stop->id, $listing->refresh()->radar_advertiser_id);
        Queue::assertNotPushed(ExtractRadarListing::class);
        Queue::assertPushed(PurgeRadarAdvertiser::class, fn (PurgeRadarAdvertiser $job) => $job->advertiserId === $stop->id);
    }

    public function test_exactly_one_source_within_the_intake_bounds(): void
    {
        $this->agirEnOperateur(PlatformProfileLevel::Support);
        $listing = $this->echouee();

        $this->postJson("/api/admin/radar/listings/{$listing->id}/source", [])->assertUnprocessable();
        $this->postJson("/api/admin/radar/listings/{$listing->id}/source", ['text' => 'trop court'])->assertUnprocessable();
        $this->post("/api/admin/radar/listings/{$listing->id}/source", [
            'text' => self::TEXTE,
            'captures' => [UploadedFile::fake()->image('a.png', 10, 10)],
        ], ['Accept' => 'application/json'])->assertUnprocessable();
        $this->post("/api/admin/radar/listings/{$listing->id}/source", [
            'captures' => array_map(fn (int $i) => UploadedFile::fake()->image("c{$i}.png", 10, 10), range(1, 11)),
        ], ['Accept' => 'application/json'])->assertUnprocessable();

        $this->assertSame(RadarListingStage::ExtractionFailed, $listing->refresh()->stage);
        Queue::assertNothingPushed();
    }

    public function test_ac6_a_viewer_is_refused(): void
    {
        $this->agirEnOperateur(PlatformProfileLevel::Viewer);
        $listing = $this->echouee();

        $this->postJson("/api/admin/radar/listings/{$listing->id}/source", ['text' => self::TEXTE])->assertForbidden();
        $this->postJson("/api/admin/radar/listings/{$listing->id}/source", [])->assertForbidden();

        $this->assertSame(RadarListingStage::ExtractionFailed, $listing->refresh()->stage);
        Queue::assertNothingPushed();
    }
}
