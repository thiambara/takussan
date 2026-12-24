<?php

namespace Tests\Feature\Api\Admin;

use App\Domain\Notifications\NotificationCode;
use App\Models\Agency;
use App\Models\DuplicateSuspicion;
use App\Models\Enums\PlatformProfileLevel;
use App\Models\Enums\PropertyStatus;
use App\Models\Enums\PropertyVisibility;
use App\Models\ModerationClaim;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Property;
use App\Models\PropertyReport;
use App\Models\User;
use App\Notifications\CodedNotification;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Spatie\Activitylog\Models\Activity;
use Tests\ApiTestCase;
use Tests\Support\OperateursPlateforme;
use Tests\Support\PubliePret;

/**
 * TCK-3053 (décision 3a) — « Retirer du site… » depuis le catalogue (`POST /api/admin/properties/{id}/withdraw`) : le
 * MÊME retrait que la modération — verrou, sources ouvertes fermées, journal motivé, agence prévenue — et un retrait
 * qui tient (AC3) ; un bien déjà verrouillé, un motif « autre » sans précision, un `support` (AC4).
 */
class AdminPropertyWithdrawTest extends ApiTestCase
{
    use OperateursPlateforme;
    use PubliePret;
    use RefreshDatabase;

    private Agency $agency;

    private User $owner;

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
        $this->rendrePubliable($this->owner, $this->adminA);

