<?php

namespace Tests\Feature\Api\Admin;

use App\Models\Agency;
use App\Models\AgencyUpgradeRequest;
use App\Models\Booking;
use App\Models\BookingPayment;
use App\Models\Enums\AgencyUpgradeRequestStatus;
use App\Models\Enums\KycDossierStatus;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\PaymentStatus;
use App\Models\Enums\PlatformProfileLevel;
use App\Models\Enums\PropertyStatus;
use App\Models\KycDossier;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\Plan;
use App\Models\Profiles\AgentProfile;
use App\Models\Property;
use App\Models\PropertyReport;
use App\Models\User;
use App\Services\Dashboard\CollectedPayments;
use App\Support\Masking;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\Support\OperateursPlateforme;
use Tests\TestCase;

class AgencyDetailTest extends TestCase
{
    use OperateursPlateforme;
    use RefreshDatabase;

    public function test_super_admin_can_view_agency_detail(): void
    {
        $this->actingAsRole('super_admin');
        $agency = Agency::factory()->create(['name' => 'Dakar Immo']);

        $this->getJson("/api/admin/agencies/{$agency->id}?fields[agencies]=id,name,slug,status,email")
            ->assertOk()
            ->assertJsonPath('data.id', $agency->id)
            ->assertJsonPath('data.name', 'Dakar Immo')
            ->assertJsonMissingPath('data.settings');
    }

    public function test_health_payload_counts_agency_activity(): void
    {
        $this->actingAsRole('super_admin');
        $agency = Agency::factory()->create();
        $otherAgency = Agency::factory()->create();

        $active = Property::factory()->create([
            'agency_id' => $agency->id,
            'status' => PropertyStatus::Available,
        ]);
        Property::factory()->create([
            'agency_id' => $agency->id,
            'status' => PropertyStatus::PendingReview,
            'published_at' => null,
        ]);
        Property::factory()->create([
            'agency_id' => $otherAgency->id,
            'status' => PropertyStatus::Available,
        ]);

        $booking = Booking::factory()->create([
            'agency_id' => $agency->id,
            'property_id' => $active->id,
        ]);
        BookingPayment::factory()->create([
            'booking_id' => $booking->id,
            'status' => PaymentStatus::Paid,
            'amount' => 125000,
            'paid_at' => now()->subDays(3),
        ]);

        $lease = Lease::factory()->create([
            'agency_id' => $agency->id,
            'property_id' => $active->id,
        ]);
        LeasePayment::factory()->create([
            'lease_id' => $lease->id,
            'status' => PaymentStatus::Paid,
            'amount' => 75000,
            'paid_at' => now()->subDays(2),
        ]);
        LeasePayment::factory()->create([
            'lease_id' => $lease->id,
            'status' => PaymentStatus::Paid,
            'amount' => 99999,
            'paid_at' => now()->subDays(45),
        ]);

        PropertyReport::query()->create([
            'property_id' => $active->id,
            'reason' => 'fraud',
            'details' => 'Suspicious listing',
        ]);

        $this->getJson("/api/admin/agencies/{$agency->id}/health")
            ->assertOk()
            ->assertJsonPath('data.active_properties', 1)
            ->assertJsonPath('data.properties_in_moderation', 1)
            ->assertJsonPath('data.transactions_30d', 2)
            ->assertJsonPath('data.revenue_30d', 200000)
            ->assertJsonPath('data.open_complaints', 1)
            ->assertJsonStructure(['data' => ['last_platform_payment_at']]);
    }

    /**
     * P223.01 (TCK-2171) — « Plaintes ouvertes » comptait le signalement d'un bien supprimé, que la
     * file de modération écarte (`whereNull('p.deleted_at')`) et que personne ne peut donc clore.
     */
    public function test_open_complaints_skip_reports_of_a_deleted_property(): void
    {
        $this->actingAsRole('super_admin');
        $agency = Agency::factory()->create();
        $live = Property::factory()->create(['agency_id' => $agency->id]);
        $deleted = Property::factory()->create(['agency_id' => $agency->id]);
        foreach ([$live, $deleted] as $property) {
            PropertyReport::query()->create([
                'property_id' => $property->id,
                'reason' => 'fraud',
                'details' => 'Annonce douteuse',
            ]);
        }

        $deleted->delete();

        $this->getJson("/api/admin/agencies/{$agency->id}/health")
            ->assertOk()
            ->assertJsonPath('data.open_complaints', 1);
        $this->getJson('/api/admin/moderation?filter[agency_id]='.$agency->id)
            ->assertOk()
            ->assertJsonPath('meta.counts.property', 1);
    }

