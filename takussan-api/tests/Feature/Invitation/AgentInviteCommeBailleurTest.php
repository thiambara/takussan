<?php

namespace Tests\Feature\Invitation;

use App\Models\Agency;
use App\Models\Enums\InvitationStatus;
use App\Models\Enums\LeaseStatus;
use App\Models\Invitation;
use App\Models\Lease;
use App\Models\Profiles\OwnerProfile;
use App\Models\Property;
use App\Models\User;
use App\Services\Agency\AgentPortfolio;
use App\Services\Invitation\InvitationService;
use App\Services\Property\BailleurDuBien;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Notification;
use Spatie\Activitylog\Models\Activity;
use Tests\ApiTestCase;
use Tests\Concerns\BuildsMoneyOut;
use Tests\Concerns\CreatesAgencyMembers;

/**
 * TCK-3984 (P342.02 ; ADR-0036, amendement du 2026-12-26, point 4) — un membre du personnel accepte une invitation de
 * bailleur : les biens qu'il a saisis pour l'agence restent à l'agence, marqués `held_by_agency`, et leurs baux avec
 * eux ; seuls les biens liés à cette invitation passent à lui.
 */
class AgentInviteCommeBailleurTest extends ApiTestCase
{
    use BuildsMoneyOut;
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private Agency $agency;

    private User $admin;

    private User $agent;

    protected function setUp(): void
    {
        parent::setUp();
        Mail::fake();
        Notification::fake();
        $this->agency = $this->moneyAgency(['moderation_required' => false]);
        $this->admin = $this->agencyAdmin($this->agency);
        $this->agent = $this->agencyAgent($this->agency);
    }

    private function inviter(User $qui): Invitation
    {
        $id = $this->actingAsApi($this->admin)->postJson("/api/agencies/{$this->agency->id}/owners/invite", [
            'email' => $qui->email, 'first_name' => 'Awa', 'last_name' => 'Diop', 'owner_type' => 'individual',
        ])->assertCreated()->json('data.id');

        return Invitation::query()->findOrFail($id);
    }

    /** @param array<string, mixed> $corps */
    private function saisi(User $auteur, array $corps = []): Property
    {
        $id = $this->actingAsApi($auteur)->postJson('/api/properties', [
            'title' => 'Villa Ngor', 'type' => 'house', 'contract_type' => 'rent', 'price' => 300_000, ...$corps,
        ])->assertCreated()->json('data.id');

        return Property::query()->findOrFail($id);
    }

    private function accepte(Invitation $invitation, User $qui): void
    {
        $this->app['auth']->forgetGuards();
        app(InvitationService::class)->accept($invitation->token, [], $qui->fresh());
        $this->assertSame(InvitationStatus::Accepted, $invitation->fresh()->status);
    }

    public function test_les_biens_saisis_avant_l_invitation_restent_a_l_agence(): void
    {
        $biens = [$this->saisi($this->agent), $this->saisi($this->agent)];
        $bail = Lease::factory()->create([
            'property_id' => $biens[0]->id, 'agency_id' => $this->agency->id, 'landlord_id' => $this->agent->id, 'status' => LeaseStatus::Active,
        ]);
        $ailleurs = Property::factory()->create(['user_id' => $this->agent->id, 'agency_id' => Agency::factory()]);

        $this->accepte($this->inviter($this->agent), $this->agent);

        $this->assertSame(0, BailleurDuBien::restreindre(Property::query()->where('agency_id', $this->agency->id), $this->agent)->count());
        $this->assertSame(0, BailleurDuBien::restreindre(Lease::query(), $this->agent, 'landlord_id')->count());
        $this->assertTrue($bail->fresh()->held_by_agency);
        $this->assertFalse($ailleurs->fresh()->held_by_agency, 'une autre agence n’est pas touchée');
        $this->assertSame(2, app(AgentPortfolio::class)->inventory($this->agency, $this->agent)['held_properties']);

        $lignes = Activity::query()->where('log_name', 'Property')->where('event', 'kept_by_agency')->orderBy('id')->get();
        $this->assertSame(array_map(fn (Property $b): int => $b->id, $biens), $lignes->pluck('subject_id')->all());
        $this->assertSame([$bail->id], $lignes[0]->properties['lease_ids']);

        $bailleur = $this->landlordOf($this->agency);
        $this->actingAsApi($this->admin)->putJson("/api/properties/{$biens[0]->id}/owner", ['owner_id' => $bailleur->id])->assertOk();
    }