        $this->property = Property::factory()->published()->create([
            'agency_id' => $this->agency->id,
            'user_id' => $this->owner->id,
            'is_test' => false,
        ]);
    }

    private function withdraw(array $body): TestResponse
    {
        return $this->postJson("/api/admin/properties/{$this->property->id}/withdraw", $body);
    }

    public function test_hide_holds_closes_sources_logs_notifies_and_holds_against_the_agency(): void
    {
        Notification::fake();
        $report = PropertyReport::create(['property_id' => $this->property->id, 'reporter_fingerprint' => str_repeat('a', 64), 'reason' => 'fraud']);
        $suspicion = DuplicateSuspicion::create([
            'property_id' => $this->property->id,
            'matched_property_id' => Property::factory()->create()->id,
            'signal' => DuplicateSuspicion::SIGNAL_PHOTO,
            'distance' => 1,
        ]);
        $super = $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);
        ModerationClaim::query()->create(['item_key' => "subject:property:{$this->property->id}", 'claimed_by_id' => $super->id, 'claimed_at' => now(), 'expires_at' => now()->addMinutes(10)]);

        $this->withdraw(['decision' => 'hide', 'reason_code' => 'fraud', 'reason' => 'Avance demandée avant visite.'])
            ->assertOk()->assertJsonPath('data.hold.reason_code', 'fraud');

        $property = $this->property->refresh();
        $this->assertSame(PropertyStatus::Rejected, $property->status);
        $this->assertSame(PropertyVisibility::Private, $property->visibility);
        $this->assertNotNull($property->platform_hold_at);
        $this->assertSame($super->id, $property->platform_hold_by_id);
        $this->assertNotNull($report->refresh()->resolved_at);
        $this->assertSame('hide', $report->decision);
        $this->assertNotNull($suspicion->refresh()->resolved_at);
        $this->assertSame(0, ModerationClaim::query()->count());

        Notification::assertSentTo($this->owner, CodedNotification::class,
            fn (CodedNotification $n) => $n->code === NotificationCode::ModerationPropertyHidden);

        $log = Activity::query()->where('event', 'property.withdrawn')->sole();
        $this->assertSame('fraud', $log->properties['reason_code']);
        $this->assertSame('Avance demandée avant visite.', $log->properties['reason']);

        $this->actingAsApi($this->adminA);
        $this->postJson("/api/properties/{$property->id}/publish")
            ->assertStatus(422)->assertJsonPath('code', 'moderation.platform_hold');
    }

    public function test_remove_holds_then_soft_deletes(): void
    {
        Notification::fake();
        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);

        $this->withdraw(['decision' => 'remove', 'reason_code' => 'spam'])->assertOk();

        $property = Property::withTrashed()->findOrFail($this->property->id);
        $this->assertTrue($property->trashed());
        $this->assertNotNull($property->platform_hold_at);
        Notification::assertSentTo($this->owner, CodedNotification::class,
            fn (CodedNotification $n) => $n->code === NotificationCode::ModerationPropertyRemoved);
    }

    public function test_an_already_held_listing_is_a_conflict(): void
    {
        Notification::fake();
        $this->property->forceFill(['platform_hold_at' => now(), 'status' => PropertyStatus::Rejected])->save();
        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);

        $this->withdraw(['decision' => 'hide', 'reason_code' => 'fraud'])
            ->assertStatus(409)->assertJsonPath('code', 'moderation.platform_hold_exists');
        Notification::assertNothingSent();
    }

    public function test_other_requires_a_reason_and_support_is_refused(): void
    {
        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);
        $this->withdraw(['decision' => 'hide', 'reason_code' => 'other'])->assertUnprocessable()->assertJsonValidationErrors('reason');
        $this->withdraw(['decision' => 'unpublish', 'reason_code' => 'fraud'])->assertUnprocessable();

        $this->agirEnOperateur(PlatformProfileLevel::Support);
        $this->withdraw(['decision' => 'hide', 'reason_code' => 'fraud'])->assertForbidden();
        $this->assertNull($this->property->refresh()->platform_hold_at);
    }

    /**
     * TCK-3531 (P297.04) — la console promet « l'agence sera prévenue » : ses administrateurs actifs reçoivent le motif,
     * même quand le titulaire du bien est le bailleur, par chacune des trois voies du retrait.
     */
    #[DataProvider('voiesDuRetrait')]
    public function test_l_agence_est_prevenue_quand_le_titulaire_est_le_bailleur(string $voie, string $decision, NotificationCode $code): void
    {
        $bailleur = User::factory()->withOwnerProfile($this->agency)->create();
        $this->property->forceFill(['user_id' => $bailleur->id])->save();
        $parti = User::factory()->create();
        $this->materializeRoleProfile($parti, 'agency_admin', $this->agency);
        AgencyAdminProfile::query()->where('user_id', $parti->id)->update(['status' => 'suspended']);
        Notification::fake();
        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);

        $corps = ['decision' => $decision, 'reason_code' => 'fraud', 'reason' => 'Avance demandée.'];
        if ($voie === 'retrait') {
            $this->withdraw($corps)->assertOk();
        } else {
            $cle = $voie === 'signalement'
                ? 'property_report:'.PropertyReport::create(['property_id' => $this->property->id, 'reporter_fingerprint' => str_repeat('a', 64), 'reason' => 'fraud'])->id
                : 'suspected_duplicate:'.DuplicateSuspicion::create([
                    'property_id' => $this->property->id,
                    'matched_property_id' => Property::factory()->create()->id,
                    'signal' => DuplicateSuspicion::SIGNAL_PHOTO,
                    'distance' => 1,
                ])->id;
            $this->postJson("/api/admin/moderation/{$cle}/decide", $corps)->assertOk();
        }

        foreach ([$bailleur, $this->adminA] as $destinataire) {
            Notification::assertSentToTimes($destinataire, CodedNotification::class, 1);
            Notification::assertSentTo($destinataire, CodedNotification::class,
                fn (CodedNotification $n) => $n->code === $code && $n->params['reason_code'] === 'fraud' && $n->params['reason'] === 'Avance demandée.');
        }
        Notification::assertNotSentTo([$this->owner, $parti], CodedNotification::class);
    }

    /** @return array<string, array{string, string, NotificationCode}> */
    public static function voiesDuRetrait(): array
    {
        return [
            'retrait du site, masqué' => ['retrait', 'hide', NotificationCode::ModerationPropertyHidden],
            'retrait du site, supprimé' => ['retrait', 'remove', NotificationCode::ModerationPropertyRemoved],
            'signalement' => ['signalement', 'hide', NotificationCode::ModerationPropertyHidden],
            'doublon' => ['doublon', 'hide', NotificationCode::ModerationPropertyHidden],
        ];
    }

    public function test_l_administrateur_titulaire_du_bien_n_est_prevenu_qu_une_fois(): void
    {
        $this->property->forceFill(['user_id' => $this->adminA->id])->save();
        Notification::fake();
        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);

        $this->withdraw(['decision' => 'hide', 'reason_code' => 'fraud'])->assertOk();

        Notification::assertSentToTimes($this->adminA, CodedNotification::class, 1);
        Notification::assertCount(1);
    }
}
