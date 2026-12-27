<?php

namespace Tests\Feature\Credits;

use App\Models\Agency;
use App\Models\Enums\Capability;
use App\Models\Enums\CreditLotOrigin;
use App\Models\Enums\UserStatus;
use App\Models\RoleDelegation;
use App\Models\User;
use App\Notifications\Credits\CreditsExpiringNotification;
use App\Services\Credits\CreditExpiryNotifier;
use App\Services\Credits\CreditLedger;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Tests\Concerns\CreatesAgencyMembers;
use Tests\TestCase;

/** TCK-3441 (P291.06) — l'avis « Des crédits expirent bientôt » part à qui peut dépenser les crédits. */
class CreditExpiryNotifierTest extends TestCase
{
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private Agency $agency;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->agency = Agency::factory()->create();
        app(CreditLedger::class)->grant($this->agency, CreditLotOrigin::Welcome, 500, now()->addDay());
    }

    public function test_l_avis_suit_boost_spend_et_non_le_role(): void
    {
        $adminSansBoost = $this->adminWithout($this->agency, Capability::BoostSpend);
        $agentQuiDepense = $this->agentWith($this->agency, Capability::BoostSpend);
        $agentOrdinaire = $this->agencyAgent($this->agency);
        $ailleurs = $this->agentWith(Agency::factory()->create(), Capability::BoostSpend);

        $this->prevenir();

        Notification::assertSentToTimes($agentQuiDepense, CreditsExpiringNotification::class, 1);
        Notification::assertNotSentTo([$adminSansBoost, $agentOrdinaire, $ailleurs], CreditsExpiringNotification::class);
    }

    public function test_un_delegue_du_role_d_admin_est_prevenu_avec_l_admin(): void
    {
        $admin = $this->agencyAdmin($this->agency);
        $delegue = $this->agencyAgent($this->agency);
        RoleDelegation::factory()->forRole('agency_admin')->create([
            'user_id' => $delegue->id,
            'agency_id' => $this->agency->id,
            'delegator_id' => $admin->id,
            'starts_at' => now()->subHour(),
            'ends_at' => now()->addWeek(),
        ]);

        $this->prevenir();

        Notification::assertSentToTimes($admin, CreditsExpiringNotification::class, 1);
        Notification::assertSentToTimes($delegue, CreditsExpiringNotification::class, 1);
    }

    /** Personne de joignable ne tient la capacité : les administrateurs, comme avant. */
    public function test_a_defaut_de_detenteur_joignable_les_admins_sont_prevenus(): void
    {
        $admin = $this->adminWithout($this->agency, Capability::BoostSpend);
        $bloque = $this->agentWith($this->agency, Capability::BoostSpend);
        User::query()->whereKey($bloque->id)->update(['status' => UserStatus::Blocked]);

        $this->prevenir();

        Notification::assertSentToTimes($admin, CreditsExpiringNotification::class, 1);
        Notification::assertNotSentTo($bloque, CreditsExpiringNotification::class);
    }

    private function prevenir(): void
    {
        $this->assertSame(1, app(CreditExpiryNotifier::class)->sendNotices());
    }
}