    public function test_team_and_properties_are_paginated(): void
    {
        $this->actingAsRole('super_admin');
        $agency = Agency::factory()->create();
        $user = User::factory()->create(['first_name' => 'Awa', 'last_name' => 'Diallo']);
        AgentProfile::factory()->create(['agency_id' => $agency->id, 'user_id' => $user->id]);
        Property::factory()->create(['agency_id' => $agency->id, 'title' => 'Villa Almadies']);

        // TCK-278 — `include=roles` était un alias spatie ; les rôles sont
        // désormais dérivés des profils polymorphes et déjà inclus dans la
        // réponse via `$user->profileTypes()` côté controller.
        $this->getJson("/api/admin/agencies/{$agency->id}/team?fields[users]=id,first_name,last_name,email,status&per_page=10")
            ->assertOk()
            ->assertJsonPath('data.0.full_name', 'Awa Diallo')
            ->assertJsonStructure(['meta' => ['total', 'current_page', 'last_page', 'per_page']]);

        $this->getJson("/api/admin/agencies/{$agency->id}/properties?fields[properties]=id,agency_id,reference_number,title,slug,type,contract_type,status,visibility,price,currency,published_at,created_at&include=address,agency&per_page=10")
            ->assertOk()
            ->assertJsonPath('data.0.title', 'Villa Almadies')
            ->assertJsonStructure(['meta' => ['total', 'current_page', 'last_page', 'per_page']]);
    }

    /**
     * TCK-3084 — la colonne « Double authentification » de l'équipe : `two_factor_enabled` sort juste MÊME sous le
     * `fields[users]` du front, qui ne peut pas le nommer (il n'est pas un champ de requête).
     */
    public function test_l_equipe_dit_la_double_authentification_sous_fields(): void
    {
        $this->actingAsRole('super_admin');
        $agency = Agency::factory()->create();
        $avec = User::factory()->create(['first_name' => 'Awa', 'two_factor_enabled' => true]);
        $sans = User::factory()->create(['first_name' => 'Binta', 'two_factor_enabled' => false]);
        AgentProfile::factory()->create(['agency_id' => $agency->id, 'user_id' => $avec->id]);
        AgentProfile::factory()->create(['agency_id' => $agency->id, 'user_id' => $sans->id]);

        $lignes = collect($this->getJson("/api/admin/agencies/{$agency->id}/team?fields[users]=id,first_name,last_name,email,status,last_login_at&per_page=10")
            ->assertOk()
            ->json('data'))->keyBy('id');

        $this->assertTrue($lignes[$avec->id]['two_factor_enabled']);
        $this->assertFalse($lignes[$sans->id]['two_factor_enabled']);
    }

    /**
     * P192.02 (TCK-1876) — l'onglet « Biens » de la fiche d'agence liste aussi les biens en revue
     * et refusés. TCK-351 : l'API n'émet plus `status_label` — le front rend le CODE par
     * `property.status` de next-intl, qui porte `pending_review` et `rejected` ; c'est donc le code
     * qui doit sortir, dans toutes les locales.
     */
    public function test_un_bien_en_revue_ou_refuse_sort_avec_son_code_de_statut(): void
    {
        $this->actingAsRole('super_admin');
        $agency = Agency::factory()->create();
        Property::factory()->create(['agency_id' => $agency->id, 'status' => PropertyStatus::PendingReview]);
        Property::factory()->create(['agency_id' => $agency->id, 'status' => PropertyStatus::Rejected]);

        foreach (['fr', 'en'] as $locale) {
            $lignes = $this->withHeader('Accept-Language', $locale)
                ->getJson("/api/admin/agencies/{$agency->id}/properties?fields[properties]=id,status&per_page=10")
                ->assertOk()
                ->json('data', []);

            $this->assertEqualsCanonicalizing(['pending_review', 'rejected'], array_column($lignes, 'status'), "Accept-Language: {$locale}");
            foreach ($lignes as $ligne) {
                $this->assertArrayNotHasKey('status_label', $ligne);
            }
        }
    }

