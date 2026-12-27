<?php

namespace Tests\Feature\Api;

use App\Domain\Notifications\NotificationCode;
use App\Models\Agency;
use App\Models\Enums\Capability;
use App\Models\Enums\PayoutStatus;
use App\Models\Payout;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\User;
use App\Notifications\CodedNotification;
use App\Services\Payout\PayoutApprovalRule;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Concerns\BuildsMoneyOut;
use Tests\Concerns\CreatesAgencyMembers;
use Tests\TestCase;

/**
 * TCK-594 (AC6, AC6a, AC7) — les quatre yeux d'agence : un réglage que l'agence active, puis trois
 * gestes que trois mains distinctes tiennent — préparer, approuver, payer. Deux profils, deux
 * agences ou une seconde requête ne font pas une seconde personne.
 */
class PayoutApprovalTest extends TestCase
{
    use BuildsMoneyOut;
    use CreatesAgencyMembers;
    use RefreshDatabase;

    /** Un reversement d'un net donné : un loyer au taux 0, la commission ne le réduit pas. */
    private function createPayout(Agency $agency, User $landlord, int $net): int
    {
        $rent = $this->leasePayment($this->leaseOf($agency, $landlord, 0), $net);

        return $this->postJson('/api/payouts', [
            'landlord_id' => $landlord->id,
            'lease_payment_ids' => [$rent->id],
        ])->assertCreated()->json('data.id');
    }

    private function pay(int $id, array $body = []): TestResponse
    {
        return $this->postJson("/api/payouts/{$id}/mark-processed", $body + [
            'payment_method' => 'check',
            'transaction_id' => 'CHQ-0042',
        ]);
    }

    public function test_ac6a_a_new_agency_has_no_threshold_and_its_issuer_pays_alone(): void
    {
        $agency = $this->moneyAgency();
        $this->assertNull($agency->fresh()->payout_approval_threshold);
        $landlord = $this->landlordOf($agency);
        $issuer = $this->agencyAdmin($agency);
        $this->agencyAdmin($agency);
        $this->actingWithStepUp($issuer);

        $id = $this->createPayout($agency, $landlord, 150_000);
        $this->assertSame(PayoutStatus::Pending, Payout::find($id)->status);

        $this->pay($id)->assertOk()->assertJsonPath('data.processed_by_id', $issuer->id);

        // Le seuil posé, le même reversement préparé à nouveau attend une seconde main.
        $this->patchJson("/api/agencies/{$agency->id}", ['payout_approval_threshold' => 100_000])->assertOk();
        $again = $this->createPayout($agency, $landlord, 150_000);
        $this->assertSame(PayoutStatus::AwaitingApproval, Payout::find($again)->status);
        $this->pay($again)->assertStatus(422);
    }

