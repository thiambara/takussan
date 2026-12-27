<?php

namespace Tests\Feature\Account;

use App\Models\Agency;
use App\Models\Customer;
use App\Models\Enums\AgencyKind;
use App\Models\Enums\AgencyStatus;
use App\Models\Enums\InvoiceStatus;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\PaymentStatus;
use App\Models\Invoice;
use App\Models\LeasePayment;
use App\Models\User;
use App\Services\Account\AccountDeletionService;
use App\Services\Account\NaturesDesObligations;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\ApiTestCase;
use Tests\Concerns\BuildsMoneyOut;
use Tests\Support\FabriqueDemandesEtVisites;

/**
 * P352.05 et P352.06 (ADR-0048, amendement du 2026-12-26 « une somme payée deux fois ») — ce que l'agence qui ferme doit rendre à un
 * payeur retient la demande ; ce qui est dû au titulaire du compte lui est annoncé, sans le retenir.
 */
class DoublonsEtEffacementTest extends ApiTestCase
{
    use BuildsMoneyOut;
    use FabriqueDemandesEtVisites;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
    }

    /** @param  array<string, mixed>  $en */
    private static function doublon(array $en = []): array
    {
        return ['gateway_duplicate_payment' => [['transaction_id' => 'cs_352', 'amount' => 150_000, 'currency' => 'XOF', 'at' => '2026-12-01T10:00:00+00:00', 'integration_id' => null, 'by_platform' => false, ...$en]]];
    }

    /** @return array{0: Agency, 1: User} */
    private function agenceDUnSeul(AgencyKind $kind = AgencyKind::Standard): array
    {
        $agence = $this->moneyAgency(['kind' => $kind, 'status' => AgencyStatus::Active]);
        $admin = $this->personnel($agence, 'agency_admin');
        $agence->forceFill(['primary_admin_id' => $admin->id])->save();

        return [$agence, $admin];
    }

    /** L'échéance remboursée d'un bail fini, qui porte un doublon : rien d'autre n'y est dû. */
    private function echeance(Agency $agence, User $bailleur, Customer $locataire, array $metadata): LeasePayment
    {
        $bail = $this->leaseOf($agence, $bailleur);
        $bail->forceFill(['status' => LeaseStatus::Terminated, 'tenant_id' => $locataire->id, 'reference_number' => 'BAIL-352', 'currency' => 'XOF'])->save();
        $echeance = $this->leasePayment($bail, 150_000, status: PaymentStatus::Pending);
        $echeance->forceFill(['payer_id' => $locataire->id, 'currency' => 'XOF', 'status' => PaymentStatus::Cancelled, 'metadata' => $metadata])->save();

        return $echeance;
    }

    /** @return list<array<string, mixed>> */
    private function obligations(User $user, bool $parLaPlateforme = false): array
    {
        app()->setLocale('fr');

        return app(AccountDeletionService::class)->collectOpenObligations($user->fresh(), $parLaPlateforme);
    }

    /** @return iterable<string, array{AgencyKind}> */
    public static function natures(): iterable
    {
        yield 'agence' => [AgencyKind::Standard];
        yield 'espace individuel' => [AgencyKind::Individual];
    }

    #[DataProvider('natures')]
    public function test_le_doublon_encaisse_par_l_agence_qui_ferme_retient_et_nomme_le_payeur(AgencyKind $kind): void
    {
        [$agence, $admin] = $this->agenceDUnSeul($kind);
        $echeance = $this->echeance($agence, $admin, $this->ficheClient($agence, $this->client(), ['first_name' => 'Awa', 'last_name' => 'Ndoye']), self::doublon(['refunded_amount' => 50_000]));

        foreach ([false, true] as $parLaPlateforme) {
            $obligations = $this->obligations($admin, $parLaPlateforme);
            $this->assertSame([['duplicate_refund_due', $echeance->id]], array_map(fn (array $o): array => [$o['type'], $o['id']], $obligations));
            $this->assertStringContainsString('Awa Ndoye', $obligations[0]['label']);
            $this->assertStringContainsString('100 000', preg_replace('/[\x{00A0}\x{202F}]/u', ' ', $obligations[0]['label']));
        }
        $this->assertSame(['payment'], NaturesDesObligations::de($obligations));
        $this->assertSame('refund_duplicate', app(AccountDeletionService::class)->obligationsPourLaConsole($admin->fresh())[0]['gesture']);

        // Rendu, il ne retient plus.
        $echeance->forceFill(['metadata' => self::doublon(['refunded_at' => '2026-12-20T10:00:00+00:00'])])->save();
        $this->assertSame([], $this->obligations($admin));
    }

    public function test_un_doublon_de_la_plateforme_ou_une_agence_qui_reste_ouverte_ne_retient_pas(): void
    {
        [$agence, $admin] = $this->agenceDUnSeul();
        $echeance = $this->echeance($agence, $admin, $this->ficheClient($agence, $this->client()), self::doublon(['by_platform' => true]));
        $this->assertSame([], $this->obligations($admin));

        $echeance->forceFill(['metadata' => self::doublon()])->save();
        $this->assertCount(1, $this->obligations($admin));
        $this->personnel($agence, 'agency_admin');
        $this->assertSame([], $this->obligations($admin));
    }

    public function test_les_sommes_dues_au_compte_lui_sont_annoncees_sans_dire_qui_doit(): void
    {
        [$agence, $admin] = $this->agenceDUnSeul();
        $payeur = $this->client();
        $fiche = $this->ficheClient($agence, $payeur);
        $echeance = $this->echeance($agence, $admin, $fiche, self::doublon());
        $this->leasePayment($echeance->lease, 300_000, LeasePaymentType::Deposit)->forceFill(['payer_id' => $fiche->id])->save();
        $echeance->lease->forceFill(['deposit_amount' => 300_000])->save();
        $facture = Invoice::factory()->create(['customer_id' => $fiche->id, 'agency_id' => $agence->id, 'status' => InvoiceStatus::Cancelled, 'reference_number' => 'FA-352', 'currency' => 'XOF', 'metadata' => self::doublon(['by_platform' => true, 'amount' => 50_000])]);

        $lu = $this->actingAsApi($payeur)->getJson('/api/auth/me/deletion-request/sums-due')->assertOk();
        $this->assertEquals([
            ['kind' => 'duplicate', 'context' => 'lease', 'reference' => 'BAIL-352', 'amount' => 150_000, 'currency' => 'XOF'],
            ['kind' => 'duplicate', 'context' => 'invoice', 'reference' => 'FA-352', 'amount' => 50_000, 'currency' => 'XOF'],
            ['kind' => 'deposit', 'context' => 'lease', 'reference' => 'BAIL-352', 'amount' => 300_000, 'currency' => 'XOF'],
        ], $lu->json('data'));
        $this->assertStringNotContainsString($agence->name, $lu->content());
        $this->assertSame([], $this->obligations($payeur), 'annoncé, jamais retenu');

        // Dû à quelqu'un d'autre : rien. Rendu : rien.
        $this->actingAsApi($this->client())->getJson('/api/auth/me/deletion-request/sums-due')->assertOk()->assertExactJson(['data' => []]);
        $echeance->forceFill(['metadata' => self::doublon(['refunded_at' => '2026-12-20T10:00:00+00:00'])])->save();
        $facture->forceFill(['metadata' => null])->save();
        $echeance->lease->forceFill(['deposit_refunded_amount' => 300_000])->save();
        $this->actingAsApi($payeur)->getJson('/api/auth/me/deletion-request/sums-due')->assertOk()->assertExactJson(['data' => []]);
    }
}