    /**
     * P198.02 (TCK-2032) — le « revenu 30 jours » de la santé d'agence est l'*Encaissé* d'ADR-0057 § 2
     * ({@see CollectedPayments}) : ni dépôt de garantie, ni restitution, les
     * réservations nettes de remboursement, aucune ligne supprimée. `transactions_30d` suit le même
     * périmètre, et les comptes de biens et le dernier paiement écartent les lignes supprimées.
     */
    public function test_p198_02_revenu_30_jours_suit_la_regle_de_l_encaisse(): void
    {
        $this->travelTo(now()->startOfSecond());
        $this->actingAsRole('super_admin');
        $agency = Agency::factory()->create();

        $active = Property::factory()->create(['agency_id' => $agency->id, 'status' => PropertyStatus::Available]);
        Property::factory()->create(['agency_id' => $agency->id, 'status' => PropertyStatus::Available])->delete();
        Property::factory()->create([
            'agency_id' => $agency->id,
            'status' => PropertyStatus::PendingReview,
            'published_at' => null,
        ])->delete();

        $lease = Lease::factory()->create(['agency_id' => $agency->id, 'property_id' => $active->id]);
        $paye = fn (array $attrs) => LeasePayment::factory()->create($attrs + [
            'lease_id' => $lease->id,
            'status' => PaymentStatus::Paid,
            'paid_at' => now()->subDays(2),
        ]);
        $paye(['payment_type' => LeasePaymentType::Rent, 'amount' => 75000]);
        $paye(['payment_type' => LeasePaymentType::Deposit, 'amount' => 150000]);
        $paye(['payment_type' => LeasePaymentType::DepositRefund, 'amount' => 150000]);
        $paye(['payment_type' => LeasePaymentType::Rent, 'amount' => 60000])->delete();

        $leaseSupprime = Lease::factory()->create(['agency_id' => $agency->id, 'property_id' => $active->id]);
        LeasePayment::factory()->create([
            'lease_id' => $leaseSupprime->id,
            'payment_type' => LeasePaymentType::Rent,
            'status' => PaymentStatus::Paid,
            'amount' => 40000,
            'paid_at' => now()->subDay(),
        ]);
        $leaseSupprime->delete();

        $booking = Booking::factory()->create(['agency_id' => $agency->id, 'property_id' => $active->id]);
        BookingPayment::factory()->create([
            'booking_id' => $booking->id,
            'status' => PaymentStatus::Paid,
            'amount' => 125000,
            'refund_amount' => 25000,
            'paid_at' => now()->subDays(3),
        ]);
        BookingPayment::factory()->create([
            'booking_id' => $booking->id,
            'status' => PaymentStatus::Paid,
            'amount' => 30000,
            'paid_at' => now()->subHours(2),
        ])->delete();

        $this->getJson("/api/admin/agencies/{$agency->id}/health")
            ->assertOk()
            ->assertJsonPath('data.active_properties', 1)
            ->assertJsonPath('data.properties_in_moderation', 0)
            ->assertJsonPath('data.transactions_30d', 2)
            ->assertJsonPath('data.revenue_30d', 175000)
            ->assertJsonPath('data.last_platform_payment_at', $this->instantAttendu(now()->subDays(2)));

        // TCK-3080 — la colonne de la liste lit la MÊME fonction que la tuile (cautions, restitution et lignes
        // supprimées écartées des deux côtés), en chaîne décimale.
        $this->getJson("/api/admin/agencies?filter[search]={$agency->slug}")
            ->assertOk()
            ->assertJsonPath('data.0.id', $agency->id)
            ->assertJsonPath('data.0.revenue_30d', '175000.00');
    }

