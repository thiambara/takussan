<?php

namespace Tests\Feature\Api\Admin;

use App\Domain\Notifications\NotificationCode;
use App\Models\Agency;
use App\Models\AppNotification;
use App\Models\Enums\AgencyKind;
use App\Models\Enums\PropertyStatus;
use App\Models\Enums\PropertyVisibility;
use App\Models\Property;
use App\Models\PropertyReport;
use App\Models\User;
use App\Notifications\CodedNotification;
use App\Services\Notifications\NotificationRenderer;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Illuminate\Testing\TestResponse;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\ApiTestCase;
use Tests\Support\PubliePret;

/**
 * TCK-597 (ADR-0043 §4, AC3, AC4, AC5) — trancher un signalement AGIT sur l'annonce, et le verrou
 * plateforme tient contre tous les chemins de republication.
 *
 * Avant : `resolveReport()` posait `resolved_at` et rien d'autre — « masquer » laissait l'annonce
 * publiée et indexée ; `hide`/`remove` sur un bien en attente tombaient dans `reject`.
 */
class PropertyReportDecisionTest extends ApiTestCase
{
    use PubliePret, RefreshDatabase;

    private Agency $agency;

    private User $owner;

    private User $super;

    private User $adminA;

    private Property $property;

    protected function setUp(): void
    {
        parent::setUp();

        $this->agency = Agency::factory()->create();
        $this->owner = User::factory()->create();
        $this->materializeRoleProfile($this->owner, 'agent', $this->agency);
        $this->adminA = User::factory()->withTwoFactor()->create();
        $this->materializeRoleProfile($this->adminA, 'agency_admin', $this->agency);
        $this->super = User::factory()->withTwoFactor()->create();
        $this->materializeRoleProfile($this->super, 'super_admin');
        $this->rendrePubliable($this->owner, $this->adminA, $this->super);

        $this->property = Property::factory()->published()->create([
            'agency_id' => $this->agency->id,
            'user_id' => $this->owner->id,
            'is_test' => false,
        ]);
    }

    private function report(?User $reporter, ?string $fingerprint = null): PropertyReport
    {
        return PropertyReport::create([
            'property_id' => $this->property->id,
            'reporter_user_id' => $reporter?->id,
            'reporter_fingerprint' => $fingerprint,
            'reason' => 'fraud',
            'details' => 'Annonce douteuse.',
        ]);
    }

    private function decide(PropertyReport $report, string $decision, string $code = 'fraud'): TestResponse
    {
        $this->actingAsApi($this->super);

        return $this->postJson("/api/admin/moderation/property_report:{$report->id}/decide", [
            'decision' => $decision,
            'reason_code' => $code,
        ]);
    }

    private function assertPubliclyVisible(bool $visible): void
    {
        $this->app['auth']->forgetGuards();
        $ids = collect($this->getJson('/api/public/properties?per_page=100')->assertOk()->json('data'))->pluck('id');
        $this->assertSame($visible, $ids->contains($this->property->id), 'liste publique');
        $this->getJson("/api/public/properties/{$this->property->slug}")->assertStatus($visible ? 200 : 404);
    }

    // ─── AC3 : hide ─────────────────────────────────────────────────────────────────────

    public function test_hide_takes_the_listing_offline_closes_every_report_and_notifies(): void
    {
        Notification::fake();
        $this->assertPubliclyVisible(true);

        $reporter = User::factory()->create();
        $first = $this->report($reporter);
        $anonymous = $this->report(null, str_repeat('a', 64));

        $this->decide($first, 'hide')->assertOk();

        $property = $this->property->refresh();
        $this->assertSame(PropertyStatus::Rejected, $property->status);
        $this->assertSame(PropertyVisibility::Private, $property->visibility);
        $this->assertNull($property->published_at);
        $this->assertNotNull($property->platform_hold_at);
        $this->assertSame($this->super->id, $property->platform_hold_by_id);
        $this->assertSame('fraud', $property->platform_hold_reason);
        $this->assertFalse($property->shouldBeSearchable());
        $this->assertPubliclyVisible(false);

        foreach ([$first, $anonymous] as $report) {
            $report->refresh();
            $this->assertNotNull($report->resolved_at);
            $this->assertSame('hide', $report->decision);
            $this->assertSame($this->super->id, $report->resolved_by_id);
            $this->assertSame('fraud', $report->reason_code);
        }

        Notification::assertSentTo($this->owner, CodedNotification::class,
            fn (CodedNotification $n) => $n->code === NotificationCode::ModerationPropertyHidden);
        Notification::assertSentTo($reporter, CodedNotification::class,
            fn (CodedNotification $n) => $n->code === NotificationCode::ModerationReportUpheld);
        // TCK-3531 — l'administrateur de l'agence aussi.
        Notification::assertSentTo($this->adminA, CodedNotification::class,
            fn (CodedNotification $n) => $n->code === NotificationCode::ModerationPropertyHidden);
        Notification::assertCount(3);
    }

