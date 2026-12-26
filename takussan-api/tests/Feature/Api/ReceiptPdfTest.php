<?php

namespace Tests\Feature\Api;

use App\Models\Agency;
use App\Models\Customer;
use App\Models\Enums\CollaboratorRole;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\PaymentStatus;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\Property;
use App\Models\PropertyCollaborator;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\View;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Support\LeaseDueFixture;
use Tests\TestCase;

/**
 * TCK-077 — receipt PDF endpoint.
 */
class ReceiptPdfTest extends TestCase
{
    use LeaseDueFixture;
    use RefreshDatabase;

    public function test_tenant_can_download_own_receipt(): void
    {
        $landlord = User::factory()->create();
        $property = Property::factory()->create(['user_id' => $landlord->id]);

        $tenantUser = User::factory()->create();
        $tenant = Customer::factory()->create(['user_id' => $tenantUser->id]);

        $lease = Lease::factory()->create([
            'landlord_id' => $landlord->id,
            'property_id' => $property->id,
            'tenant_id' => $tenant->id,
        ]);

        $payment = LeasePayment::factory()->paid()->create([
            'lease_id' => $lease->id,
            'payer_id' => $tenant->id,
            'amount' => 400_000,
        ]);

        Sanctum::actingAs($tenantUser);

        $response = $this->get("/api/leases/{$lease->id}/receipts/{$payment->id}/pdf");
        $response->assertOk();
        $response->assertHeader('Content-Type', 'application/pdf');

        $body = $response->getContent();
        $this->assertTrue(str_starts_with($body, '%PDF-'), 'Response must be a real PDF binary');
    }

    public function test_other_user_gets_403(): void
    {
        $landlord = User::factory()->create();
        $tenantUser = User::factory()->create();
        $tenant = Customer::factory()->create(['user_id' => $tenantUser->id]);
        $lease = Lease::factory()->create([
            'landlord_id' => $landlord->id,
            'tenant_id' => $tenant->id,
        ]);
        $payment = LeasePayment::factory()->create([
            'lease_id' => $lease->id,
            'payer_id' => $tenant->id,
        ]);

        // An unrelated user
        $stranger = User::factory()->create();
        Sanctum::actingAs($stranger);

        $this->get("/api/leases/{$lease->id}/receipts/{$payment->id}/pdf")
            ->assertForbidden();
    }

    /**
     * TCK-1154 (P86.04) — la quittance s'ouvre au collaborateur `agent` ou `manager` accepté qui est
     * encore personnel de l'agence du bail, comme `BookingStakeholders::collaboratorsOf`. Jusque-là,
     * ce test l'ouvrait à un compte sans aucun profil.
     *
     * TCK-3480 (P290.07) — depuis l'espace ouvert de cette agence, comme la fiche du bail. Un bail sans agence sur
     * un bien d'agence montre la branche collaborateur seule : celle du personnel ne le connaît pas.
     */
    public function test_accepted_collaborator_can_download_receipt(): void
    {
        [$lease, $payment, $agency] = $this->bailDAgencePaye();
        $collaborateur = User::factory()->create();
        $ici = AgentProfile::factory()->create(['user_id' => $collaborateur->id, 'agency_id' => $agency->id]);
        $ailleurs = AgentProfile::factory()->create(['user_id' => $collaborateur->id, 'agency_id' => Agency::factory()->create()->id]);
        PropertyCollaborator::create([
            'property_id' => $lease->property_id,
            'user_id' => $collaborateur->id,
            'role' => CollaboratorRole::Agent,
            'invited_at' => now()->subDay(),
            'accepted_at' => now(),
        ]);
        Sanctum::actingAs($collaborateur);
        $quittance = "/api/leases/{$lease->id}/receipts/{$payment->id}/pdf";

        foreach (['bail de l\'agence' => $agency->id, 'bail sans agence' => null] as $cas => $agenceDuBail) {
            $lease->update(['agency_id' => $agenceDuBail]);

            foreach ([[], ['X-Profile-Id' => "agent:{$ailleurs->id}"]] as $espace) {
                $this->assertSame(403, $this->get($quittance, $espace)->getStatusCode(), $cas);
                $this->assertSame(403, $this->getJson("/api/leases/{$lease->id}", $espace)->getStatusCode(), $cas);
            }

            $reponse = $this->get($quittance, ['X-Profile-Id' => "agent:{$ici->id}"])->assertOk();
            $this->assertStringStartsWith('%PDF-', (string) $reponse->getContent(), $cas);
        }
    }

