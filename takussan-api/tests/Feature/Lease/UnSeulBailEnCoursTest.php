<?php

namespace Tests\Feature\Lease;

use App\Jobs\GenerateLeasePaymentSchedule;
use App\Models\Agency;
use App\Models\Customer;
use App\Models\Enums\InvoiceKind;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\LeaseType;
use App\Models\Enums\PaymentStatus;
use App\Models\Invoice;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\LeaseSignature;
use App\Models\Property;
use App\Models\User;
use App\Notifications\LeaseSignatureCodeNotification;
use App\Services\Lease\BauxEnCours;
use App\Services\Lease\LeaseRenewalService;
use App\Services\Lease\LeaseSignatureOtpService;
use App\Services\Pdf\DocumentPdfService;
use Closure;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Support\ReleveSqlParTransaction;
use Tests\TestCase;

/**
 * ADR-0148 (P281.02, TCK-3479) — un bien n'a qu'un bail en cours à la fois : la règle de {@see BauxEnCours},
 * dite par `GET /api/leases/defaults` et tenue par toute activation (papier, code, renouvellement sans signature).
 */
class UnSeulBailEnCoursTest extends TestCase
{
    use RefreshDatabase;
    use ReleveSqlParTransaction;

    /** ADR-0152 — la réponse qu'un bail déjà commencé exige, sans mois réglé ni caution versée. */
    private const RIEN_DE_REGLE = ['rent_settled_until' => 'none', 'deposit_settled' => '0'];

    private Agency $agence;

    private User $bailleur;

    private Property $bien;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        Bus::fake([GenerateLeasePaymentSchedule::class]);
        Storage::fake(config('media-library.disk_name'));
        $this->mock(DocumentPdfService::class, fn ($mock) => $mock->shouldReceive('render')->andReturn('contrat'));

