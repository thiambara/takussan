<?php

namespace Tests\Feature\Notifications;

use App\Events\Lease\LeaseRenewed;
use App\Http\Resources\AppNotificationResource;
use App\Models\AppNotification;
use App\Models\Customer;
use App\Models\Enums\LeaseStatus;
use App\Models\Lease;
use App\Models\NotificationPreference;
use App\Models\Setting;
use App\Models\User;
use App\Notifications\CodedNotification;
use App\Notifications\LeaseRenewedNotification;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Tests\Support\ScenesDeSalles;
use Tests\TestCase;

class LeaseRenewedNotificationTest extends TestCase
{
    use RefreshDatabase, ScenesDeSalles;

    private const AU_BAILLEUR = 'lease.renewed_landlord';

    public function test_event_triggers_notification_to_tenant_user(): void
    {
        Notification::fake();
        [$parent, $child, $tenantUser] = $this->scaffold();

        event(new LeaseRenewed($parent, $child, []));

        Notification::assertSentTo($tenantUser, LeaseRenewedNotification::class);
    }

    public function test_via_respects_email_preference_off(): void
    {
        [$parent, $child, $tenantUser] = $this->scaffold();

        NotificationPreference::updateOrCreate(
            [
                'user_id' => $tenantUser->id,
                'event_type' => LeaseRenewedNotification::EVENT_TYPE,
                'channel' => 'email',
            ],
            ['enabled' => false],
        );

        $channels = (new LeaseRenewedNotification($parent, $child, []))->via($tenantUser);

        $this->assertContains('database', $channels);
        $this->assertNotContains('mail', $channels);
    }

    public function test_via_includes_email_by_default(): void
    {
        [$parent, $child, $tenantUser] = $this->scaffold();

        $channels = (new LeaseRenewedNotification($parent, $child, []))->via($tenantUser);

        $this->assertContains('database', $channels);
        $this->assertContains('mail', $channels);
    }

    /**
     * TCK-1134 (P75.05) — la ligne de cloche du renouvellement mène au bail enfant : la ressource
     * rend la cible `lease` du nouveau bail, que `NotificationTarget::derive()` lit dans `lease_id`.
     */
    public function test_bell_row_targets_the_child_lease(): void
    {
        [$parent, $child, $tenantUser] = $this->scaffold();

        $tenantUser->notify(new LeaseRenewedNotification($parent, $child, []));

        $row = AppNotification::query()->where('user_id', $tenantUser->id)->sole();
        $target = (new AppNotificationResource($row))->toArray(Request::create('/'))['target'];

        $this->assertSame('lease', $target['kind'] ?? null);
        $this->assertSame($child->id, $target['id'] ?? null);
        $this->assertSame("/app/leases/{$child->id}", $target['path'] ?? null);
    }

    /** TCK-3753 (P321.07) — le bailleur est engagé pour une nouvelle durée et un nouveau loyer : il l'apprend. */
    public function test_le_renouvellement_par_l_agent_previent_le_bailleur(): void
    {
        Notification::fake();
        $s = $this->bailARenouveler();

        $enfant = $this->renouveler($s['agent'], $s['lease'], ['monthly_rent' => 420_000, 'end_date' => now()->addYear()->toDateString()]);

        $avis = AppNotification::query()->where('user_id', $s['landlord']->id)->sole();
        $this->assertSame(self::AU_BAILLEUR, $avis->code);
        $this->assertSame($enfant->id, $avis->target['id']);
        $this->assertSame([
            'end_date' => $enfant->end_date->toDateString(),
            'property' => $s['property']->title,
            'reference' => $enfant->reference_number,
            'rent' => ['amount' => '420000.00', 'currency' => 'XOF'],
            'start_date' => $enfant->start_date->toDateString(),
        ], collect($avis->params)->sortKeys()->all());
        Notification::assertSentTo($s['landlord'], CodedNotification::class, fn (CodedNotification $n, array $canaux) => $n->code->value === self::AU_BAILLEUR && $canaux === ['mail']);
        Notification::assertSentTo($s['tenant'], LeaseRenewedNotification::class);
    }