    /**
     * TCK-1154 (P86.04) — un `viewer` accepté (bailleur de l'agence) ou un agent qui n'est plus du
     * personnel de l'agence ne télécharge pas la quittance d'un bail du bien.
     */
    public function test_accepted_collaborator_outside_the_staff_cannot_download_receipt(): void
    {
        [$lease, $payment, $agency] = $this->bailDAgencePaye();
        $viewer = User::factory()->create();
        OwnerProfile::factory()->create(['user_id' => $viewer->id, 'agency_id' => $agency->id]);
        $ancienAgent = User::factory()->create();

        foreach ([[$viewer, CollaboratorRole::Viewer], [$ancienAgent, CollaboratorRole::Agent]] as [$user, $role]) {
            PropertyCollaborator::create(['property_id' => $lease->property_id, 'user_id' => $user->id, 'role' => $role, 'accepted_at' => now()]);
            Sanctum::actingAs($user);
            $this->get("/api/leases/{$lease->id}/receipts/{$payment->id}/pdf")->assertForbidden();
        }
    }

    /** @return array{0: Lease, 1: LeasePayment, 2: Agency} */
    private function bailDAgencePaye(): array
    {
        $agency = Agency::factory()->create();
        $landlord = User::factory()->create();
        $property = Property::factory()->create(['user_id' => $landlord->id, 'agency_id' => $agency->id]);
        $tenant = Customer::factory()->create(['user_id' => User::factory()->create()->id, 'agency_id' => $agency->id]);
        $lease = Lease::factory()->create([
            'landlord_id' => $landlord->id,
            'property_id' => $property->id,
            'tenant_id' => $tenant->id,
            'agency_id' => $agency->id,
        ]);
        $payment = LeasePayment::factory()->paid()->create([
            'lease_id' => $lease->id,
            'payer_id' => $tenant->id,
            'amount' => 400_000,
        ]);

        return [$lease, $payment, $agency];
    }

    public function test_pending_collaborator_cannot_download_receipt(): void
    {
        $landlord = User::factory()->create();
        $property = Property::factory()->create(['user_id' => $landlord->id]);

        $tenantUser = User::factory()->create();
        $tenant = Customer::factory()->create(['user_id' => $tenantUser->id]);

        $lease = Lease::factory()->create([
            'landlord_id' => $landlord->id,
            'property_id' => $property->id,
            'tenant_id' => $tenant->id,
        ]);

        $payment = LeasePayment::factory()->create([
            'lease_id' => $lease->id,
            'payer_id' => $tenant->id,
        ]);

        $pendingUser = User::factory()->create();
        PropertyCollaborator::create([
            'property_id' => $property->id,
            'user_id' => $pendingUser->id,
            'role' => CollaboratorRole::Agent,
            'invited_at' => now(),
            'accepted_at' => null,
        ]);

        Sanctum::actingAs($pendingUser);

        $this->get("/api/leases/{$lease->id}/receipts/{$payment->id}/pdf")
            ->assertForbidden();
    }

    // ─── TCK-593 — pas de quittance pour un impayé, et la pénalité sur sa ligne ──────

    /** AC2 — une échéance `pending` n'a pas de quittance (422) ; la même, payée, en a une. */
    public function test_quittance_refusee_pour_une_echeance_impayee(): void
    {
        $ctx = $this->leaseDue(null, ['status' => PaymentStatus::Pending, 'late_fee_amount' => null, 'late_fee_applied_at' => null]);
        Sanctum::actingAs($ctx['tenant']);
        $url = "/api/leases/{$ctx['lease']->id}/receipts/{$ctx['payment']->id}/pdf";

        $this->getJson($url)
            ->assertStatus(422)
            ->assertJsonPath('code', 'lease_payment.receipt_unpaid');

        foreach ([PaymentStatus::Late, PaymentStatus::Failed, PaymentStatus::PartiallyPaid] as $open) {
            $ctx['payment']->forceFill(['status' => $open])->save();
            $this->getJson($url)->assertStatus(422);
        }

        $ctx['payment']->forceFill(['status' => PaymentStatus::Paid, 'paid_at' => now()])->save();
        $response = $this->get($url)->assertOk();
        $this->assertTrue(str_starts_with($response->getContent(), '%PDF-'));
    }