    /**
     * verif-597 m5 — le motif part CODÉ et se lit traduit : aucune notification ne porte
     * `personal_data` en clair. Avant, le propriétaire lisait « Motif : personal_data. » dans ses
     * trois langues, par courriel et dans l'application.
     */
    public function test_the_owner_reads_a_translated_reason_never_the_raw_code(): void
    {
        Notification::fake();
        $this->actingAsApi($this->super);
        $this->postJson("/api/admin/moderation/property_report:{$this->report(null, str_repeat('e', 64))->id}/decide", [
            'decision' => 'hide', 'reason_code' => 'personal_data',
        ])->assertOk();

        $stored = AppNotification::query()->where('user_id', $this->owner->id)
            ->where('code', NotificationCode::ModerationPropertyHidden->value)->firstOrFail();
        $this->assertSame('personal_data', $stored->params['reason_code']);
        $this->assertStringNotContainsString('personal_data', $stored->title.' '.$stored->body);
        $this->assertStringContainsString('Motif : Données personnelles.', (string) $stored->body);

        $renderer = app(NotificationRenderer::class);
        $this->assertStringContainsString('Reason: Personal data.',
            $renderer->render(NotificationCode::ModerationPropertyHidden, $stored->params, 'en', 'UTC', 'body', null));
        foreach (['fr', 'en', 'wo'] as $locale) {
            foreach (['title', 'body', 'sms'] as $surface) {
                $this->assertStringNotContainsString('personal_data',
                    $renderer->render(NotificationCode::ModerationPropertyHidden, $stored->params, $locale, 'UTC', $surface, null));
            }
        }
        // Le complément libre suit le libellé, il ne le remplace pas.
        $this->assertStringContainsString('Données personnelles (numéro visible)', $renderer->render(
            NotificationCode::ModerationPropertyHidden,
            ['reason_code' => 'personal_data', 'reason' => 'numéro visible'] + $stored->params,
            'fr', 'UTC', 'body', null,
        ));
    }

    /** Le second chemin : chaque voie de republication bute sur le verrou. */
    public function test_the_agency_cannot_put_a_hidden_listing_back_online_by_any_path(): void
    {
        Notification::fake();
        $this->decide($this->report(null, str_repeat('b', 64)), 'hide')->assertOk();

        $this->actingAsApi($this->adminA);
        $id = $this->property->id;

        $this->postJson("/api/properties/{$id}/publish")->assertStatus(422)->assertJsonPath('code', 'moderation.platform_hold');
        $this->putJson("/api/properties/{$id}/status", ['status' => 'available'])->assertStatus(422)->assertJsonPath('code', 'moderation.platform_hold');
        $this->putJson("/api/properties/{$id}/visibility", ['visibility' => 'public'])->assertStatus(422)->assertJsonPath('code', 'moderation.platform_hold');
        $this->putJson("/api/properties/{$id}", ['status' => 'available'])->assertStatus(422);

        // Direct, sans HTTP : `update()`, `fill()->save()`, et lever le verrou à la main.
        $model = Property::findOrFail($id);
        $this->assertThrowsHold(fn () => $model->update(['status' => PropertyStatus::Available]));
        $model = Property::findOrFail($id);
        $this->assertThrowsHold(fn () => $model->fill(['visibility' => PropertyVisibility::Public])->save());
        $model = Property::findOrFail($id);
        $this->assertThrowsHold(fn () => $model->forceFill(['platform_hold_at' => null])->save());

        // L'archivage en lot ne lève pas le verrou.
        $this->postJson('/api/properties/bulk-archive', ['property_ids' => [$id]])->assertOk();
        $this->assertNotNull($this->property->refresh()->platform_hold_at);

        // L'admin d'agence resoumet, mais n'approuve pas un bien verrouillé.
        $this->property->forceFill(['status' => PropertyStatus::Rejected])->saveQuietly();
        $this->postJson("/api/properties/{$id}/resubmit")->assertOk();
        $this->postJson("/api/properties/{$id}/approve")->assertForbidden();

        $property = $this->property->refresh();
        $this->assertSame(PropertyStatus::PendingReview, $property->status);
        $this->assertNotNull($property->platform_hold_at);
        $this->assertPubliclyVisible(false);
    }