    /**
     * TCK-3080 (AC4) — la fiche par niveau : le `viewer` ne reçoit ni `primary_admin` ni `legal.ninea` (clés absentes),
     * ni l'argent (403), et ses `pending_decisions` sont vides même quand un KYC est soumis ; le `super_admin` reçoit
     * `kyc_submitted` et `upgrade_pending`, le NINEA en clair et le téléphone de l'administrateur principal.
     */
    public function test_la_fiche_dit_les_decisions_a_prendre_selon_le_niveau(): void
    {
        $admin = User::factory()->create(['phone' => '+221771234567']);
        $agency = Agency::factory()->create(['is_verified' => false, 'primary_admin_id' => $admin->id, 'ninea' => '009876543', 'rccm' => 'SN-DKR-1', 'legal_name' => 'Dakar Immo SARL']);
        $dossier = KycDossier::query()->create([
            'subject_type' => Agency::class, 'subject_id' => $agency->id,
            'status' => KycDossierStatus::Submitted, 'submitted_at' => now()->subDays(3),
        ]);
        $passage = AgencyUpgradeRequest::factory()->create([
            'agency_id' => $agency->id, 'status' => AgencyUpgradeRequestStatus::Pending, 'submitted_at' => now()->subDay(),
        ]);

        $this->agirEnOperateur(PlatformProfileLevel::Viewer);
        $this->getJson("/api/admin/agencies/{$agency->id}")
            ->assertOk()
            ->assertJsonPath('data.primary_admin', null)
            ->assertJsonPath('data.pending_decisions', [])
            ->assertJsonPath('data.kyc', ['state' => 'not_verified', 'expires_at' => null])
            ->assertJsonPath('data.legal.ninea_masked', Masking::tail('009876543'))
            ->assertJsonMissingPath('data.legal.ninea');
        $this->getJson("/api/admin/agencies/{$agency->id}/money")->assertForbidden();

        $this->agirEnOperateur(PlatformProfileLevel::Support);
        $this->getJson("/api/admin/agencies/{$agency->id}")
            ->assertJsonPath('data.primary_admin.phone', '+221771234567')
            ->assertJsonPath('data.pending_decisions', [])
            ->assertJsonMissingPath('data.legal.ninea');
        $this->getJson("/api/admin/agencies/{$agency->id}/money")->assertForbidden();

        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);
        $reponse = $this->getJson("/api/admin/agencies/{$agency->id}")
            ->assertOk()
            ->assertJsonPath('data.legal.ninea', '009876543')
            ->assertJsonPath('data.kyc.state', 'submitted')
            ->assertJsonPath('data.kyc.dossier_id', $dossier->id);
        $this->assertSame(
            [['kyc_submitted', 'kyc_dossier', $dossier->id], ['upgrade_pending', 'agency_upgrade_request', $passage->id]],
            array_map(fn (array $d): array => [$d['kind'], $d['target']['type'], $d['target']['id']], $reponse->json('data.pending_decisions')),
        );

