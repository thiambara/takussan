<?php

namespace Tests\Feature\Api\Admin;

use App\Models\Agency;
use App\Models\Enums\ReviewStatus;
use App\Models\Property;
use App\Models\Review;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\ApiTestCase;

/**
 * TCK-3050 (AC4) — le dossier d'un avis montre ce qu'on juge (note, titre, texte, cible) et ne
 * rend aucune coordonnée : l'auteur et les signalants par leur nom seul. Le `support` lit cette
 * réponse.
 */
class ModerationDossierNoLeakTest extends ApiTestCase
{
    use RefreshDatabase;

    public function test_the_review_dossier_shows_the_review_and_no_contact(): void
    {
        $agency = Agency::factory()->create();
        $property = Property::factory()->published()->create(['agency_id' => $agency->id, 'title' => 'Villa des Almadies']);
        // Un auteur sans nom : le repli ne doit pas tomber sur l'e-mail ni le téléphone.
        $author = User::factory()->create(['first_name' => '', 'last_name' => '', 'email' => 'auteur@exemple.sn', 'phone' => '+221770000001']);
        $staff = User::factory()->create(['email' => 'agence@exemple.sn']);
        $this->materializeRoleProfile($staff, 'agency_admin', $agency);
        $visitor = User::factory()->create(['email' => 'visiteur@exemple.sn']);

        $review = Review::factory()->create([
            'reviewable_type' => Property::class,
            'reviewable_id' => $property->id,
            'author_id' => $author->id,
            'rating' => 3,
            'title' => 'Moyen',
            'content' => 'Le bien correspond aux photos, mais le quartier est bruyant le soir.',
            'status' => ReviewStatus::Reported,
            'reported_count' => 3,
            'metadata' => ['reports' => [
                ['user_id' => $staff->id, 'fingerprint' => 'empreinte-1', 'reason' => 'conflict_of_interest', 'reported_at' => now()->subHour()->toISOString()],
                ['user_id' => $visitor->id, 'fingerprint' => 'empreinte-2', 'reason' => 'Texte libre du visiteur', 'reported_at' => now()->toISOString()],
                ['user_id' => null, 'fingerprint' => 'empreinte-3', 'reason' => 'spam', 'reported_at' => now()->toISOString()],
            ]],
        ]);

        $moderator = User::factory()->withTwoFactor()->create(['email' => 'moderateur@exemple.sn']);
        $this->materializeRoleProfile($moderator, 'super_admin');
        $this->actingAsApi($moderator);

        $response = $this->getJson('/api/admin/moderation/dossiers?filter[type]=review')->assertOk();
        $dossier = $response->json('data.0');

        $this->assertSame("subject:review:{$review->id}", $dossier['key']);
        $this->assertSame(3, $dossier['review']['rating']);
        $this->assertSame('Moyen', $dossier['review']['title']);
        $this->assertSame('Le bien correspond aux photos, mais le quartier est bruyant le soir.', $dossier['review']['content']);
        $this->assertSame(['type' => 'property', 'id' => $property->id, 'label' => 'Villa des Almadies'], $dossier['review']['target']);
        $this->assertSame(['id', 'name'], array_keys($dossier['review']['author']));
        $this->assertSame('reported', $dossier['sources'][0]['reason_code']);
        $this->assertNull($dossier['sources'][0]['reporter'], 'l\'auteur n\'est jamais le rapporteur');

        $reports = $dossier['review']['reports'];
        $this->assertCount(3, $reports);
        $this->assertSame(['id' => $staff->id, 'name' => $staff->nameWithoutContact()], $reports[0]['by']);
        $this->assertSame('agency', $reports[0]['by_kind']);
        $this->assertSame('conflict_of_interest', $reports[0]['reason_code']);
        $this->assertSame('user', $reports[1]['by_kind']);
        $this->assertSame('other', $reports[1]['reason_code']);
        $this->assertSame('Texte libre du visiteur', $reports[1]['details']);
        $this->assertNull($reports[2]['by']);

        $raw = $response->getContent();
        foreach (User::query()->pluck('email')->filter() as $email) {
            $this->assertStringNotContainsString($email, $raw);
        }
        $this->assertStringNotContainsString('@', $raw);
        $this->assertStringNotContainsString('+221770000001', $raw);
        $this->assertStringNotContainsString('empreinte', $raw);
    }
}
