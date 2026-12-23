<?php

namespace Tests\Feature\Api\Admin;

use App\Models\Agency;
use App\Models\DuplicateSuspicion;
use App\Models\Property;
use App\Models\PropertyReport;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Notification;
use Spatie\Activitylog\Models\Activity;
use Tests\ApiTestCase;

/**
 * TCK-3050 — une décision vaut pour l'OBJET : masquer un bien ferme toutes ses sources ouvertes
 * (soupçons de doublon ET signalements), dans la même transaction ; « pas un doublon » ne ferme
 * que la paire décidée.
 */
class ModerationDecisionClosesSiblingsTest extends ApiTestCase
{
    use RefreshDatabase;

    private User $moderator;

    private Property $copy;

    /** @var Collection<int,DuplicateSuspicion> */
    private Collection $suspicions;

    /** @var Collection<int,PropertyReport> */
    private Collection $reports;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();

        $this->moderator = User::factory()->withTwoFactor()->create();
        $this->materializeRoleProfile($this->moderator, 'super_admin');
        $this->actingAsApi($this->moderator);

        $this->copy = Property::factory()->published()->create(['agency_id' => Agency::factory()->create()->id]);
        $this->suspicions = collect(range(1, 4))->map(fn () => DuplicateSuspicion::create([
            'property_id' => $this->copy->id,
            'matched_property_id' => Property::factory()->published()->create(['agency_id' => Agency::factory()->create()->id])->id,
            'signal' => 'photo',
            'distance' => 1,
        ]));
        $this->reports = collect(range(1, 2))->map(fn () => PropertyReport::create([
            'property_id' => $this->copy->id, 'reason' => 'fraud',
        ]));
    }

    /** AC2 — `hide` sur un soupçon ferme les quatre soupçons et les signalements ; le dossier quitte la file. */
    public function test_hide_on_one_suspicion_closes_every_open_source_of_the_property(): void
    {
        $decided = $this->suspicions->first();

        $response = $this->postJson("/api/admin/moderation/suspected_duplicate:{$decided->id}/decide", [
            'decision' => 'hide', 'reason_code' => 'fraud',
        ])->assertOk();

        foreach ([...$this->suspicions, ...$this->reports] as $source) {
            $source->refresh();
            $this->assertNotNull($source->resolved_at, $source::class.' '.$source->id.' reste ouvert');
            $this->assertSame($this->moderator->id, $source->resolved_by_id);
            $this->assertSame('hide', $source->decision);
        }

        $expected = [
            ...$this->suspicions->map(fn ($s) => "suspected_duplicate:{$s->id}"),
            ...$this->reports->map(fn ($r) => "property_report:{$r->id}"),
        ];
        $closed = $response->json('data.closed');
        sort($expected);
        sort($closed);
        $this->assertSame($expected, $closed);

        $this->assertSame(0, $this->getJson('/api/admin/moderation/dossiers')->assertOk()->json('meta.total'));

        $journal = Activity::query()->where('event', 'property.duplicate_resolved')->sole();
        $this->assertEqualsCanonicalizing($this->suspicions->pluck('id')->all(), $journal->properties['closed_suspicion_ids']);
    }

    /** AC2 — `remove` sur un signalement ferme aussi les soupçons (ils fermaient seuls les signalements). */
    public function test_remove_on_a_report_closes_the_suspicions_too(): void
    {
        $this->postJson("/api/admin/moderation/property_report:{$this->reports->first()->id}/decide", [
            'decision' => 'remove', 'reason_code' => 'fraud',
        ])->assertOk()->assertJsonCount(6, 'data.closed');

        $this->assertSame(0, DuplicateSuspicion::query()->whereNull('resolved_at')->count());
        $this->assertSame(0, PropertyReport::query()->whereNull('resolved_at')->count());
        $journal = Activity::query()->where('event', 'property.report_resolved')->sole();
        $this->assertCount(4, $journal->properties['closed_suspicion_ids']);
    }

    /** AC3 — « pas un doublon » ne ferme que la paire décidée : les trois autres restent ouverts. */
    public function test_reject_on_a_suspicion_closes_only_that_pair(): void
    {
        $decided = $this->suspicions->first();

        $this->postJson("/api/admin/moderation/suspected_duplicate:{$decided->id}/decide", [
            'decision' => 'reject', 'reason_code' => 'off_topic',
        ])->assertOk()->assertJsonPath('data.closed', ["suspected_duplicate:{$decided->id}"]);

        $this->assertNotNull($decided->refresh()->resolved_at);
        $this->assertSame(3, DuplicateSuspicion::query()->whereNull('resolved_at')->count());
        $this->assertSame(2, PropertyReport::query()->whereNull('resolved_at')->count());

        $dossier = $this->getJson('/api/admin/moderation/dossiers')->assertOk()->json('data.0');
        $this->assertSame(['pending_review' => 0, 'reports' => 2, 'duplicates' => 3], $dossier['counts']);
    }

    /** Un lot qui masque les quatre soupçons d'un même bien : un ok qui ferme, trois ok « déjà fermés par ». */
    public function test_a_batch_hiding_sibling_suspicions_reports_each_as_ok(): void
    {
        $ids = $this->suspicions->map(fn ($s) => "suspected_duplicate:{$s->id}")->all();

        $results = $this->postJson('/api/admin/moderation/decide-batch', [
            'ids' => $ids, 'decision' => 'hide', 'reason_code' => 'fraud',
        ])->assertOk()->json('data');

        $this->assertSame([true, true, true, true], array_column($results, 'ok'));
        $this->assertSame([$ids[0], $ids[0], $ids[0]], array_column(array_slice($results, 1), 'closed_by'));
        $this->assertSame(0, DuplicateSuspicion::query()->whereNull('resolved_at')->count());
    }
}
