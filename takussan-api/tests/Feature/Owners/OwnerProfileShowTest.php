<?php

namespace Tests\Feature\Owners;

use App\Models\Address;
use App\Models\Agency;
use App\Models\Enums\Capability;
use App\Models\Enums\PayeeRole;
use App\Models\Enums\PaymentMethod;
use App\Models\Enums\PaymentStatus;
use App\Models\Enums\PayoutStatus;
use App\Models\Payout;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\User;
use App\Support\Masking;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Tests\ApiTestCase;
use Tests\Concerns\BuildsMoneyOut;
use Tests\Concerns\CreatesAgencyMembers;

/**
 * TCK-2640 — la fiche d'un bailleur du carnet (`GET /api/owners/{id}`) : à l'admin de l'agence
 * du profil et à qui y tient `owners.update` (404 hors de l'agence, 403 pour l'agent au rôle système et
 * une agence `individual`), et ses chiffres sont ceux du relevé servi (`/api/owner-statements`) pour la même période.
 */
class OwnerProfileShowTest extends ApiTestCase
{
    use BuildsMoneyOut;
    use CreatesAgencyMembers;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->travelTo('2026-09-20 10:00:00');
    }

    private function profileOf(User $landlord, Agency $agency): OwnerProfile
    {
        return OwnerProfile::query()->where('user_id', $landlord->id)->where('agency_id', $agency->id)->firstOrFail();
    }

    public function test_l_admin_lit_la_fiche_et_ses_chiffres_sont_ceux_du_releve(): void
    {
        $agency = $this->moneyAgency();
        $landlord = $this->landlordOf($agency);
        $lease = $this->leaseOf($agency, $landlord, 10);
        $this->septemberOf($lease);
        $profile = $this->profileOf($landlord, $agency);
        $profile->forceFill(['works_approval_threshold' => 75000])->save();
        Payout::factory()->create([
            'agency_id' => $agency->id, 'landlord_id' => $landlord->id, 'payee_role' => PayeeRole::Landlord,
            'status' => PayoutStatus::Completed, 'processed_at' => '2026-09-15 09:00:00', 'net_amount' => 50_000,
            'payment_method' => PaymentMethod::Wave,
        ]);

        $admin = $this->apiActingAsRole('agency_admin', ['agency' => $agency]);
        $data = $this->apiGet("/api/owners/{$profile->id}")->assertOk()->json('data');

        $this->assertSame($profile->id, $data['id']);
        $this->assertSame($landlord->id, $data['user_id']);
        $this->assertSame(1, $data['properties_count']);
        $this->assertSame(1, $data['occupied_properties_count']);
        $this->assertEquals(75000, $data['works_approval_threshold']);
        $this->assertEquals(8, $data['agency_commission_rate']);
        $this->assertEquals([10], $data['lease_commission_rates']);
        $this->assertSame('2026-09-15T09:00:00+00:00', $data['last_payout']['processed_at']);
        $this->assertEquals(50000, $data['last_payout']['net_amount']);
        $this->assertSame('wave', $data['last_payout']['payment_method']);

        // Les chiffres du mois : ceux que le bailleur lit sur son propre relevé.
        $this->assertSame('2026-09', $data['figures']['period']);
        $this->actingAs($landlord, 'sanctum');
        $totals = $this->getJson('/api/owner-statements?period=2026-09')->assertOk()->json('data.totals');
        $this->assertEquals($totals['gross'], $data['figures']['collected']);
        $this->assertEquals($totals['commission'], $data['figures']['commission']);
        $this->assertEquals($totals['net'], $data['figures']['net']);
        $this->assertEquals($totals['paid_out'], $data['figures']['paid_out']);
        $this->assertEquals($totals['remaining_to_pay'], $data['figures']['remaining_to_pay']);
        $this->assertEquals(198000 - 50000, $data['figures']['remaining_to_pay']);

        // Une autre période, demandée explicitement.
        $this->actingAs($admin, 'sanctum');
        $this->apiGet("/api/owners/{$profile->id}?period=2026-08")->assertOk()
            ->assertJsonPath('data.figures.period', '2026-08')
            ->assertJsonPath('data.figures.net', 0);
        $this->apiGet("/api/owners/{$profile->id}?period=août")->assertUnprocessable();
    }

    /** TCK-3865 (P333.03) — la fiche et le bailleur lisent le même jour de versement, d'où qu'il vienne. */
    public function test_la_fiche_et_le_bailleur_lisent_le_meme_jour_de_versement(): void
    {
        $agency = $this->moneyAgency();
        $landlord = $this->landlordOf($agency);
        $profile = $this->profileOf($landlord, $agency);
        $admin = $this->apiActingAsRole('agency_admin', ['agency' => $agency]);

        $lus = function () use ($profile, $landlord, $admin): array {
            $this->actingAs($admin, 'sanctum');
            $mandat = $this->apiGet("/api/owners/{$profile->id}")->assertOk()->json('data.mandate');
            $this->actingAs($landlord, 'sanctum');
            $meta = $this->getJson('/api/me/payout-methods')->assertOk()->json('meta');
            $this->assertSame([$meta['payout_day'], $meta['payout_day_source']], [$mandat['payout_rule']['day'], $mandat['payout_rule']['source']]);

            return [$mandat['payout_day'], $mandat['payout_rule']];
        };

        $this->assertSame([null, ['day' => null, 'source' => null]], $lus());

        $agency->forceFill(['settings' => ['payout_day' => 10] + ($agency->settings ?? [])])->save();
        $this->assertSame([null, ['day' => 10, 'source' => 'agency']], $lus(), 'la valeur propre du mandat reste vide');

        $profile->refresh()->forceFill(['payout_day' => 5])->save();
        $this->assertSame([5, ['day' => 5, 'source' => 'mandate']], $lus());
    }

    /**
     * TCK-3954 (P342.08) — la fiche dit si le geste d'accès offert (suspendre, réactiver) prend aussi l'accès à
     * l'équipe : elle suit ce que la suspension change réellement, avant comme après.
     */
    public function test_la_fiche_dit_que_la_suspension_prend_aussi_l_acces_a_l_equipe(): void
    {
        $agency = $this->moneyAgency();
        $seul = $this->profileOf($this->landlordOf($agency), $agency);
        $agentBailleur = $this->landlordOf($agency);
        AgentProfile::factory()->create(['user_id' => $agentBailleur->id, 'agency_id' => $agency->id]);
        $adminBailleur = $this->landlordOf($agency);
        AgencyAdminProfile::factory()->create(['user_id' => $adminBailleur->id, 'agency_id' => $agency->id]);
        // Agent d'une AUTRE agence : la suspension d'ici ne l'y touche pas.
        $agentAilleurs = $this->landlordOf($agency);
        AgentProfile::factory()->create(['user_id' => $agentAilleurs->id, 'agency_id' => Agency::factory()->create()->id]);

        $this->apiActingAsRole('agency_admin', ['agency' => $agency]);
        $lue = fn (OwnerProfile $p) => $this->apiGet("/api/owners/{$p->id}")->assertOk()->json('data.suspension_includes_staff_access');

        $this->assertFalse($lue($seul));
        $this->assertFalse($lue($this->profileOf($agentAilleurs, $agency)));

        foreach ([$agentBailleur, $adminBailleur] as $double) {
            $profil = $this->profileOf($double, $agency);
            $this->assertTrue($lue($profil), 'avant la suspension');
            $this->postJson("/api/agencies/{$agency->id}/team/{$double->id}/suspend")->assertOk()->assertJsonCount(2, 'data.profiles');
            $this->assertTrue($lue($profil), 'avant la réactivation');
        }

        // Bailleur bloqué, agent resté actif : réactiver ne rend que l'accès de bailleur.
        AgentProfile::query()->where('user_id', $agentBailleur->id)->update(['status' => 'active']);
        $this->assertFalse($lue($this->profileOf($agentBailleur, $agency)));
    }

    /** TCK-3867 (P333.04) — le lien vers le taux de l'agence n'est offert qu'à qui l'écrirait. */
    public function test_la_fiche_dit_qui_regle_la_commission_de_l_agence(): void
    {
        $agency = $this->moneyAgency();
        $agency->forceFill(['commission_rate' => null])->save();
        $profile = $this->profileOf($this->landlordOf($agency), $agency);

        $this->apiActingAsRole('agency_admin', ['agency' => $agency]);
        $this->apiGet("/api/owners/{$profile->id}")->assertOk()
            ->assertJsonPath('data.agency_commission_rate', null)
            ->assertJsonPath('data.can_edit_commission_rate', true);
        $this->patchJson("/api/agencies/{$agency->id}", ['commission_rate' => 0])->assertOk();
        $this->apiGet("/api/owners/{$profile->id}")->assertOk()->assertJsonPath('data.agency_commission_rate', 0);

        // Un admin dont le rôle a perdu `agency.update` lit la fiche, et n'écrit pas le taux.
        $this->actingAsApi($this->adminWithout($agency, Capability::AgencyUpdate));
        $this->patchJson("/api/agencies/{$agency->id}", ['commission_rate' => 8])->assertForbidden();
        $this->apiGet("/api/owners/{$profile->id}")->assertOk()->assertJsonPath('data.can_edit_commission_rate', false);
    }

    /**
     * TCK-2641 — la fiche porte les identifiants sensibles MASQUÉS, jamais leur valeur (ADR-0044) :
     * la valeur ne sort que par `/sensitive`, journalisé. Un identifiant absent rend `null`.
     */
    /**
     * TCK-2641 (AC7) — « Suspendre l'accès » de la fiche : après `POST …/team/{user}/suspend`, la
     * fiche relue (ce que la page serveur relit au `router.refresh()`) dit `blocked`, que le front
     * nomme « Suspendu » ; « Réactiver » la rend `active`.
     */
    public function test_la_fiche_relue_apres_la_suspension_dit_blocked_puis_active(): void
    {
        $agency = $this->moneyAgency();
        $landlord = $this->landlordOf($agency);
        $profile = $this->profileOf($landlord, $agency);

        $this->apiActingAsRole('agency_admin', ['agency' => $agency]);
        $this->assertSame('active', $this->apiGet("/api/owners/{$profile->id}")->assertOk()->json('data.status'));

        $this->postJson("/api/agencies/{$agency->id}/team/{$landlord->id}/suspend")->assertOk();
        $this->assertSame('blocked', $this->apiGet("/api/owners/{$profile->id}")->assertOk()->json('data.status'));

        $this->postJson("/api/agencies/{$agency->id}/team/{$landlord->id}/reactivate")->assertOk();
        $this->assertSame('active', $this->apiGet("/api/owners/{$profile->id}")->assertOk()->json('data.status'));
    }

    public function test_la_fiche_rend_les_identifiants_masques_jamais_la_valeur(): void
    {
        $agency = $this->moneyAgency();
        $landlord = $this->landlordOf($agency);
        $profile = $this->profileOf($landlord, $agency);
        $profile->forceFill(['rib' => 'SN08SN0100152000048500014471', 'tax_id' => '004567890 2G3', 'id_document_number' => null])->save();

        $this->apiActingAsRole('agency_admin', ['agency' => $agency]);
        $response = $this->apiGet("/api/owners/{$profile->id}")->assertOk();
        $data = $response->json('data');

        $this->assertSame(Masking::iban('SN08SN0100152000048500014471'), $data['rib_masked']);
        $this->assertSame(Masking::tail('004567890 2G3'), $data['tax_id_masked']);
        $this->assertNull($data['id_document_number_masked']);
        $this->assertStringNotContainsString('0100152000048500', $response->getContent());
        $this->assertStringNotContainsString('004567890', $response->getContent());
        foreach (['rib', 'tax_id', 'id_document_number'] as $clear) {
            $this->assertArrayNotHasKey($clear, $data);
        }
    }

    public function test_un_bailleur_d_une_autre_agence_rend_404(): void
    {
        $agency = $this->moneyAgency();
        $other = $this->moneyAgency();
        $profile = $this->profileOf($this->landlordOf($other), $other);

        $this->apiActingAsRole('agency_admin', ['agency' => $agency]);
        $this->apiGet("/api/owners/{$profile->id}")->assertNotFound();
        $this->apiGet('/api/owners/999999999')->assertNotFound();
    }

    public function test_l_agent_de_l_agence_rend_403(): void
    {
        $agency = $this->moneyAgency();
        $profile = $this->profileOf($this->landlordOf($agency), $agency);

        $this->apiActingAsRole('agent', ['agency' => $agency]);
        $this->apiGet("/api/owners/{$profile->id}")->assertForbidden();
        // L'autorisation précède la validation : un agent ne lit pas les règles du paramètre.
        $this->apiGet("/api/owners/{$profile->id}?period=août")->assertForbidden();
    }

    /**
     * TCK-3505 (P291.04 ; ADR-0031, amendement du 2026-12-24) — qui tient `owners.update` ouvre la fiche qu'il règle ;
     * les identifiants en clair et le départ restent à l'administrateur.
     */
    public function test_l_agent_qui_tient_owners_update_lit_la_fiche_qu_il_regle(): void
    {
        $agency = $this->moneyAgency();
        $profile = $this->profileOf($this->landlordOf($agency), $agency);
        $profile->forceFill(['rib' => 'SN08SN0100152000048500014471'])->save();
        $foreign = OwnerProfile::factory()->create();
        $this->actingAsApi($this->agentWith($agency, Capability::OwnersUpdate));

        $fiche = $this->getJson("/api/owners/{$profile->id}")->assertOk();
        $this->assertSame(Masking::iban('SN08SN0100152000048500014471'), $fiche->json('data.rib_masked'));
        $this->assertStringNotContainsString('0100152000048500', $fiche->getContent());
        $this->patchJson("/api/owners/{$profile->id}", ['works_approval_threshold' => 90000])
            ->assertOk()->assertJsonPath('data.works_approval_threshold', 90000);

        $this->getJson("/api/owners/{$profile->id}/sensitive")->assertForbidden();
        $this->getJson("/api/owners/{$profile->id}/departure")->assertForbidden();
        $this->deleteJson("/api/owners/{$profile->id}")->assertForbidden();
        $this->getJson("/api/owners/{$foreign->id}")->assertNotFound();
    }

    public function test_une_agence_individuelle_rend_403(): void
    {
        $agency = $this->moneyAgency(['kind' => 'individual']);
        $profile = OwnerProfile::factory()->create(['agency_id' => $agency->id]);

        $this->apiActingAsRole('agency_admin', ['agency' => $agency]);
        $this->apiGet("/api/owners/{$profile->id}")->assertForbidden();
    }

    /**
     * Un bailleur n'est pas du personnel de l'agence (ADR-0031) : ni sa propre fiche du carnet ni
     * celle d'un autre bailleur n'existent pour lui — 404, il ne sonde pas les ids.
     */
    public function test_un_bailleur_de_l_agence_ne_lit_aucune_fiche_du_carnet(): void
    {
        $agency = $this->moneyAgency();
        $landlord = $this->landlordOf($agency);
        $other = $this->profileOf($this->landlordOf($agency), $agency);

        $this->actingAs($landlord, 'sanctum');
        $this->getJson("/api/owners/{$this->profileOf($landlord, $agency)->id}")->assertNotFound();
        $this->getJson("/api/owners/{$other->id}")->assertNotFound();
    }

    public function test_un_brouillon_d_invitation_n_a_pas_de_chiffres(): void
    {
        $agency = $this->moneyAgency();
        $draft = OwnerProfile::factory()->draft()->create(['agency_id' => $agency->id]);

        $this->apiActingAsRole('agency_admin', ['agency' => $agency]);
        $data = $this->apiGet("/api/owners/{$draft->id}")->assertOk()->json('data');

        $this->assertNull($data['user_id']);
        $this->assertNull($data['figures']);
        $this->assertSame(0, $data['properties_count']);
        $this->assertSame($draft->metadata['first_name'], $data['contact']['first_name']);
    }

    // TCK-2909 (AC3) — encaissements du mois et adresse du compte (TCK-3017 : ex-OwnerDetailCollectionsCountTest).

    public function test_neuf_loyers_encaisses_dans_le_mois_font_neuf_encaissements(): void
    {
        Notification::fake();
        $this->travelTo('2026-09-20 10:00:00');
        $agency = $this->moneyAgency();
        $landlord = $this->landlordOf($agency);
        foreach (range(1, 3) as $i) {
            $lease = $this->leaseOf($agency, $landlord);
            foreach (range(1, 3) as $j) {
                $this->leasePayment($lease, 100_000, paidAt: "2026-09-0{$j} 10:00:00");
            }
        }
        $other = $this->leaseOf($agency, $landlord);
        $this->leasePayment($other, 100_000, status: PaymentStatus::Pending);
        $this->leasePayment($other, 100_000, paidAt: '2026-08-10 10:00:00');
        $this->leasePayment($this->leaseOf($agency, $this->landlordOf($agency)), 100_000);
        Address::query()->create([
            'addressable_type' => $landlord->getMorphClass(), 'addressable_id' => $landlord->id,
            'street' => 'Rue 10', 'neighborhood' => 'Point E', 'city' => 'Dakar', 'country' => 'SN',
        ]);
        $profile = OwnerProfile::query()->where('user_id', $landlord->id)->where('agency_id', $agency->id)->firstOrFail();

        $this->apiActingAsRole('agency_admin', ['agency' => $agency]);
        $data = $this->apiGet("/api/owners/{$profile->id}")->assertOk()->json('data');

        $this->assertSame(9, $data['figures']['collections_count']);
        $this->assertEquals(900_000, $data['figures']['collected']);
        $this->assertSame('Rue 10, Point E, Dakar, SN', $data['contact']['address']);

        // Un autre mois : son propre compte.
        $this->assertSame(1, $this->apiGet("/api/owners/{$profile->id}?period=2026-08")->json('data.figures.collections_count'));
    }

    public function test_sans_adresse_ni_encaissement(): void
    {
        $agency = $this->moneyAgency();
        $profile = OwnerProfile::query()->where('user_id', $this->landlordOf($agency)->id)->firstOrFail();

        $this->apiActingAsRole('agency_admin', ['agency' => $agency]);
        $data = $this->apiGet("/api/owners/{$profile->id}")->assertOk()->json('data');

        $this->assertSame(0, $data['figures']['collections_count']);
        $this->assertNull($data['contact']['address']);
        $this->assertNull($data['mandate_document']);
        $this->assertSame(['starts_on' => null, 'ends_on' => null, 'payout_method' => null, 'payout_day' => null, 'payout_rule' => ['day' => null, 'source' => null], 'referent' => null], $data['mandate']);
    }
}