    public function test_ac6a_an_agency_existing_before_the_migration_has_no_threshold(): void
    {
        // La colonne n'a pas de défaut et la migration ne remplit rien : une agence existante lit
        // `null` comme une agence neuve. Un défaut `0` mettrait TOUT reversement en attente.
        $this->assertNull(DB::selectOne(
            "select column_default from information_schema.columns where table_name = 'agencies' and column_name = 'payout_approval_threshold'"
        )->column_default);

        $id = DB::table('agencies')->insertGetId([
            'name' => 'Agence d’avant', 'slug' => 'agence-d-avant', 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->assertNull(Agency::find($id)->payout_approval_threshold);
    }

    public function test_ac6_four_eyes_issuer_approver_and_payer_are_three_distinct_gestures(): void
    {
        Notification::fake();
        $agency = $this->moneyAgency();
        $agency->forceFill(['payout_approval_threshold' => 100_000])->save();
        $landlord = $this->landlordOf($agency);
        $issuer = $this->agencyAdmin($agency);
        $approver = $this->agencyAdmin($agency);

        $this->actingWithStepUp($issuer);
        $id = $this->createPayout($agency, $landlord, 150_000);
        $this->assertSame(PayoutStatus::AwaitingApproval, Payout::find($id)->status);
        Notification::assertSentTo($approver, CodedNotification::class, fn ($n): bool => $n->code === NotificationCode::PayoutAwaitingApproval);
        Notification::assertNotSentTo($issuer, CodedNotification::class);

        $this->pay($id)->assertStatus(422)->assertJsonPath('code', 'payout.awaiting_approval');
        $this->postJson("/api/payouts/{$id}/approve")->assertForbidden();
        $this->assertSame(PayoutStatus::AwaitingApproval, Payout::find($id)->status);

        $this->actingWithStepUp($approver);
        $this->postJson("/api/payouts/{$id}/approve")->assertOk()
            ->assertJsonPath('data.status', 'pending')
            ->assertJsonPath('data.approved_by_id', $approver->id);
        // L'approbation ne se rejoue pas.
        $this->postJson("/api/payouts/{$id}/approve")->assertStatus(422)->assertJsonPath('code', 'payout.not_awaiting_approval');
        $this->pay($id)->assertForbidden()->assertJsonPath('code', 'segregation.pay');

        $this->actingWithStepUp($issuer);
        $this->pay($id, ['transaction_id' => null])->assertStatus(422);
        $this->pay($id)->assertOk()
            ->assertJsonPath('data.status', 'completed')
            ->assertJsonPath('data.processed_by_id', $issuer->id);

        // Sous le seuil : directement `pending`.
        $small = $this->createPayout($agency, $landlord, 50_000);
        $this->assertSame(PayoutStatus::Pending, Payout::find($small)->status);
    }

    /**
     * TCK-1469 (P161.02) — l'avis « reversement à approuver » mène à l'onglet `approvals` de
     * `/app/payments`, où le geste se fait, pour tout détenteur de `payouts.approve`, admins
     * compris : `/app/agency/finances` est fermée à l'agent qui tient la capacité.
     */
    public function test_l_avis_a_approuver_mene_a_l_onglet_des_approbations(): void
    {
        Notification::fake();
        $agency = $this->moneyAgency();
        $agency->forceFill(['payout_approval_threshold' => 100_000])->save();
        $landlord = $this->landlordOf($agency);
        $issuer = $this->agencyAdmin($agency);
        $admin = $this->agencyAdmin($agency);
        $agent = $this->agentWith($agency, Capability::PayoutsApprove);

        $this->actingWithStepUp($issuer);
        $this->createPayout($agency, $landlord, 150_000);

        foreach (['admin' => $admin, 'agent' => $agent] as $qui => $destinataire) {
            $avis = Notification::sent($destinataire, CodedNotification::class)
                ->first(fn ($n): bool => $n->code === NotificationCode::PayoutAwaitingApproval);
            $this->assertNotNull($avis, "{$qui} : aucun avis à approuver");
            $this->assertSame('/app/payments?tab=approvals', $avis->target['path'] ?? null, $qui);
        }
    }

    public function test_ac6_the_issuer_does_not_approve_under_a_second_profile_in_another_agency(): void
    {
        // Deux profils ne font pas deux personnes : le préparateur qui est AUSSI admin d'une autre
        // agence n'approuve pas davantage (la règle compare les utilisateurs).
        $agency = $this->moneyAgency();
        $agency->forceFill(['payout_approval_threshold' => 100_000])->save();
        $landlord = $this->landlordOf($agency);
        $issuer = $this->agencyAdmin($agency);
        $this->agencyAdmin($agency);
        $here = AgencyAdminProfile::query()->where('user_id', $issuer->id)->firstOrFail();
        $elsewhere = AgencyAdminProfile::factory()->create(['user_id' => $issuer->id, 'agency_id' => $this->moneyAgency()->id]);
        $this->actingWithStepUp($issuer);

        $id = $this->withHeaders(['X-Profile-Id' => "agency_admin:{$here->id}"])
            ->createPayout($agency, $landlord, 150_000);

        foreach ([$here, $elsewhere] as $profile) {
            $this->withHeaders(['X-Profile-Id' => "agency_admin:{$profile->id}"])
                ->postJson("/api/payouts/{$id}/approve")->assertForbidden();
        }
        $this->assertSame(PayoutStatus::AwaitingApproval, Payout::find($id)->status);
    }

    public function test_an_amount_changed_after_approval_is_not_paid(): void
    {
        $agency = $this->moneyAgency();
        $agency->forceFill(['payout_approval_threshold' => 100_000])->save();
        $landlord = $this->landlordOf($agency);
        $issuer = $this->agencyAdmin($agency);
        $approver = $this->agencyAdmin($agency);
        $this->actingWithStepUp($issuer);
        $id = $this->createPayout($agency, $landlord, 150_000);
        $this->actingWithStepUp($approver);
        $this->postJson("/api/payouts/{$id}/approve")->assertOk();

        Payout::find($id)->forceFill(['net_amount' => 900_000])->saveQuietly();

        $this->actingWithStepUp($issuer);
        $this->pay($id)->assertStatus(422);
        $this->assertSame(PayoutStatus::Pending, Payout::find($id)->status);
    }

    public function test_an_agent_without_payouts_approve_cannot_approve(): void
    {
        $agency = $this->moneyAgency();
        $agency->forceFill(['payout_approval_threshold' => 100_000])->save();
        $landlord = $this->landlordOf($agency);
        $this->actingWithStepUp($this->agencyAdmin($agency));
        $id = $this->createPayout($agency, $landlord, 150_000);

        $this->actingWithStepUp($this->agencyAgent($agency));
        $this->postJson("/api/payouts/{$id}/approve")->assertForbidden();

        // Un admin d'une AUTRE agence non plus.
        $this->actingWithStepUp($this->agencyAdmin($this->moneyAgency()));
        $this->postJson("/api/payouts/{$id}/approve")->assertForbidden();
    }

    public function test_ac7_an_admin_who_is_the_landlord_cannot_approve_its_own_payout(): void
    {
        $agency = $this->moneyAgency();
        $agency->forceFill(['payout_approval_threshold' => 100_000])->save();
        $landlordAdmin = $this->agencyAdmin($agency);
        OwnerProfile::factory()->create(['user_id' => $landlordAdmin->id, 'agency_id' => $agency->id]);
        $this->actingWithStepUp($this->agencyAdmin($agency));
        $id = $this->createPayout($agency, $landlordAdmin, 150_000);

        $this->actingWithStepUp($landlordAdmin);
        $this->assertTrue($landlordAdmin->canActAt(Capability::PayoutsApprove, $agency));
        $this->postJson("/api/payouts/{$id}/approve")->assertForbidden();
        $this->assertSame(PayoutStatus::AwaitingApproval, Payout::find($id)->status);
    }

    /**
     * TCK-3465 (P283.04, ADR-0039 § 4 amendé le 2026-12-24) — le seuil ne se jugeait qu'à la naissance du reversement :
     * activé ou abaissé ensuite, il laissait son préparateur le payer seul.
     */
    #[DataProvider('seuilsDAvant')]
    public function test_un_reversement_prepare_avant_le_seuil_est_rejuge_au_paiement(?int $avant): void
    {
        $agency = $this->moneyAgency();
        $agency->forceFill(['payout_approval_threshold' => $avant])->save();
        $landlord = $this->landlordOf($agency);
        $issuer = $this->agencyAdmin($agency);
        $approver = $this->agencyAdmin($agency);
        $this->actingWithStepUp($issuer);
        $id = $this->createPayout($agency, $landlord, 900_000);
        $this->assertSame(PayoutStatus::Pending, Payout::find($id)->status);

        $this->patchJson("/api/agencies/{$agency->id}", ['payout_approval_threshold' => 100_000])->assertOk();
        Notification::fake();
        $this->pay($id)->assertStatus(422)->assertJsonPath('code', 'payout.awaiting_approval');

        $payout = Payout::find($id);
        $this->assertSame(PayoutStatus::AwaitingApproval, $payout->status, 'Le refus garde la mise en attente.');
        $this->assertNull($payout->processed_at);
        Notification::assertSentTo($approver, CodedNotification::class, fn ($n): bool => $n->code === NotificationCode::PayoutAwaitingApproval);
        Notification::assertNotSentTo($issuer, CodedNotification::class);

        // Approuvé, il ne se rejuge plus, même contre un seuil encore plus bas.
        $this->actingWithStepUp($approver);
        $this->postJson("/api/payouts/{$id}/approve")->assertOk()->assertJsonPath('data.status', 'pending');
        $agency->forceFill(['payout_approval_threshold' => 1_000])->save();
        $this->actingWithStepUp($issuer);
        $this->pay($id)->assertOk()->assertJsonPath('data.status', 'completed');
    }

    /** @return array<string, array{?int}> */
    public static function seuilsDAvant(): array
    {
        return ['aucun, puis activé' => [null], 'plus haut, puis abaissé' => [2_000_000]];
    }

    /**
     * TCK-3465 — le cumul se rejuge comme à la création : les reversements ANTÉRIEURS au même bénéficiaire, dans la
     * fenêtre qui précède sa préparation. Un seuil inchangé ne met donc jamais en attente ce qu'il avait laissé passer.
     */
    public function test_le_rejugement_compte_les_reversements_anterieurs_et_eux_seuls(): void
    {
        $agency = $this->moneyAgency();
        $landlord = $this->landlordOf($agency);
        $issuer = $this->agencyAdmin($agency);
        $this->agencyAdmin($agency);
        $this->actingWithStepUp($issuer);
        $first = $this->createPayout($agency, $landlord, 60_000);
        $second = $this->createPayout($agency, $landlord, 60_000);
        $agency->forceFill(['payout_approval_threshold' => 100_000])->save();

        // Sous le seuil : payé. Le second, ajouté au premier, le dépasse : c'est le fractionnement de VERIF-594 M-1.
        $this->pay($first)->assertOk()->assertJsonPath('data.status', 'completed');
        $this->pay($second)->assertStatus(422)->assertJsonPath('code', 'payout.awaiting_approval');

        // Préparés à 28 jours d'écart sous ce seuil, aucun n'attendait ; payé en retard, le premier ne compte pas le second.
        $other = $this->landlordOf($agency);
        $late = $this->createPayout($agency, $other, 60_000);
        Payout::query()->whereKey($late)->update(['created_at' => now()->subDays(PayoutApprovalRule::WINDOW_DAYS + 1)]);
        $recent = $this->createPayout($agency, $other, 60_000);
        $this->assertSame(PayoutStatus::Pending, Payout::find($recent)->status);
        $this->pay($late)->assertOk();
        $this->pay($recent)->assertOk();
    }

    /** TCK-3465 — la fenêtre part de la préparation : attendre un mois pour payer ne fait pas oublier le fractionnement. */
    public function test_le_rejugement_compte_la_fenetre_depuis_la_preparation(): void
    {
        $agency = $this->moneyAgency();
        $landlord = $this->landlordOf($agency);
        $this->actingWithStepUp($this->agencyAdmin($agency));
        $this->agencyAdmin($agency);
        $first = $this->createPayout($agency, $landlord, 60_000);
        $second = $this->createPayout($agency, $landlord, 60_000);
        Payout::query()->whereKey($first)->update(['created_at' => now()->subDays(40)]);
        Payout::query()->whereKey($second)->update(['created_at' => now()->subDays(25)]);
        $agency->forceFill(['payout_approval_threshold' => 100_000])->save();

        $this->pay($second)->assertStatus(422)->assertJsonPath('code', 'payout.awaiting_approval');
    }

    /** TCK-3465 — un refus de personne ne change rien au reversement : le bénéficiaire ne le met pas en attente. */
    public function test_un_paiement_refuse_au_beneficiaire_ne_met_rien_en_attente(): void
    {
        $agency = $this->moneyAgency();
        $landlord = $this->agencyAdmin($agency);
        OwnerProfile::factory()->create(['user_id' => $landlord->id, 'agency_id' => $agency->id]);
        $issuer = $this->agencyAdmin($agency);
        $this->actingWithStepUp($issuer);
        $id = $this->createPayout($agency, $landlord, 900_000);
        $agency->forceFill(['payout_approval_threshold' => 100_000])->save();

        $this->actingWithStepUp($landlord);
        $this->pay($id)->assertForbidden();
        $this->assertSame(PayoutStatus::Pending, Payout::find($id)->status);
    }
}
