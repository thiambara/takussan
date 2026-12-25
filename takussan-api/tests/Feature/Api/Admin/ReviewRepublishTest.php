<?php

namespace Tests\Feature\Api\Admin;

use App\Models\Agency;
use App\Models\Enums\ReviewStatus;
use App\Models\Property;
use App\Models\Review;
use App\Models\User;
use App\Services\Review\ReviewModerationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;
use Spatie\Activitylog\Models\Activity;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\ApiTestCase;

/**
 * TCK-3674 (P314.05, ADR-0043 amendé le 2026-12-25) — un avis masqué se republie depuis la console, et de là
 * seulement : l'agence est juge et partie sur ses propres biens.
 */
class ReviewRepublishTest extends ApiTestCase
{
    use RefreshDatabase;

    private Agency $agency;

    private User $agencyAdmin;

    private User $superAdmin;

    private Property $property;

    protected function setUp(): void
    {
        parent::setUp();

        $this->agency = Agency::factory()->create();
        $this->agencyAdmin = User::factory()->create();
        $this->materializeRoleProfile($this->agencyAdmin, 'agency_admin', $this->agency);
        $this->superAdmin = User::factory()->withTwoFactor()->create();
        $this->materializeRoleProfile($this->superAdmin, 'super_admin');
        $this->property = Property::factory()->create(['agency_id' => $this->agency->id]);
    }

    private function review(ReviewStatus $status, int $rating = 2): Review
    {
        return Review::factory()->create([
            'reviewable_type' => Property::class,
            'reviewable_id' => $this->property->id,
            'rating' => $rating,
            'status' => $status,
            'is_approved' => $status === ReviewStatus::Approved,
        ]);
    }

    private function republish(Review $review, ?string $reason = 'Avis conforme, masqué à tort.'): TestResponse
    {
        return $this->postJson("/api/admin/moderation/review:{$review->id}/decide", array_filter(['decision' => 'republish', 'reason' => $reason]));
    }

    public function test_a_review_hidden_by_the_agency_is_republished_and_counts_again(): void
    {
        $this->review(ReviewStatus::Approved, 5);
        $hidden = $this->review(ReviewStatus::Pending, 1);

        $this->actingAsApi($this->agencyAdmin);
        $this->patchJson("/api/reviews/{$hidden->id}/moderate", ['decision' => 'hide', 'reason_code' => 'other', 'reason' => 'Injustifié.'])->assertOk();
        $this->assertSame(5.0, (float) $this->property->refresh()->average_rating);

        $log = Activity::query()->where('event', 'review.hidden')->where('subject_id', $hidden->id)->sole();
        $this->assertSame($this->agencyAdmin->id, (int) $log->causer_id);
        $this->assertSame(['other', 'Injustifié.', 'pending', false], [
            $log->properties['reason_code'], $log->properties['reason'], $log->properties['status_before'], $log->properties['by_platform'],
        ]);

        $this->actingAsApi($this->superAdmin);
        $this->republish($hidden)->assertOk()->assertJsonPath('data.closed', ["review:{$hidden->id}"]);

        $hidden->refresh();
        $this->assertSame(ReviewStatus::Approved, $hidden->status);
        $this->assertTrue($hidden->is_approved);
        $this->assertSame($this->superAdmin->id, $hidden->approved_by_id);
        $this->property->refresh();
        $this->assertSame([3.0, 2], [(float) $this->property->average_rating, (int) $this->property->reviews_count]);

        $log = Activity::query()->where('event', 'review.republished')->where('subject_id', $hidden->id)->sole();
        $this->assertSame($this->superAdmin->id, (int) $log->causer_id);
        $this->assertSame(['Avis conforme, masqué à tort.', 'rejected', true], [
            $log->properties['reason'], $log->properties['status_before'], $log->properties['by_platform'],
        ]);

        // Une seconde republication trouve l'avis publié.
        $this->republish($hidden)->assertStatus(409)->assertJsonPath('code', 'moderation.already_decided');
    }

    public function test_the_agency_never_republishes(): void
    {
        $hidden = $this->review(ReviewStatus::Rejected);
        $this->actingAsApi($this->agencyAdmin);

        $this->patchJson("/api/reviews/{$hidden->id}/moderate", ['decision' => 'approve'])->assertForbidden();
        $this->patchJson("/api/reviews/{$hidden->id}/moderate", ['decision' => 'republish', 'reason' => 'Erreur.'])->assertForbidden();
        $this->republish($hidden)->assertForbidden();
        $this->assertSame(ReviewStatus::Rejected, $hidden->refresh()->status);

        // Autorisée sur un avis en attente, une approbation qui arrive après un masquage ne le republie pas.
        try {
            app(ReviewModerationService::class)->moderate($hidden, $this->agencyAdmin, 'approve');
            $this->fail('Approuver ne republie pas un avis masqué.');
        } catch (HttpException $e) {
            $this->assertSame(422, $e->getStatusCode());
        }
        $this->assertSame(ReviewStatus::Rejected, $hidden->refresh()->status);
    }

    public function test_republishing_demands_a_written_reason_and_a_hidden_review(): void
    {
        $hidden = $this->review(ReviewStatus::Rejected);
        $pending = $this->review(ReviewStatus::Pending);
        $deleted = $this->review(ReviewStatus::Rejected);
        $deleted->delete();
        $this->actingAsApi($this->superAdmin);

        $this->republish($hidden, null)->assertUnprocessable()->assertJsonValidationErrors(['reason']);
        $this->republish($pending)->assertStatus(409)->assertJsonPath('code', 'moderation.already_decided');
        $this->republish($deleted)->assertStatus(409);
        $this->postJson("/api/admin/moderation/property:{$this->property->id}/decide", ['decision' => 'republish', 'reason' => 'Erreur.'])
            ->assertUnprocessable()->assertJsonPath('code', 'moderation.decision_invalid_for_type');
        // Les gestes de la file restent fermés sur un avis masqué.
        $this->postJson("/api/admin/moderation/review:{$hidden->id}/decide", ['decision' => 'approve'])->assertStatus(409);

        $this->assertSame(ReviewStatus::Rejected, $hidden->refresh()->status);
    }

    public function test_the_hidden_filter_shows_hidden_reviews_and_the_queue_ignores_them(): void
    {
        $hidden = $this->review(ReviewStatus::Rejected);
        $pending = $this->review(ReviewStatus::Pending);
        DB::table('reviews')->where('id', $hidden->id)->update(['updated_at' => now()->subDays(30)]);
        $this->actingAsApi($this->superAdmin);

        $masques = $this->getJson('/api/admin/moderation/dossiers?filter[type]=review&filter[status]=hidden')->assertOk();
        $this->assertSame([$hidden->id], array_column(array_column($masques->json('data'), 'review'), 'id'));
        $masques->assertJsonPath('data.0.sources.0.reason_code', 'hidden')
            ->assertJsonPath('data.0.sources.0.decisions', ['republish'])
            ->assertJsonPath('meta.counts.review', 1)
            // Un avis masqué n'attend personne.
            ->assertJsonPath('meta.overdue', 0);

        $file = $this->getJson('/api/admin/moderation/dossiers?filter[type]=review')->assertOk();
        $this->assertSame([$pending->id], array_column(array_column($file->json('data'), 'review'), 'id'));
        $file->assertJsonPath('data.0.sources.0.decisions', ['approve', 'hide', 'remove'])->assertJsonPath('meta.counts.review', 1);
    }
}