    /** Sans date de fin, la phrase s'en passe : jamais « — ». */
    public function test_l_avis_au_bailleur_sans_date_de_fin(): void
    {
        Notification::fake();
        $s = $this->bailARenouveler();

        $this->renouveler($s['agent'], $s['lease'], []);

        $avis = AppNotification::query()->where('user_id', $s['landlord']->id)->sole();
        $this->assertNull($avis->params['end_date']);
        $this->assertStringNotContainsString('—', $avis->body);
    }

    /** P372.01 (TCK-4072) — l'e-mail du locataire écrivait « du 1 janvier au . » : sans date de fin, il le dit. */
    public function test_l_e_mail_au_locataire_sans_date_de_fin(): void
    {
        [$parent, $child, $tenantUser] = $this->scaffold();
        $child->forceFill(['start_date' => '2027-01-01', 'end_date' => null])->save();

        $lignes = implode("\n", (new LeaseRenewedNotification($parent, $child, []))->toMail($tenantUser)->introLines);
        $this->assertStringContainsString('sans date de fin', $lignes);
        $this->assertStringNotContainsString(' au .', $lignes);

        $child->forceFill(['end_date' => '2027-12-31'])->save();
        $this->assertStringNotContainsString('sans date de fin', implode("\n", (new LeaseRenewedNotification($parent, $child, []))->toMail($tenantUser)->introLines));
    }

    public function test_le_bailleur_qui_renouvelle_n_est_pas_prevenu_de_son_geste(): void
    {
        Notification::fake();
        $s = $this->bailARenouveler();

        $this->renouveler($s['landlord'], $s['lease'], []);

        $this->assertSame(0, AppNotification::query()->where('user_id', $s['landlord']->id)->count());
        Notification::assertSentTo($s['tenant'], LeaseRenewedNotification::class);
    }

    /** Une signature exigée : le bailleur est averti par elle, le bail n'engage encore personne. */
    public function test_le_renouvellement_a_signer_n_envoie_pas_l_avis_au_bailleur(): void
    {
        Notification::fake();
        Setting::query()->create(['key' => 'lease.require_signature', 'value' => true]);
        $s = $this->bailARenouveler();

        $enfant = $this->renouveler($s['agent'], $s['lease'], []);

        $this->assertSame(LeaseStatus::PendingSignature, $enfant->status);
        $this->assertSame(0, AppNotification::query()->where('code', self::AU_BAILLEUR)->count());
    }

    /** @return array<string, mixed> */
    private function bailARenouveler(): array
    {
        return $this->sceneDuBail(['start_date' => now()->subYear()->toDateString(), 'end_date' => now()->addMonth()->toDateString(), 'monthly_rent' => 400_000]);
    }

    /** @param array<string, mixed> $data */
    private function renouveler(User $as, Lease $bail, array $data): Lease
    {
        Sanctum::actingAs($as);

        return Lease::query()->findOrFail($this->postJson("/api/leases/{$bail->id}/renew", $data)->assertCreated()->json('data.id'));
    }

    /**
     * @return array{0: Lease, 1: Lease, 2: User}
     */
    private function scaffold(): array
    {
        $tenantUser = User::factory()->create();
        $tenant = Customer::factory()->create(['user_id' => $tenantUser->id]);
        $parent = Lease::factory()->create([
            'tenant_id' => $tenant->id,
            'status' => LeaseStatus::Renewed,
        ]);
        $child = Lease::factory()->active()->create([
            'tenant_id' => $tenant->id,
            'renewed_from_lease_id' => $parent->id,
        ]);

        return [$parent->fresh(), $child->fresh(), $tenantUser];
    }
}