        $this->agence = Agency::factory()->create();
        $this->bailleur = User::factory()->withOwnerProfile($this->agence)->create();
        $this->bien = $this->bien();
        Sanctum::actingAs($this->bailleur);
    }

    /** @param  array<string, mixed>  $attributs */
    private function bien(array $attributs = []): Property
    {
        return Property::factory()->create($attributs + ['user_id' => $this->bailleur->id, 'agency_id' => $this->agence->id]);
    }

    /** @param  array<string, mixed>  $attributs */
    private function bail(string $debut, ?string $fin, array $attributs = []): Lease
    {
        return Lease::factory()->create($attributs + [
            'property_id' => $this->bien->id,
            'landlord_id' => $this->bailleur->id,
            'tenant_id' => Customer::factory()->create(['user_id' => User::factory()->create()->id])->id,
            'agency_id' => $this->agence->id,
            'start_date' => $debut,
            'end_date' => $fin,
        ]);
    }

    private function activer(Lease $bail): TestResponse
    {
        return $this->post("/api/leases/{$bail->id}/activate", ['contract' => UploadedFile::fake()->create('bail.pdf', 20, 'application/pdf'), ...self::RIEN_DE_REGLE], ['Accept' => 'application/json']);
    }

    /** @param  array<string, mixed>  $enCours */
    #[DataProvider('bauxEnCours')]
    public function test_l_activation_refuse_un_second_bail_aux_dates_communes(string $debut, ?string $fin, array $enCours, bool $refuse): void
    {
        $this->bail('2026-10-01', '2027-09-30', $enCours + ['status' => LeaseStatus::Active]);
        $second = $this->bail($debut, $fin);

        $reponse = $this->activer($second);

        if ($refuse) {
            $reponse->assertStatus(409)->assertJsonPath('code', 'lease.property_already_leased');
            $this->assertSame(LeaseStatus::Draft, $second->fresh()->status);
            $this->assertNull($second->fresh()->getFirstMedia('signed_contract'));
            Bus::assertNotDispatched(GenerateLeasePaymentSchedule::class);
        } else {
            $reponse->assertOk()->assertJsonPath('data.status', 'active');
        }
    }

    /** @return array<string, array{string, ?string, array<string, mixed>, bool}> */
    public static function bauxEnCours(): array
    {
        $preavis = ['status' => LeaseStatus::Terminating, 'early_termination_effective_date' => '2027-01-31'];

        return [
            'mêmes dates' => ['2026-10-01', '2027-09-30', [], true],
            'commence le dernier jour de l’autre' => ['2027-09-30', '2028-09-29', [], true],
            'finit le premier jour de l’autre' => ['2025-10-02', '2026-10-01', [], true],
            'se suivent' => ['2027-10-01', '2028-09-30', [], false],
            'le précède' => ['2025-10-01', '2026-09-30', [], false],
            'sans fin, commencé avant' => ['2026-01-01', null, [], true],
            'l’autre est sans fin' => ['2030-01-01', '2030-12-31', ['end_date' => null], true],
            'préavis : avant le départ effectif' => ['2027-01-15', '2028-01-14', $preavis, true],
            'préavis : après le départ effectif' => ['2027-02-01', '2028-01-31', $preavis, false],
            'l’autre est en brouillon' => ['2026-10-01', '2027-09-30', ['status' => LeaseStatus::Draft], false],
            'l’autre est résilié' => ['2026-10-01', '2027-09-30', ['status' => LeaseStatus::Terminated], false],
            'l’autre est une vente' => ['2026-10-01', '2027-09-30', ['type' => LeaseType::Sale, 'end_date' => null], false],
        ];
    }

    public function test_une_vente_ne_loue_pas_le_logement_et_s_active_sur_un_bien_loue(): void
    {
        $this->bail('2026-10-01', '2027-09-30', ['status' => LeaseStatus::Active]);

        $this->activer($this->bail('2026-11-01', null, ['type' => LeaseType::Sale, 'sale_price' => 45_000_000]))->assertOk();
    }

    /** Colocation (ADR-0148 § 3) : chaque chambre est un bien ; la règle juge le bien du bail, ni ses parents ni ses enfants. */
    public function test_deux_chambres_d_un_meme_logement_se_louent_aux_memes_dates(): void
    {
        foreach (['Chambre 1', 'Chambre 2'] as $titre) {
            $chambre = $this->bien(['title' => $titre, 'parent_id' => $this->bien->id]);
            $this->activer($this->bail('2026-10-01', '2027-09-30', ['property_id' => $chambre->id]))->assertOk();
        }
    }

    public function test_un_renouvellement_releve_son_bail_d_origine(): void
    {
        $parent = $this->bail(now()->subYear()->toDateString(), now()->addMonth()->toDateString(), ['status' => LeaseStatus::Active]);
        $enfant = $this->bail(now()->addDay()->toDateString(), now()->addYear()->toDateString(), [
            'status' => LeaseStatus::PendingSignature, 'renewed_from_lease_id' => $parent->id, 'tenant_id' => $parent->tenant_id,
        ]);

        $this->activer($enfant)->assertOk();
        $this->assertSame(LeaseStatus::Renewed, $parent->fresh()->status);
    }

    /** Un bail échu se renouvelle encore : si le bien a été reloué entre-temps, l'enfant né `active` est une activation. */
    public function test_un_renouvellement_ne_en_vigueur_est_refuse_sur_un_bien_reloue(): void
    {
        $echu = $this->bail(now()->subYears(2)->toDateString(), now()->subMonth()->toDateString(), ['status' => LeaseStatus::Expired]);
        $reloue = $this->bail(now()->subWeek()->toDateString(), now()->addYear()->toDateString(), ['status' => LeaseStatus::Active]);
        $corps = ['start_date' => now()->toDateString(), 'end_date' => now()->addMonths(6)->toDateString()];

        $this->postJson("/api/leases/{$echu->id}/renew", $corps)->assertStatus(409)->assertJsonPath('code', 'lease.property_already_leased');
        $this->assertSame(0, Lease::query()->where('renewed_from_lease_id', $echu->id)->count());

        $reloue->forceFill(['status' => LeaseStatus::Terminated])->save();
        $enfant = app(LeaseRenewalService::class)->renew($echu->fresh(), $corps);
        $this->assertSame(LeaseStatus::Active, $enfant->status);
    }

    /** La seconde signature par code active aussi : mêmes refus, et le bien verrouillé AVANT le bail (l'ordre du dépôt). */
    public function test_la_seconde_signature_par_code_est_refusee_sous_le_verrou_du_bien(): void
    {
        $bail = $this->bail('2026-10-01', '2027-09-30');
        $locataire = $bail->tenant->user;
        $this->postJson("/api/leases/{$bail->id}/signature-request", self::RIEN_DE_REGLE)->assertOk();
        $signer = function (User $qui, string $role) use ($bail): TestResponse {
            Sanctum::actingAs($qui);
            $code = app(LeaseSignatureOtpService::class)->issue($bail->fresh(), $qui, $role, 'mail', 'x');

            return $this->postJson("/api/leases/{$bail->id}/signature", ['role' => $role, 'code' => $code]);
        };
        $signer($locataire, 'tenant')->assertOk();
        $this->bail('2026-10-01', '2027-09-30', ['status' => LeaseStatus::Active]);

        $releve = $this->releverSqlParTransaction();
        $signer($this->bailleur, 'landlord')->assertStatus(409)->assertJsonPath('code', 'lease.property_already_leased');

        $this->assertSame(LeaseStatus::PendingSignature, $bail->fresh()->status);
        $verrous = array_values(array_filter(array_map(
            fn (array $q): ?string => preg_match('/from "(properties|leases)" .*for update$/i', $q['sql'], $m) === 1 ? $m[1] : null,
            $releve->getArrayCopy(),
        )));
        $this->assertSame(['properties', 'leases'], array_slice($verrous, 0, 2));
    }

    /** TCK-3636 (P308.02) : l'empêchement d'activer se juge avant d'essayer le code, qui sert encore une fois l'obstacle levé. */
    #[DataProvider('obstacles')]
    public function test_un_obstacle_a_l_activation_ne_consomme_pas_le_code(string $obstacle, string $refus): void
    {
        $bail = $this->bailSigneParLeLocataire();
        $this->envoyerLeCode($bail)->assertStatus(202);
        $code = Notification::sent($this->bailleur, LeaseSignatureCodeNotification::class)->last()->code;
        $signer = fn (): TestResponse => $this->postJson("/api/leases/{$bail->id}/signature", ['role' => 'landlord', 'code' => $code]);

        $lever = $this->{$obstacle}($bail);
        $signer()->assertStatus(409)->assertJsonPath('code', $refus);
        $this->assertSame(LeaseStatus::PendingSignature, $bail->fresh()->status);

        $lever();
        $signer()->assertOk()->assertJsonPath('data.status', 'active');
        $this->assertSame(LeaseStatus::Renewed, $bail->renewedFrom()->firstOrFail()->status);
    }

    /** Le même obstacle, déjà là à l'envoi : aucun code ne part, et aucun délai de renvoi n'est posé. */
    #[DataProvider('obstacles')]
    public function test_un_obstacle_a_l_activation_arrete_l_envoi_du_code(string $obstacle, string $refus): void
    {
        $bail = $this->bailSigneParLeLocataire();
        $lever = $this->{$obstacle}($bail);

        $this->envoyerLeCode($bail)->assertStatus(409)->assertJsonPath('code', $refus);
        Notification::assertNotSentTo($this->bailleur, LeaseSignatureCodeNotification::class);

        $lever();
        $this->envoyerLeCode($bail)->assertStatus(202);
        Notification::assertSentToTimes($this->bailleur, LeaseSignatureCodeNotification::class, 1);
    }

    /** @return array<string, array{string, string}> */
    public static function obstacles(): array
    {
        return [
            'bien déjà loué' => ['louerLeBienAUnAutre', 'lease.property_already_leased'],
            'bail d’origine résilié' => ['resilierLeBailDOrigine', 'lease.renewal_parent_not_renewable'],
            'échéance déjà réglée' => ['reglerUneEcheanceCommune', 'lease.renewal_overlaps_paid_schedule'],
        ];
    }

    /** Rien n'active à la première signature : un bien encore loué ne l'arrête pas. */
    public function test_la_premiere_signature_reste_ouverte_sur_un_bien_encore_loue(): void
    {
        $this->bail('2026-10-01', '2027-09-30', ['status' => LeaseStatus::Active]);
        $bail = $this->bail('2026-10-01', '2027-09-30');
        $this->postJson("/api/leases/{$bail->id}/signature-request", self::RIEN_DE_REGLE)->assertOk();

        $this->envoyerLeCode($bail)->assertStatus(202);
        $code = Notification::sent($this->bailleur, LeaseSignatureCodeNotification::class)->last()->code;
        $this->postJson("/api/leases/{$bail->id}/signature", ['role' => 'landlord', 'code' => $code])->assertOk();
        $this->assertSame(LeaseStatus::PendingSignature, $bail->fresh()->status);
    }

    private function envoyerLeCode(Lease $bail): TestResponse
    {
        return $this->postJson("/api/leases/{$bail->id}/signature/otp", ['role' => 'landlord']);
    }

    /** Un renouvellement en attente du bailleur : il peut se heurter aux trois obstacles. */
    private function bailSigneParLeLocataire(): Lease
    {
        $parent = $this->bail(now()->subYear()->toDateString(), now()->addMonths(2)->toDateString(), ['status' => LeaseStatus::Active]);
        $bail = $this->bail(now()->addMonth()->toDateString(), now()->addYear()->toDateString(), [
            'status' => LeaseStatus::PendingSignature, 'renewed_from_lease_id' => $parent->id, 'tenant_id' => $parent->tenant_id,
        ]);
        $this->postJson("/api/leases/{$bail->id}/signature-request", self::RIEN_DE_REGLE)->assertOk();
        LeaseSignature::query()->create([
            'lease_id' => $bail->id, 'role' => LeaseSignature::ROLE_TENANT, 'method' => LeaseSignature::METHOD_OTP,
            'user_id' => $bail->tenant->user_id, 'document_sha256' => $bail->fresh()->contract_sha256, 'signed_at' => now(),
        ]);

        return $bail->fresh();
    }

    private function louerLeBienAUnAutre(Lease $bail): Closure
    {
        $autre = $this->bail(now()->toDateString(), null, ['status' => LeaseStatus::Active]);

        return fn () => $autre->forceFill(['status' => LeaseStatus::Terminated])->save();
    }

    private function resilierLeBailDOrigine(Lease $bail): Closure
    {
        $parent = $bail->renewedFrom()->firstOrFail();
        $parent->forceFill(['status' => LeaseStatus::Terminated])->save();

        return fn () => $parent->forceFill(['status' => LeaseStatus::Active])->save();
    }

    private function reglerUneEcheanceCommune(Lease $bail): Closure
    {
        $echeance = LeasePayment::factory()->create([
            'lease_id' => $bail->renewed_from_lease_id, 'payment_type' => LeasePaymentType::Rent, 'status' => PaymentStatus::Paid,
            'due_date' => now()->addMonth()->addDays(5)->toDateString(),
        ]);

        return fn () => LeasePayment::query()->whereKey($echeance->id)->toBase()->update(['status' => PaymentStatus::Pending->value]);
    }

    /** À la création, on prévient : `leases/defaults` rend les baux en cours, avec leur fin effective ; le brouillon reste possible. */
    public function test_les_defauts_nomment_les_baux_en_cours_du_bien(): void
    {
        $enCours = $this->bail('2026-10-01', '2027-09-30', [
            'status' => LeaseStatus::Terminating, 'early_termination_effective_date' => '2027-01-31',
        ]);
        $sansFin = $this->bail('2027-03-01', null, ['status' => LeaseStatus::Active]);
        $this->bail('2026-10-01', '2027-09-30');
        $this->bail('2026-10-01', '2027-09-30', ['status' => LeaseStatus::Active, 'property_id' => $this->bien()->id]);

        $this->getJson("/api/leases/defaults?property_id={$this->bien->id}")->assertOk()->assertJsonPath('data.ongoing_leases', [
            ['id' => $enCours->id, 'reference_number' => $enCours->reference_number, 'start_date' => '2026-10-01', 'end_date' => '2027-01-31'],
            ['id' => $sansFin->id, 'reference_number' => $sansFin->reference_number, 'start_date' => '2027-03-01', 'end_date' => null],
        ]);
    }

    /**
     * TCK-3774 (P326.03, ADR-0148, dernier amendement) — annuler une rupture se juge comme une activation : un contrat qui a
     * pris la place pendant le préavis la ferme, geste compris, avant toute écriture (l'avoir de l'indemnité compris).
     *
     * @param  array<string, mixed>  $termes
     */
    #[DataProvider('contratsEnPreavis')]
    public function test_une_rupture_ne_s_annule_plus_quand_un_autre_contrat_a_pris_la_place(array $termes, string $refus): void
    {
        $depart = now()->addDays(31);
        $fin = $termes['type'] === LeaseType::Sale ? null : now()->addYear()->toDateString();
        $premier = $this->bail(now()->subMonth()->toDateString(), $fin, $termes + ['status' => LeaseStatus::Active, 'monthly_rent' => 200_000, 'early_termination_penalty_months' => 2]);
        $this->postJson("/api/leases/{$premier->id}/early-termination", ['effective_date' => $depart->toDateString()])->assertCreated();
        $annulable = fn (): bool => $this->getJson("/api/leases/{$premier->id}")->assertOk()->json('data.abilities.cancel_early_termination');
        $this->assertTrue($annulable(), 'bien libre');

        $second = $this->bail($depart->copy()->addWeek()->toDateString(), $fin === null ? null : now()->addYears(2)->toDateString(), $termes);
        $this->activer($second)->assertOk();

        $this->assertFalse($annulable());
        $releve = $this->releverSqlParTransaction();
        $this->deleteJson("/api/leases/{$premier->id}/early-termination")->assertStatus(409)->assertJsonPath('code', $refus);
        $this->assertSame(LeaseStatus::Terminating, $premier->fresh()->status);
        $this->assertSame(0, Invoice::query()->where('kind', InvoiceKind::CreditNote)->count());
        $verrous = array_values(array_filter(array_map(
            fn (array $q): ?string => preg_match('/from "(properties|leases)" .*for update$/i', $q['sql'], $m) === 1 ? $m[1] : null,
            $releve->getArrayCopy(),
        )));
        $this->assertSame(['properties', 'leases'], $verrous);

        $second->forceFill(['status' => LeaseStatus::Terminated])->save();
        $this->assertTrue($annulable());
        $this->deleteJson("/api/leases/{$premier->id}/early-termination")->assertOk()->assertJsonPath('data.status', 'active');
    }

    /** @return array<string, array{array<string, mixed>, string}> */
    public static function contratsEnPreavis(): array
    {
        return [
            'une vente, puis une autre' => [['type' => LeaseType::Sale, 'sale_price' => 45_000_000], 'lease.notice_cancel_property_sold'],
            'une location, puis une autre' => [['type' => LeaseType::ResidentialRent], 'lease.notice_cancel_property_leased'],
        ];
    }
}