    public function test_le_bien_lie_a_l_invitation_passe_a_lui_meme_s_il_l_a_saisi(): void
    {
        $invitation = $this->inviter($this->agent);
        $parLAdmin = $this->saisi($this->admin, ['pending_owner_profile_id' => $invitation->invitable_id]);
        $parLui = $this->saisi($this->agent, ['pending_owner_profile_id' => $invitation->invitable_id]);
        $garde = $this->saisi($this->agent);
        [$brouillon, $actif] = array_map(fn (LeaseStatus $s) => Lease::factory()->create([
            'property_id' => $parLui->id, 'agency_id' => $this->agency->id, 'landlord_id' => $this->agent->id, 'status' => $s,
        ]), [LeaseStatus::Draft, LeaseStatus::Active]);

        $this->accepte($invitation, $this->agent);

        foreach ([$parLAdmin, $parLui] as $bien) {
            $bien->refresh();
            $this->assertSame($this->agent->id, (int) $bien->user_id);
            $this->assertFalse($bien->held_by_agency);
            $this->assertNull($bien->pending_owner_profile_id);
        }
        $this->assertTrue($garde->fresh()->held_by_agency);
        // ADR-0036, voie 2 : le brouillon suit le bien, le bail en cours reste à l'agence.
        $this->assertFalse($brouillon->fresh()->held_by_agency);
        $this->assertTrue($actif->fresh()->held_by_agency);
        $this->assertSame([$garde->id], Activity::query()->where('event', 'kept_by_agency')->pluck('subject_id')->all());
    }

    public function test_un_loyer_deja_reverse_a_l_agent_n_est_pas_repris(): void
    {
        $bail = $this->leaseOf($this->agency, $this->agent);
        $loyer = $this->leasePayment($bail, 200_000);
        $payout = $this->actingAsApi($this->admin)->postJson('/api/payouts', ['landlord_id' => $this->agent->id, 'lease_payment_ids' => [$loyer->id]])
            ->assertCreated()->json('data.id');

        $this->accepte($this->inviter($this->agent), $this->agent);

        $this->assertDatabaseHas('payout_lease_payment', ['payout_id' => $payout, 'lease_payment_id' => $loyer->id]);
        $this->assertDatabaseHas('payouts', ['id' => $payout, 'landlord_id' => $this->agent->id, 'net_amount' => 180_000]);
        $this->assertDatabaseCount('payout_clawbacks', 0);
        $this->assertTrue($bail->fresh()->held_by_agency);
    }

    /** Un agent suspendu a saisi pour l'agence comme un agent actif ; qui n'est pas du personnel n'a rien à marquer. */
    public function test_seul_un_membre_du_personnel_est_concerne(): void
    {
        $bien = $this->saisi($this->agent);
        $this->agent->agentProfiles()->update(['status' => 'suspended']);
        $this->accepte($this->inviter($this->agent), $this->agent);
        $this->assertTrue($bien->fresh()->held_by_agency);

        $client = User::factory()->create();
        $sien = Property::factory()->create(['agency_id' => $this->agency->id, 'user_id' => $client->id]);
        $this->accepte($this->inviter($client), $client);
        $this->assertFalse($sien->fresh()->held_by_agency);
        $this->assertSame(1, OwnerProfile::query()->where('user_id', $client->id)->count());
    }
}