    private function assertThrowsHold(callable $callback): void
    {
        try {
            $callback();
            $this->fail('Le verrou plateforme aurait dû refuser la sauvegarde.');
        } catch (HttpException $e) {
            $this->assertSame(422, $e->getStatusCode());
        }
        $this->assertNotNull(Property::findOrFail($this->property->id)->platform_hold_at);
    }

    /**
     * verif-597 B1 — le verrou SUIT la copie. Avant, il ne la suivait que par accident (`replicate()`
     * n'excluait pas `platform_hold_*`) et aucun test ne le gardait.
     */
    public function test_a_copy_of_a_hidden_listing_inherits_the_hold(): void
    {
        Notification::fake();
        $this->decide($this->report(null, str_repeat('d', 64)), 'hide')->assertOk();

        $this->actingAsApi($this->owner);
        $cloneId = $this->postJson("/api/properties/{$this->property->id}/duplicate", ['copy_media' => false])
            ->assertCreated()->json('data.id');

        $this->assertNotNull(Property::findOrFail($cloneId)->platform_hold_at);
        $this->postJson("/api/properties/{$cloneId}/publish")
            ->assertStatus(422)->assertJsonPath('code', 'moderation.platform_hold');
    }

    /**
     * Raccord TCK-591 — aucune action de lot ne remet en ligne un bien masqué : `bulk-visibility`
     * ne publie pas (`public` refusé à la validation), dépublier un bien `rejected` est
     * `invalid_status`, et archiver est permis sans lever le verrou — la sortie d'archive bute.
     */
    public function test_bulk_actions_never_put_a_hidden_listing_back_online(): void
    {
        Notification::fake();
        $this->decide($this->report(null, str_repeat('f', 64)), 'hide')->assertOk();
        $id = $this->property->id;
        $this->actingAsApi($this->adminA);

        $this->postJson('/api/properties/bulk-visibility', ['property_ids' => [$id], 'visibility' => 'public'])
            ->assertStatus(422)->assertJsonValidationErrors('visibility');
        $this->postJson('/api/properties/bulk-visibility', ['property_ids' => [$id], 'visibility' => 'private'])
            ->assertOk()->assertJsonPath('updated', 0)->assertJsonPath('failed.0.reason', 'invalid_status');

        $this->postJson('/api/properties/bulk-archive', ['property_ids' => [$id]])
            ->assertOk()->assertJsonPath('archived', 1);
        $this->putJson("/api/properties/{$id}/status", ['status' => 'available'])
            ->assertStatus(422)->assertJsonPath('code', 'moderation.platform_hold');

        $property = $this->property->refresh();
        $this->assertNotNull($property->platform_hold_at);
        $this->assertSame(PropertyStatus::Archived, $property->status);
        $this->assertSame(PropertyVisibility::Private, $property->visibility);
        $this->assertNull($property->published_at);
    }

    // ─── AC4 : remove, reject, couples invalides ────────────────────────────────────────

    public function test_remove_soft_deletes_the_listing(): void
    {
        Notification::fake();
        $report = $this->report(User::factory()->create());

        $this->decide($report, 'remove', 'other')->assertStatus(422)->assertJsonValidationErrors('reason');
        $this->decide($report, 'remove')->assertOk();

        $property = Property::withTrashed()->findOrFail($this->property->id);
        $this->assertTrue($property->trashed());
        $this->assertNotNull($property->platform_hold_at);
        $this->assertSame('remove', $report->refresh()->decision);
        $this->assertPubliclyVisible(false);
        Notification::assertSentTo($this->owner, CodedNotification::class,
            fn (CodedNotification $n) => $n->code === NotificationCode::ModerationPropertyRemoved);
    }

    public function test_reject_closes_only_that_report_and_leaves_the_listing_unchanged(): void
    {
        Notification::fake();
        $reporter = User::factory()->create();
        $dismissed = $this->report($reporter);
        $other = $this->report(User::factory()->create());

        $this->decide($dismissed, 'reject', 'off_topic')->assertOk();

        $property = $this->property->refresh();
        $this->assertSame(PropertyStatus::Available, $property->status);
        $this->assertNull($property->platform_hold_at);
        $this->assertSame('reject', $dismissed->refresh()->decision);
        $this->assertNull($other->refresh()->resolved_at);
        $this->assertPubliclyVisible(true);

        Notification::assertSentTo($reporter, CodedNotification::class,
            fn (CodedNotification $n) => $n->code === NotificationCode::ModerationReportDismissed);
        Notification::assertNotSentTo($this->owner, CodedNotification::class);
    }