    /**
     * AC5 — loyer payé, pénalité non réglée : la quittance dit « restant due » et « 7 500 » sur la
     * ligne de pénalité, et le loyer acquitté vaut 150 000 — la pénalité ne s'y ajoute pas.
     */
    public function test_quittance_dit_la_penalite_restant_due(): void
    {
        $ctx = $this->leaseDue(null, ['status' => PaymentStatus::Paid, 'paid_at' => '2026-09-08 10:00:00']);

        $html = $this->renderedReceipt($ctx);

        $this->assertMatchesRegularExpression('/Pénalité de retard\s*<\/th>\s*<td[^>]*>\s*7 500[^<]*restant due, à régler auprès de l’agence/u', $html);
        $this->assertMatchesRegularExpression('/Loyer acquitté\s*<\/th>\s*<td[^>]*>\s*<strong>150 000/u', $html);
        $this->assertStringNotContainsString('157 500', $html);
        $this->assertStringNotContainsString('Total acquitté', $html);
        $this->assertStringContainsString('Acquitté', $html);
        $this->assertStringContainsString('08/09/2026', $html);
        $this->assertStringNotContainsString('>paid<', $html);
    }

    /** AC6 — pénalité acquittée : « acquittée », et un total acquitté à part de 157 500. */
    public function test_quittance_dit_la_penalite_acquittee(): void
    {
        $ctx = $this->leaseDue(null, ['status' => PaymentStatus::Paid, 'paid_at' => now(), 'late_fee_paid_at' => now()]);

        $html = $this->renderedReceipt($ctx);

        $this->assertMatchesRegularExpression('/Pénalité de retard\s*<\/th>\s*<td[^>]*>\s*7 500[^<]*acquittée/u', $html);
        $this->assertStringNotContainsString('restant due', $html);
        $this->assertMatchesRegularExpression('/Total acquitté\s*<\/th>\s*<td[^>]*>\s*<strong>157 500/u', $html);
        $this->assertMatchesRegularExpression('/Loyer acquitté\s*<\/th>\s*<td[^>]*>\s*<strong>150 000/u', $html);
    }

    /**
     * P346.06 (TCK-4016 ; ADR-0039, amendement du 2026-10-24, point 7) — la part de pénalité rendue est remise : elle
     * se dit avec son montant, et le total acquitté ne la compte plus.
     */
    #[DataProvider('penalitesRemises')]
    public function test_quittance_dit_la_penalite_remise(int $rendu, string $penalite, string $total): void
    {
        $ctx = $this->leaseDue(null, ['status' => PaymentStatus::Paid, 'paid_at' => now(), 'late_fee_paid_at' => now()]);
        $ctx['payment']->forceFill(['late_fee_refund_amount' => $rendu])->save();

        $texte = preg_replace('/\s+/u', ' ', strip_tags($this->renderedReceipt($ctx)));

        $this->assertStringContainsString("Pénalité de retard {$penalite} Total acquitté {$total}", $texte);
    }

    /** @return array<string, array{0: int, 1: string, 2: string}> */
    public static function penalitesRemises(): array
    {
        return [
            'en entier' => [7_500, '7 500 F CFA — remise', '150 000 F CFA'],
            'en partie' => [3_000, '4 500 F CFA — acquittée 3 000 F CFA — remise', '154 500 F CFA'],
        ];
    }

    // ─── TCK-725 (P26.01) — un intitulé et une ligne de montant par type d'échéance ──────

    /**
     * @return array<string, array{0: LeasePaymentType, 1: string, 2: string, 3: string}>
     */
    public static function typesHorsLoyer(): array
    {
        return [
            'caution' => [LeasePaymentType::Deposit, 'Reçu de dépôt de garantie', 'Dépôt de garantie versé', 'du dépôt de garantie'],
            'pénalité' => [LeasePaymentType::Penalty, 'Reçu de pénalité', 'Pénalité acquittée', 'de la pénalité'],
            'charges' => [LeasePaymentType::Charges, 'Reçu de charges', 'Charges acquittées', 'des charges'],
            'régularisation' => [LeasePaymentType::Regularization, 'Reçu de régularisation de charges', 'Régularisation acquittée', 'de la régularisation de charges'],
        ];
    }

