<?php

namespace Tests\Feature\Api;

use App\Models\Agency;
use App\Models\Booking;
use App\Models\Enums\PropertyStatus;
use App\Models\Enums\PropertyVisibility;
use App\Models\Property;
use App\Models\PropertyCollaborator;
use App\Models\PropertyPriceHistory;
use App\Models\User;
use App\Services\Property\PropertyDuplicationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Exceptions;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Spatie\Activitylog\Models\Activity;
use Tests\Support\RemoteDiskFake;
use Tests\TestCase;

/**
 * TCK-074 — `POST /api/properties/{property}/duplicate`.
 */
class PropertyDuplicationTest extends TestCase
{
    use RefreshDatabase;

    public function test_duplicate_creates_draft_with_new_reference(): void
    {
        $owner = User::factory()->create();
        $source = Property::factory()->create([
            'user_id' => $owner->id,
            'title' => 'Villa Almadies',
            'status' => PropertyStatus::Available,
            'visibility' => PropertyVisibility::Public,
            'published_at' => now(),
            'views_count' => 42,
        ]);

        Sanctum::actingAs($owner);

        $response = $this->postJson("/api/properties/{$source->id}/duplicate", []);
        $response->assertCreated()
            ->assertJsonPath('data.status', 'draft')
            ->assertJsonPath('data.visibility', 'private');

        $newId = $response->json('data.id');
        $this->assertNotSame($source->id, $newId);

        $clone = Property::findOrFail($newId);
        $this->assertSame(PropertyStatus::Draft, $clone->status);
        $this->assertSame(PropertyVisibility::Private, $clone->visibility);
        $this->assertNull($clone->published_at);
        $this->assertSame(0, (int) $clone->views_count);
        $this->assertNotSame($source->reference_number, $clone->reference_number);
        $this->assertNotSame($source->slug, $clone->slug);
        $this->assertSame('Villa Almadies (copie)', $clone->title);
    }

    /**
     * P343.07 (TCK-3973) — la copie raccourcit le titre d'origine, jamais le suffixe : à 250 caractères, elle
     * dépassait la colonne et rendait 500.
     */
    public function test_duplicate_shortens_a_long_title_and_keeps_the_suffix(): void
    {
        $owner = User::factory()->create();
        Sanctum::actingAs($owner);
        $copier = function (string $titre, array $corps = []) use ($owner): string {
            $source = Property::factory()->create(['user_id' => $owner->id, 'title' => $titre]);
            $id = $this->postJson("/api/properties/{$source->id}/duplicate", $corps)->assertCreated()->json('data.id');

            return Property::query()->findOrFail($id)->title;
        };

        $this->assertSame(str_repeat('é', 247).' (copie)', $copier(str_repeat('é', 250)));
        $this->assertSame(str_repeat('a', 247).' (copie)', $copier(str_repeat('a', 247)), 'à la borne, rien n\'est coupé');
        $this->assertSame(str_repeat('a', 246).' (copie)', $copier(str_repeat('a', 246).' '.str_repeat('b', 8)), 'pas deux espaces');
        $this->assertSame(str_repeat('a', 205).str_repeat('-', 50), $copier(str_repeat('a', 255), ['title_suffix' => str_repeat('-', 50)]));
    }

    public function test_duplicate_copies_media_when_requested(): void
    {
        Storage::fake('public');

        $owner = User::factory()->create();
        $source = Property::factory()->create(['user_id' => $owner->id]);
        $source->addMedia(UploadedFile::fake()->image('front.jpg'))
            ->toMediaCollection('photos');

        Sanctum::actingAs($owner);

        $response = $this->postJson("/api/properties/{$source->id}/duplicate", [
            'copy_media' => true,
        ])->assertCreated();

        $clone = Property::findOrFail($response->json('data.id'));
        $this->assertCount(1, $clone->getMedia('photos'));

        $sourceMedia = $source->getMedia('photos')->first();
        $cloneMedia = $clone->getMedia('photos')->first();
        $this->assertNotSame($sourceMedia->id, $cloneMedia->id);
    }

    /**
     * TCK-3435 (P289.08) — les photos se copient hors transaction : une photo absente rendait 500 alors que la copie
     * existait, et un second essai en créait une autre. La photo absente est sautée et rapportée.
     */
    public function test_a_lost_photo_is_skipped_and_the_others_are_copied(): void
    {
        Exceptions::fake();
        RemoteDiskFake::install('r2-media');
        RemoteDiskFake::install('r2-private');
        $owner = User::factory()->create();
        $source = Property::factory()->create(['user_id' => $owner->id]);
        foreach (['facade', 'salon', 'cuisine'] as $name) {
            $source->addMedia(UploadedFile::fake()->image("{$name}.jpg"))->toMediaCollection('photos');
        }
        $lost = $source->getMedia('photos')->firstWhere('name', 'salon');
        $this->assertTrue(Storage::disk($lost->disk)->exists($lost->getPathRelativeToRoot()));
        Storage::disk($lost->disk)->delete($lost->getPathRelativeToRoot());
        Sanctum::actingAs($owner);

        $response = $this->postJson("/api/properties/{$source->id}/duplicate", ['copy_media' => true])->assertCreated();

        $this->assertSame(2, Property::query()->where('user_id', $owner->id)->count(), 'la source et une seule copie');
        $clone = Property::findOrFail($response->json('data.id'));
        $this->assertSame(['facade', 'cuisine'], $clone->getMedia('photos')->pluck('name')->all());
        Exceptions::assertReportedCount(1);
        $this->assertCount(3, $source->fresh()->getMedia('photos'));
    }