    public function test_decisions_are_validated_per_item_type(): void
    {
        $report = $this->report(null, str_repeat('c', 64));
        $pending = Property::factory()->create([
            'agency_id' => $this->agency->id,
            'status' => PropertyStatus::PendingReview,
            'submitted_at' => now(),
        ]);

        $this->decide($report, 'approve')->assertStatus(422)->assertJsonPath('code', 'moderation.decision_invalid_for_type');
        $this->assertNull($report->refresh()->resolved_at);

        $this->actingAsApi($this->super);
        foreach (['hide', 'remove'] as $decision) {
            $this->postJson("/api/admin/moderation/property:{$pending->id}/decide", ['decision' => $decision, 'reason_code' => 'spam'])
                ->assertStatus(422)
                ->assertJsonPath('code', 'moderation.decision_invalid_for_type');
        }
        $this->assertSame(PropertyStatus::PendingReview, $pending->refresh()->status);
    }

    // ─── AC5 : seul un super-admin lève le verrou ───────────────────────────────────────

    public function test_only_a_super_admin_approval_lifts_the_hold_and_the_listing_becomes_publishable(): void
    {
        Notification::fake();
        $this->decide($this->report(null, str_repeat('d', 64)), 'hide')->assertOk();
        $id = $this->property->id;

        $this->actingAsApi($this->adminA);
        $this->postJson("/api/properties/{$id}/resubmit")->assertOk();
        $this->postJson("/api/properties/{$id}/approve")->assertForbidden();
        $this->assertNotNull($this->property->refresh()->platform_hold_at);

        // TCK-3090 (ADR-0144 § 5) — le verrou se lève par la console seule.
        $this->actingAsApi($this->super);
        $this->postJson("/api/admin/moderation/property:{$id}/decide", ['decision' => 'approve'])->assertOk();

        $property = $this->property->refresh();
        $this->assertSame(PropertyStatus::Available, $property->status);
        $this->assertNull($property->platform_hold_at);
        $this->assertNull($property->platform_hold_by_id);

        $this->actingAsApi($this->adminA);
        $this->postJson("/api/properties/{$id}/publish")->assertOk();
        $this->assertPubliclyVisible(true);
    }

    /**
     * TCK-3459 (P279.03, ADR-0043 § 4 amendé le 2026-12-24) — un espace individuel n'a pas de modération propre, mais
     * c'est la plateforme qui juge un bien sous verrou : il le resoumet, sans l'approuver ni le refuser.
     */
    public function test_un_espace_individuel_resoumet_une_annonce_masquee_par_la_plateforme(): void
    {
        Notification::fake();
        $this->agency->update(['kind' => AgencyKind::Individual]);
        $this->decide($this->report(null, str_repeat('e', 64)), 'hide')->assertOk();
        $id = $this->property->id;

        $this->actingAsApi($this->adminA);
        $this->postJson("/api/properties/{$id}/resubmit")->assertOk()->assertJsonPath('data.status', 'pending_review');
        $this->postJson("/api/properties/{$id}/approve")->assertForbidden();
        $this->postJson("/api/properties/{$id}/reject", ['rejection_reason' => 'Les photos sont bien trop floues.', 'reason_code' => 'photos'])
            ->assertForbidden()->assertJsonPath('code', 'agency.standard_only');
        $this->postJson("/api/properties/{$id}/publish")->assertStatus(422)->assertJsonPath('code', 'moderation.platform_hold');
        $this->assertNotNull($this->property->refresh()->platform_hold_at);

        $this->actingAsApi($this->super);
        $file = $this->getJson('/api/admin/moderation?per_page=100')->assertOk()->getContent();
        $this->assertStringContainsString("\"property:{$id}\"", (string) $file);
        $this->postJson("/api/admin/moderation/property:{$id}/decide", ['decision' => 'approve'])->assertOk();
        $this->assertNull($this->property->refresh()->platform_hold_at);

        $this->actingAsApi($this->adminA);
        $this->postJson("/api/properties/{$id}/publish")->assertOk();
        $this->assertPubliclyVisible(true);
    }

    /** TCK-3459 — sans verrou plateforme, la resoumission reste fermée à l'espace individuel. */
    public function test_un_espace_individuel_ne_resoumet_pas_un_bien_sans_verrou(): void
    {
        $this->agency->update(['kind' => AgencyKind::Individual]);
        $this->property->forceFill(['status' => PropertyStatus::Rejected])->saveQuietly();

        $this->actingAsApi($this->adminA);
        $this->postJson("/api/properties/{$this->property->id}/resubmit")
            ->assertForbidden()->assertJsonPath('code', 'agency.standard_only');
        $this->assertSame(PropertyStatus::Rejected, $this->property->refresh()->status);
    }
}