    /**
     * Une caution, une pénalité, des charges ou une régularisation payées : le reçu dit ce qui a été
     * payé, et rien du loyer. Avant, toutes sortaient en « Quittance de loyer — Loyer acquitté ».
     */
    #[DataProvider('typesHorsLoyer')]
    public function test_le_recu_hors_loyer_dit_ce_qui_a_ete_paye(LeasePaymentType $type, string $titre, string $ligne, string $objet): void
    {
        $ctx = $this->leaseDue(null, [
            'payment_type' => $type,
            'status' => PaymentStatus::Paid,
            'paid_at' => '2026-09-08 10:00:00',
            'late_fee_amount' => null,
            'late_fee_applied_at' => null,
        ]);

        $html = $this->renderedReceipt($ctx);

        $this->assertMatchesRegularExpression('/<h1>\s*'.preg_quote($titre, '/').'\s*<\/h1>/u', $html);
        $this->assertMatchesRegularExpression('/'.preg_quote($ligne, '/').'\s*<\/th>\s*<td[^>]*>\s*<strong>150 000/u', $html);
        $this->assertStringContainsString('Ce reçu atteste du règlement '.$objet.' au titre du bail.', $html);
        $this->assertStringNotContainsString('Quittance de loyer', $html);
        $this->assertStringNotContainsString('Loyer acquitté', $html);
        $this->assertStringNotContainsString('règlement du loyer', $html);
    }

    /** Le loyer garde sa quittance, mot pour mot. */
    public function test_le_loyer_garde_sa_quittance(): void
    {
        $ctx = $this->leaseDue(null, [
            'payment_type' => LeasePaymentType::Rent,
            'status' => PaymentStatus::Paid,
            'paid_at' => '2026-09-08 10:00:00',
            'late_fee_amount' => null,
            'late_fee_applied_at' => null,
        ]);

        $html = $this->renderedReceipt($ctx);

        $this->assertMatchesRegularExpression('/<h1>\s*Quittance de loyer\s*<\/h1>/u', $html);
        $this->assertMatchesRegularExpression('/Loyer acquitté\s*<\/th>\s*<td[^>]*>\s*<strong>150 000/u', $html);
        $this->assertStringContainsString('Cette quittance atteste du règlement du loyer pour la période indiquée.', $html);
        $this->assertStringNotContainsString('Reçu', $html);
    }

    /**
     * TCK-2794, AC3 — les montants de la quittance groupent leurs milliers par l'insécable U+00A0,
     * comme l'écran : sur le HTML BRUT du gabarit, sans aucune normalisation des espaces.
     */
    public function test_tck2794_la_quittance_groupe_ses_montants_par_l_insecable(): void
    {
        $ctx = $this->leaseDue(null, ['status' => PaymentStatus::Paid, 'paid_at' => now(), 'late_fee_paid_at' => now()]);

        $html = $this->renderedReceipt($ctx, brut: true);

        $this->assertStringContainsString("150\u{00A0}000\u{00A0}F CFA", $html);
        $this->assertStringContainsString("157\u{00A0}500\u{00A0}F CFA", $html);
        $this->assertStringContainsString("7\u{00A0}500\u{00A0}F CFA", $html);
        $this->assertStringNotContainsString("\u{202F}", $html);
        $this->assertStringNotContainsString('&#8239;', $html);
    }

    /**
     * Rend la quittance par la VRAIE route (le PDF est produit), et relit le HTML du gabarit à partir
     * des données que la route lui a passées : le texte d'un PDF compressé ne se lit pas.
     * Les espaces insécables du formatage monétaire sont ramenées à l'espace simple, sauf `$brut`.
     *
     * @param  array<string, mixed>  $ctx
     */
    private function renderedReceipt(array $ctx, bool $brut = false): string
    {
        $captured = null;
        View::composer('pdf.receipts.rent', function ($view) use (&$captured): void {
            $captured = $view->getData();
        });

        Sanctum::actingAs($ctx['tenant']);
        $this->get("/api/leases/{$ctx['lease']->id}/receipts/{$ctx['payment']->id}/pdf")->assertOk();
        $this->assertNotNull($captured, 'Le gabarit de quittance n\'a pas été rendu.');

        $html = view('pdf.receipts.rent', $captured)->render();
        if ($brut) {
            return $html;
        }

        return str_replace(["\u{202F}", "\u{00A0}", '&nbsp;', '&#160;', '&#8239;'], ' ', $html);
    }
}