    /** TCK-3435 — une panne du disque n'est pas une perte : sautée, elle rendrait une copie sans photos à qui les demande. */
    public function test_a_disk_outage_does_not_pass_for_lost_photos(): void
    {
        RemoteDiskFake::install('r2-media');
        RemoteDiskFake::install('r2-private');
        $owner = User::factory()->create();
        $source = Property::factory()->create(['user_id' => $owner->id]);
        $source->addMedia(UploadedFile::fake()->image('facade.jpg'))->toMediaCollection('photos');
        Sanctum::actingAs($owner);

        RemoteDiskFake::pendantUnePanne(
            fn () => $this->postJson("/api/properties/{$source->id}/duplicate", ['copy_media' => true])->assertStatus(500),
        );
    }

    public function test_duplicate_without_copy_media_has_no_photos(): void
    {
        Storage::fake('public');

        $owner = User::factory()->create();
        $source = Property::factory()->create(['user_id' => $owner->id]);
        $source->addMedia(UploadedFile::fake()->image('front.jpg'))
            ->toMediaCollection('photos');

        Sanctum::actingAs($owner);

        $response = $this->postJson("/api/properties/{$source->id}/duplicate", [])
            ->assertCreated();

        $clone = Property::findOrFail($response->json('data.id'));
        $this->assertCount(0, $clone->getMedia('photos'));
    }

    public function test_duplicate_does_not_copy_bookings_or_price_history(): void
    {
        $owner = User::factory()->create();
        $source = Property::factory()->create(['user_id' => $owner->id, 'price' => 100000]);
        Booking::factory()->create(['property_id' => $source->id]);
        PropertyPriceHistory::create([
            'property_id' => $source->id,
            'old_price' => 90000,
            'new_price' => 100000,
            'currency' => 'XOF',
            'changed_at' => now(),
            'changed_by_id' => $owner->id,
        ]);

        Sanctum::actingAs($owner);

        $response = $this->postJson("/api/properties/{$source->id}/duplicate", [])
            ->assertCreated();

        $clone = Property::findOrFail($response->json('data.id'));
        $this->assertSame(0, $clone->bookings()->count());
        $this->assertSame(0, $clone->priceHistory()->count());
    }

    public function test_unauthorized_user_gets_403(): void
    {
        $owner = User::factory()->create();
        $stranger = User::factory()->create();
        $source = Property::factory()->create(['user_id' => $owner->id]);

        Sanctum::actingAs($stranger);

        $this->postJson("/api/properties/{$source->id}/duplicate", [])
            ->assertForbidden();
    }

    public function test_duplicate_logs_activity(): void
    {
        $owner = User::factory()->create();
        $source = Property::factory()->create(['user_id' => $owner->id]);

        Sanctum::actingAs($owner);

        $this->postJson("/api/properties/{$source->id}/duplicate", [])
            ->assertCreated();

        $this->assertTrue(
            Activity::query()
                ->where('description', 'property.duplicated')
                ->where('causer_id', $owner->id)
                ->exists()
        );
    }

    /**
     * TCK-1478 (P86.05) — la copie rejuge chaque collaborateur par `CollaboratorEligibleForProperty`,
     * avec celui qui duplique pour auteur, et écarte sans erreur la ligne que la règle refuserait.
     * Avant, un agent sorti de l'agence ou un `co_owner` qui n'y est plus bailleur se recopiait.
     */
    public function test_duplicate_drops_collaborators_no_longer_eligible(): void
    {
        $agency = Agency::factory()->create();
        $admin = User::factory()->create();
        $this->materializeRoleProfile($admin, 'agency_admin', $agency);
        $agent = User::factory()->create();
        $this->materializeRoleProfile($agent, 'agent', $agency);
        $owner = User::factory()->create();
        $this->materializeRoleProfile($owner, 'owner', $agency);
        $formerAgent = User::factory()->create();
        $formerOwner = User::factory()->create();

        $source = Property::factory()->create(['agency_id' => $agency->id, 'user_id' => $admin->id]);
        foreach ([[$agent, 'agent'], [$owner, 'co_owner'], [$formerAgent, 'agent'], [$formerOwner, 'co_owner']] as [$user, $role]) {
            PropertyCollaborator::create(['property_id' => $source->id, 'user_id' => $user->id, 'role' => $role]);
        }

        $clone = app(PropertyDuplicationService::class)->duplicate($source->fresh(), $admin, ['copy_collaborators' => true]);

        $this->assertEqualsCanonicalizing(
            [[$agent->id, 'agent'], [$owner->id, 'co_owner']],
            PropertyCollaborator::query()->where('property_id', $clone->id)->get()
                ->map(fn (PropertyCollaborator $c) => [$c->user_id, $c->role->value])->all(),
        );
        $this->assertSame(4, PropertyCollaborator::query()->where('property_id', $source->id)->count(), 'la source garde ses lignes');
    }
}