        $this->getJson("/api/admin/agencies/{$agency->id}/money")
            ->assertOk()
            ->assertJsonPath('data.payments_30d', ['count' => 0, 'amount' => '0.00'])
            ->assertJsonPath('data.payouts.pending_amount', '0.00')
            ->assertJsonPath('data.credits_balance', 0)
            ->assertJsonPath('data.active_boosts', 0);
    }

    /**
     * TCK-3080 (AC5, AC10) — la frise d'une agence suspendue puis rétablie : inscription, KYC vérifié, suspension (avec
     * son motif), levée, dans l'ordre, avec les NOMS des auteurs ; aucun événement hors liste blanche. Le `viewer` et le
     * `support` la lisent sans `causer` (clé absente) et sans `kyc_rejected`.
     */
    public function test_la_frise_de_l_agence(): void
    {
        $this->travelTo(now()->subDays(5)->startOfSecond());
        $gerante = User::factory()->create(['first_name' => 'Awa', 'last_name' => 'Ndiaye']);
        $agency = Agency::factory()->create();
        activity('Agency')->performedOn($agency)->causedBy($gerante)->event('agency_self_opened')->log('agency_self_opened');
        $dossier = KycDossier::query()->create(['subject_type' => Agency::class, 'subject_id' => $agency->id, 'status' => KycDossierStatus::Verified]);
        $operatrice = $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);
        $operatrice->forceFill(['first_name' => 'Pape', 'last_name' => 'Diop'])->save();

        $this->travel(1)->days();
        activity('KYC')->performedOn($dossier)->causedBy($operatrice)->event('kyc_rejected')->withProperties(['reason' => 'NINEA illisible'])->log('x');
        $this->travel(1)->hours();
        activity('KYC')->performedOn($dossier)->causedBy($operatrice)->event('kyc_verified')->log('x');
        // Hors liste blanche : n'apparaît pas.
        activity('Agency')->performedOn($agency)->causedBy($gerante)->event('agency_payout_threshold_changed')->withProperties(['iban' => 'secret'])->log('x');
        $this->travel(1)->days();
        $this->postJson("/api/admin/agencies/{$agency->id}/suspend", ['reason' => 'Plaintes répétées.'])->assertOk();
        $this->travel(1)->days();
        $this->postJson("/api/admin/agencies/{$agency->id}/reinstate", ['reason' => 'Enquête close.'])->assertOk();

        $frise = $this->getJson("/api/admin/agencies/{$agency->id}/history")->assertOk()->json('data');
        $this->assertSame(
            ['agency_self_opened', 'kyc_rejected', 'kyc_verified', 'super_admin_agency_suspended', 'super_admin_agency_reinstated'],
            array_column($frise, 'event'),
        );
        $this->assertSame(['Awa Ndiaye', 'Pape Diop', 'Pape Diop', 'Pape Diop', 'Pape Diop'], array_map(fn ($l) => $l['causer']['name'], $frise));
        $this->assertSame(['reason' => 'Plaintes répétées.'], $frise[3]['detail']);
        $this->assertSame([], $frise[2]['detail']);

        foreach ([PlatformProfileLevel::Viewer, PlatformProfileLevel::Support] as $niveau) {
            $this->agirEnOperateur($niveau);
            $reponse = $this->getJson("/api/admin/agencies/{$agency->id}/history")->assertOk();
            $this->assertSame(
                ['agency_self_opened', 'kyc_verified', 'super_admin_agency_suspended', 'super_admin_agency_reinstated'],
                array_column($reponse->json('data'), 'event'),
            );
            $reponse->assertJsonMissingPath('data.0.causer')->assertJsonPath('data.2.detail.reason', 'Plaintes répétées.');
        }
    }

    /** TCK-3080 — l'équipe dit le second facteur de chaque membre ; `roles` est déjà une liste de codes. */
    public function test_l_equipe_dit_le_second_facteur(): void
    {
        $this->actingAsRole('super_admin');
        $agency = Agency::factory()->create();
        $membre = User::factory()->create(['two_factor_enabled' => true]);
        AgentProfile::factory()->create(['user_id' => $membre->id, 'agency_id' => $agency->id]);

        $ligne = collect($this->getJson("/api/admin/agencies/{$agency->id}/team")->assertOk()->json('data'))->firstWhere('id', $membre->id);
        $this->assertTrue($ligne['two_factor_enabled']);
        $this->assertIsList($ligne['roles']);
    }

    private function instantAttendu(Carbon $instant): string
    {
        return $instant->copy()->utc()->format(DATE_ATOM);
    }

    /**
     * TCK-3080 (AC9) — les gestes de la famille réservés au `super_admin` : 403 pour `viewer` et `support`.
     */
    public function test_les_gestes_reserves_refusent_viewer_et_support(): void
    {
        $agence = Agency::factory()->create();
        $dossier = KycDossier::query()->create(['subject_type' => Agency::class, 'subject_id' => $agence->id, 'status' => KycDossierStatus::Verified, 'expires_at' => now()->addDays(10), 'metadata' => []]);
        $demande = AgencyUpgradeRequest::factory()->pending()->create(['agency_id' => $agence->id]);
        $plan = Plan::query()->create(['code' => 'apercu-ac9', 'label' => 'Aperçu', 'monthly_price_xof' => 1000, 'platform_fee_pct' => 3, 'trial_days' => 0, 'limits' => [], 'is_active' => true, 'sort_order' => 99]);

        foreach ([PlatformProfileLevel::Viewer, PlatformProfileLevel::Support] as $niveau) {
            $this->agirEnOperateur($niveau);
            $this->postJson("/api/admin/kyc/{$dossier->id}/remind")->assertForbidden();
            $this->postJson("/api/admin/agency-upgrade-requests/{$demande->id}/remind-kyc")->assertForbidden();
            $this->getJson("/api/admin/agencies/{$agence->id}/subscription/preview?plan_id={$plan->id}")->assertForbidden();
            $this->getJson("/api/admin/agencies/{$agence->id}/money")->assertForbidden();
        }
    }
}
