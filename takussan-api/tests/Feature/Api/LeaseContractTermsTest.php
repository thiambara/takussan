<?php

namespace Tests\Feature\Api;

use App\Jobs\GenerateLeasePaymentSchedule;
use App\Models\Agency;
use App\Models\Customer;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\LeaseType;
use App\Models\Enums\SettingScope;
use App\Models\Guarantor;
use App\Models\Lease;
use App\Models\Property;
use App\Models\Setting;
use App\Models\User;
use App\Services\Lease\EarlyTerminationService;
use App\Services\Lease\LeaseSignatureService;
use App\Services\Lease\RentReviewService;
use App\Services\Model\LeaseService;
use App\Services\Pdf\DocumentPdfService;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Notification;
use Illuminate\Testing\TestResponse;
use Illuminate\Validation\ValidationException;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\TestWith;
use Spatie\Activitylog\Models\Activity;
use Tests\TestCase;

/**
 * TCK-596 (VERIF-596 M2, ADR-0042 §1) — le contrat signé imprime ce que le bail exécute.
 *
 * Avant : `pdf.leases.contract` n'imprimait ni la pénalité de retard (taux, délai de grâce), ni
 * `special_conditions`, ni le préavis — que `ApplyLateFeesJob` et `EarlyTerminationService`
 * appliquent après activation. Le locataire consentait par code à un document muet, et le faux
 * rendu des tests de signature imprimait `late_fee_percent` à la place du vrai gabarit. Ici, la
 * VRAIE vue est rendue (sans le pied de page horodaté), colonne par colonne.
 */
class LeaseContractTermsTest extends TestCase
{
    use RefreshDatabase;

    /** Deux valeurs par terme imprimé : le rendu doit différer de l'une à l'autre. */
    private const VARIANTS = [
        'type' => ['residential_rent', 'commercial_rent'],
        'start_date' => ['2026-01-01', '2026-02-01'],
        'end_date' => ['2027-01-01', '2027-06-30'],
        'renewal_date' => [null, '2026-12-01'],
        'monthly_rent' => [400_000, 450_000],
        // TCK-2679 — nulles, aucune ligne : le contrat d'un bail antérieur garde ses octets.
        'monthly_charges' => [null, 150_000],
        'sale_price' => [null, 50_000_000],
        'currency' => ['XOF', 'EUR'],
        'deposit_amount' => [800_000, 900_000],
        'payment_frequency' => ['monthly', 'quarterly'],
        'payment_day' => [5, 10],
        'entry_month_billing' => [null, 'prorated'],
        'late_fee_percent' => [5, 7.5],
        'late_fee_grace_days' => [3, 0],
        'notice_period_days' => [30, 60],
        'early_termination_penalty_months' => [2, 4],
        'rent_review_max_pct' => [20, 7.5],
        'terms' => ['Clauses générales A.', 'Clauses générales B.'],
        'special_conditions' => ['AUCUN ANIMAL', 'TOUT AUTRE CHOSE'],
    ];

    private function lease(array $attributes = []): Lease
    {
        $landlord = User::factory()->create();
        $property = Property::factory()->create(['user_id' => $landlord->id]);

        return Lease::factory()->create($attributes + [
            'property_id' => $property->id,
            'landlord_id' => $landlord->id,
            'tenant_id' => Customer::factory()->create()->id,
        ]);
    }

    private function render(Lease $lease): string
    {
        $lease->load(['property.address', 'tenant', 'landlord', 'agency', 'guarantors']);

        $html = view('pdf.leases.contract', [
            'title' => $lease->nomDuContrat()['titre'],
            'document_label' => $lease->nomDuContrat()['etiquette'],
            'lease' => $lease,
            'tenant' => $lease->tenant,
            'landlord' => $lease->landlord,
            'property' => $lease->property,
            'agency' => $lease->agency,
            'guarantors' => $lease->guarantors,
        ])->render();

        return (string) preg_replace('/Document généré le [^<]*/u', '', $html);
    }

    /** Chaque colonne remplissable choisit son camp : imprimée, ou non imprimée pour une raison écrite. */
    public function test_every_fillable_column_is_either_printed_or_excluded_with_a_reason(): void
    {
        $fillable = (new Lease)->getFillable();
        $printed = Lease::CONTRACT_PRINTED_TERMS;
        $unprinted = array_keys(Lease::CONTRACT_UNPRINTED_COLUMNS);

        $this->assertSame([], array_values(array_intersect($printed, $unprinted)), 'une colonne ne peut être des deux camps');
        $this->assertEqualsCanonicalizing($fillable, [...$printed, ...$unprinted]);
        $this->assertEqualsCanonicalizing($printed, array_keys(self::VARIANTS), 'chaque terme imprimé a ses deux valeurs ici');
    }

    /** Le rendu change quand UN terme imprimé change : il est donc bien dans le document signé. */
    public function test_each_printed_term_changes_the_rendered_contract(): void
    {
        $lease = $this->lease();
        $missing = [];

        foreach (self::VARIANTS as $column => [$a, $b]) {
            // Le prix n'est un terme que d'une vente (P392.02).
            $lease->forceFill([$column => $a, 'type' => $column === 'sale_price' ? 'sale' : 'residential_rent'])->saveQuietly();
            $first = $this->render($lease->fresh());
            $lease->forceFill([$column => $b])->saveQuietly();
            $second = $this->render($lease->fresh());
            if ($first === $second) {
                $missing[] = $column;
            }
            $lease->forceFill([$column => $a])->saveQuietly();
        }

        $this->assertSame([], $missing, 'termes exécutés absents du contrat imprimé');
    }

    /** TCK-3863 (P333.02) — sans date de fin, ni le contrat ni la fiche n'annoncent une indemnité que le service ne facture pas. */
    public function test_a_lease_without_an_end_date_says_there_is_no_penalty(): void
    {
        $lease = $this->lease(['end_date' => null, 'early_termination_penalty_months' => 2]);
        Sanctum::actingAs($lease->landlord);

        $html = $this->render($lease->fresh());
        $this->assertStringContainsString('Aucune : bail sans date de fin, seul le préavis s\'applique', html_entity_decode($html, ENT_QUOTES));
        $this->assertStringNotContainsString('mois de loyer au plus', $html);
        $this->getJson("/api/leases/{$lease->id}")->assertOk()
            ->assertJsonPath('data.early_termination_penalty_applies', false)
            // Les mois prévus au bail restent dits : une date de fin ajoutée ensuite les rend applicables.
            ->assertJsonPath('data.early_termination_penalty_months', 2);

        $lease->update(['end_date' => '2027-06-30']);
        $this->assertStringContainsString('2 mois de loyer au plus, dans la limite des mois restant à courir', $this->render($lease->fresh()));
        $this->getJson("/api/leases/{$lease->id}")->assertOk()->assertJsonPath('data.early_termination_penalty_applies', true);
    }

    /** TCK-3863 — un contrat déjà envoyé à signature garde ses octets et son empreinte. */
    public function test_a_frozen_contract_without_an_end_date_is_served_as_it_was(): void
    {
        $octets = '%PDF-1.4 indemnité : 2 mois de loyer au plus';
        $lease = $this->lease(['end_date' => null, 'early_termination_penalty_months' => 2]);
        $lease->addMediaFromString($octets)->usingFileName('bail.pdf')->toMediaCollection('signed_contract');
        $lease->forceFill(['contract_sha256' => hash('sha256', $octets)])->saveQuietly();
        Sanctum::actingAs($lease->landlord);

        $this->assertSame($octets, $this->get("/api/leases/{$lease->id}/contract/pdf")->assertOk()->getContent());
        $this->assertSame(hash('sha256', $octets), $lease->fresh()->contract_sha256);
    }

    public function test_the_contract_prints_the_late_fee_and_the_special_conditions(): void
    {
        $html = $this->render($this->lease([
            'late_fee_percent' => 5, 'late_fee_grace_days' => 3, 'special_conditions' => 'AUCUN ANIMAL',
        ]));

        $this->assertStringContainsString('5 % de l\'échéance impayée', html_entity_decode($html, ENT_QUOTES));
        $this->assertStringContainsString('3 jour(s)', $html);
        $this->assertStringContainsString('AUCUN ANIMAL', $html);
    }

    /**
     * TCK-3568 (P304.06) — un bail sans jour de paiement ni préavis s'exécute quand même : l'échéancier
     * tombe au 1er, le départ exige 30 jours. Le contrat imprimait « — » et la fiche rendait deux `null` :
     * les trois disent maintenant les valeurs exécutées, et la base garde ses colonnes vides.
     */
    public function test_an_unset_payment_day_and_notice_are_told_as_the_lease_executes_them(): void
    {
        $lease = $this->lease([
            'status' => LeaseStatus::Active, 'payment_day' => null, 'notice_period_days' => null,
            'start_date' => '2026-01-01', 'end_date' => '2026-06-30', 'monthly_rent' => 400_000,
        ]);

        $this->assertSame('1', $this->printedPaymentDay($lease));
        $this->assertStringContainsString('30 jour(s) (1 mois)', $this->render($lease));

        Sanctum::actingAs($lease->landlord);
        $this->getJson("/api/leases/{$lease->id}")->assertOk()
            ->assertJsonPath('data.payment_day', 1)
            ->assertJsonPath('data.notice_period_days', 30);

        app(LeaseService::class)->generateSchedule($lease);
        $this->assertSame('2026-01-01', $lease->payments()->where('payment_type', LeasePaymentType::Rent->value)
            ->orderBy('due_date')->firstOrFail()->due_date->toDateString());

        $fresh = $lease->fresh();
        $this->assertNull($fresh->payment_day);
        $this->assertNull($fresh->notice_period_days);
    }

    /** TCK-3568 — une valeur négociée reste celle que disent le contrat et la fiche. */
    public function test_a_negotiated_payment_day_and_notice_are_told_as_such(): void
    {
        $lease = $this->lease(['status' => LeaseStatus::Active, 'payment_day' => 12, 'notice_period_days' => 90]);

        $this->assertSame('12', $this->printedPaymentDay($lease));
        Sanctum::actingAs($lease->landlord);
        $this->getJson("/api/leases/{$lease->id}")->assertOk()
            ->assertJsonPath('data.payment_day', 12)
            ->assertJsonPath('data.notice_period_days', 90);
    }

    /** TCK-3568 — une vente ne prévoit ni loyer mensuel ni départ : la fiche ne lui prête ni jour ni préavis. */
    public function test_a_sale_is_given_neither_a_payment_day_nor_a_notice(): void
    {
        $sale = $this->lease([
            'type' => 'sale', 'sale_price' => 50_000_000, 'status' => LeaseStatus::Active,
            'payment_day' => null, 'notice_period_days' => null,
        ]);

        Sanctum::actingAs($sale->landlord);
        $this->getJson("/api/leases/{$sale->id}")->assertOk()
            ->assertJsonPath('data.payment_day', null)
            ->assertJsonPath('data.notice_period_days', null);
    }

    /** La case « Jour de paiement » du contrat rendu. */
    private function printedPaymentDay(Lease $lease): string
    {
        $this->assertSame(1, preg_match('#<th>Jour de paiement</th>\s*<td>([^<]*)</td>#u', $this->render($lease), $case));

        return trim($case[1]);
    }

    /**
     * Second chemin (hors diff, fermé ici) : `PATCH` changeait la pénalité d'un bail ACTIF — la
     * pénalité exécutée n'était plus celle consentie.
     */
    public function test_a_signed_lease_terms_cannot_be_patched(): void
    {
        $lease = $this->lease(['status' => LeaseStatus::Active, 'late_fee_percent' => 5, 'late_fee_grace_days' => 3]);
        Sanctum::actingAs($lease->landlord);

        $this->patchJson("/api/leases/{$lease->id}", ['late_fee_percent' => 50])
            ->assertStatus(422)->assertJsonPath('code', 'lease.terms_locked');
        $this->patchJson("/api/leases/{$lease->id}", ['late_fee_grace_days' => 0])
            ->assertStatus(422)->assertJsonPath('code', 'lease.terms_locked');

        $fresh = $lease->fresh();
        $this->assertEquals(5, (float) $fresh->late_fee_percent);
        $this->assertSame(3, (int) $fresh->late_fee_grace_days);
    }

    public function test_a_draft_lease_terms_can_still_be_patched(): void
    {
        $lease = $this->lease(['late_fee_percent' => 5]);
        Sanctum::actingAs($lease->landlord);

        $this->patchJson("/api/leases/{$lease->id}", ['late_fee_percent' => 7])->assertOk();
        $this->assertEquals(7, (float) $lease->fresh()->late_fee_percent);
    }

    /** TCK-3624 (P304.09) — ces trois termes se corrigent sur un brouillon, et le contrat imprime la correction. */
    public function test_the_deposit_payment_day_and_end_date_of_a_draft_are_written_and_printed(): void
    {
        $lease = $this->lease(['start_date' => '2026-01-01', 'end_date' => '2026-12-31', 'deposit_amount' => 100_000, 'payment_day' => 1]);
        Sanctum::actingAs($lease->landlord);

        $this->patchJson("/api/leases/{$lease->id}", ['payment_day' => 12])->assertOk()->assertJsonPath('data.payment_day', 12);
        $this->patchJson("/api/leases/{$lease->id}", ['deposit_amount' => 777_000])->assertOk()->assertJsonPath('data.deposit_amount', 777_000);
        $this->patchJson("/api/leases/{$lease->id}", ['end_date' => '2028-03-17'])->assertOk()->assertJsonPath('data.end_date', '2028-03-17');

        $fresh = $lease->fresh();
        $this->assertSame('12', $this->printedPaymentDay($fresh));
        $contract = str_replace(["\u{202F}", "\u{00A0}", '&nbsp;'], ' ', $this->render($fresh));
        $this->assertStringContainsString('777 000', $contract);
        $this->assertStringContainsString('17/03/2028', $contract);

        // Vidée, la date de fin rend un bail sans terme.
        $this->patchJson("/api/leases/{$lease->id}", ['end_date' => null])->assertOk()->assertJsonPath('data.end_date', null);
    }

    #[TestWith(['payment_day', 12])]
    #[TestWith(['deposit_amount', 777_000])]
    #[TestWith(['end_date', '2028-03-17'])]
    #[TestWith(['end_date', null])]
    public function test_these_terms_are_locked_once_the_lease_is_sent_for_signature(string $term, int|string|null $value): void
    {
        $lease = $this->lease(['start_date' => '2026-01-01', 'end_date' => '2026-12-31', 'status' => LeaseStatus::PendingSignature]);
        Sanctum::actingAs($lease->landlord);
        $before = $lease->fresh()->getRawOriginal($term);

        $this->patchJson("/api/leases/{$lease->id}", [$term => $value])
            ->assertStatus(422)->assertJsonPath('code', 'lease.terms_locked');
        $this->assertSame($before, $lease->fresh()->getRawOriginal($term));
    }

    #[TestWith(['end_date', '2025-12-31'])]
    #[TestWith(['end_date', '2026-01-01'])]
    #[TestWith(['end_date', '31/12/2027'])]
    #[TestWith(['payment_day', 29])]
    #[TestWith(['payment_day', 0])]
    #[TestWith(['deposit_amount', -1])]
    public function test_a_draft_term_keeps_the_bounds_of_the_creation(string $term, int|string $value): void
    {
        $lease = $this->lease(['start_date' => '2026-01-01', 'end_date' => '2026-12-31']);
        Sanctum::actingAs($lease->landlord);

        $this->patchJson("/api/leases/{$lease->id}", [$term => $value])
            ->assertStatus(422)->assertJsonValidationErrors($term);
    }

    // ── VERIF-596 passe 2 (N1) — les termes exécutés hors colonne sont figés avec le contrat ───────

    private function setting(string $key, int|float $value): void
    {
        Setting::query()->updateOrCreate(['key' => $key], ['value' => $value, 'scope' => SettingScope::Global]);
    }

    /** Un bail en brouillon, signable par code : son locataire a un compte. */
    private function signableLease(array $attributes = []): Lease
    {
        Notification::fake();
        $this->mock(DocumentPdfService::class, function ($mock): void {
            $mock->shouldReceive('render')->andReturnUsing(
                fn (string $template, array $data) => (string) preg_replace('/Document généré le [^<]*/u', '', view($template, $data)->render())
            );
        });

        return $this->lease($attributes + [
            'tenant_id' => Customer::factory()->create(['user_id' => User::factory()->create()->id])->id,
            'monthly_rent' => 100_000,
            'start_date' => now()->subMonth()->toDateString(),
            'end_date' => now()->addYears(2)->toDateString(),
        ]);
    }

    /**
     * Le réglage passe de 2 à 6 mois APRÈS la signature : l'indemnité exécutée reste celle que le
     * contrat signé imprime. Avant, `computePenalty` relisait le réglage le jour J (600 000).
     */
    public function test_the_frozen_penalty_survives_a_setting_change(): void
    {
        $this->setting(EarlyTerminationService::SETTING_KEY, 2);
        $lease = $this->signableLease();
        app(LeaseSignatureService::class)->request($lease, $lease->landlord);
        $this->setting(EarlyTerminationService::SETTING_KEY, 6);

        $fresh = $lease->fresh();
        $this->assertSame(2, $fresh->early_termination_penalty_months);
        $this->assertStringContainsString('2 mois de loyer au plus', (string) $fresh->frozenContractBytes());
        $this->assertEquals(200_000, app(EarlyTerminationService::class)->computePenalty($fresh, now()->addMonth()));
    }

    /**
     * P98.05 — le détail du bail rend le nombre de mois que la résiliation exécutera, pour que le
     * dialogue de demande estime sur lui et non sur un 2 recopié : la valeur figée sur le bail, et à
     * défaut le réglage (de l'agence, sinon global).
     */
    public function test_the_lease_detail_exposes_the_penalty_months_the_service_executes(): void
    {
        $this->setting(EarlyTerminationService::SETTING_KEY, 4);
        $frozen = $this->lease(['status' => LeaseStatus::Active, 'early_termination_penalty_months' => 3]);
        $legacy = $this->lease(['status' => LeaseStatus::Active, 'early_termination_penalty_months' => null]);

        Sanctum::actingAs($frozen->landlord);
        $this->getJson("/api/leases/{$frozen->id}")->assertOk()
            ->assertJsonPath('data.early_termination_penalty_months', 3);

        Sanctum::actingAs($legacy->landlord);
        $this->getJson("/api/leases/{$legacy->id}")->assertOk()
            ->assertJsonPath('data.early_termination_penalty_months', 4);
    }

    /**
     * P302.01 (TCK-3552) — la fiche rend les deux textes que le contrat PDF imprime, au même lecteur ; la
     * liste ne les porte pas.
     */
    public function test_the_lease_detail_exposes_the_general_and_special_terms_but_the_list_does_not(): void
    {
        $lease = $this->lease(['terms' => 'Clauses générales A.', 'special_conditions' => 'AUCUN ANIMAL']);
        Sanctum::actingAs($lease->landlord);

        $this->getJson("/api/leases/{$lease->id}")->assertOk()
            ->assertJsonPath('data.terms', 'Clauses générales A.')
            ->assertJsonPath('data.special_conditions', 'AUCUN ANIMAL');

        $lignes = $this->getJson('/api/leases')->assertOk()->json('data');
        $this->assertSame([$lease->id], array_column($lignes, 'id'));
        $this->assertArrayNotHasKey('terms', $lignes[0]);
        $this->assertArrayNotHasKey('special_conditions', $lignes[0]);

        Sanctum::actingAs(User::factory()->create());
        $this->getJson("/api/leases/{$lease->id}")->assertForbidden();
    }

    /** Un bail sans clauses rend les deux clés à `null` : la fiche n'ouvre alors pas la ligne « Conditions ». */
    public function test_the_lease_detail_exposes_null_terms_when_the_lease_has_none(): void
    {
        $lease = $this->lease(['terms' => null, 'special_conditions' => null]);
        Sanctum::actingAs($lease->landlord);

        $bail = $this->getJson("/api/leases/{$lease->id}")->assertOk()->json('data');

        $this->assertArrayHasKey('terms', $bail);
        $this->assertNull($bail['terms']);
        $this->assertArrayHasKey('special_conditions', $bail);
        $this->assertNull($bail['special_conditions']);
    }

    /** Le plafond de révision est imprimé et figé : relevé à 50 % ensuite, il ne laisse pas passer +30 %. */
    public function test_the_frozen_rent_review_cap_survives_a_setting_change(): void
    {
        $this->setting(RentReviewService::SETTING_KEY, 20);
        $lease = $this->signableLease();
        app(LeaseSignatureService::class)->request($lease, $lease->landlord);
        $this->setting(RentReviewService::SETTING_KEY, 50);
        $lease->fresh()->forceFill(['status' => LeaseStatus::Active])->save();

        $this->assertStringContainsString('Variation de 20 % au plus', (string) $lease->fresh()->frozenContractBytes());
        try {
            app(RentReviewService::class)->review($lease->fresh(), $lease->landlord, ['new_rent' => 130_000, 'reason' => 'Révision annuelle du loyer']);
            $this->fail('une hausse de 30 % passe un plafond figé à 20 %');
        } catch (ValidationException $e) {
            $this->assertArrayHasKey('new_rent', $e->errors());
        }
        $this->assertEquals(100_000, (float) $lease->fresh()->monthly_rent);
    }

    /** La voie papier fige aussi : le réglage du moment de l'activation, pas celui du jour J. */
    public function test_the_paper_path_freezes_the_execution_terms(): void
    {
        $this->setting(EarlyTerminationService::SETTING_KEY, 3);
        $this->setting(RentReviewService::SETTING_KEY, 12);
        $lease = $this->signableLease();

        app(LeaseSignatureService::class)->signOnPaper($lease, UploadedFile::fake()->create('bail.pdf', 20, 'application/pdf'), $lease->landlord);

        $fresh = $lease->fresh();
        $this->assertSame([3, 12.0], [$fresh->early_termination_penalty_months, (float) $fresh->rent_review_max_pct]);
    }

    /** Une valeur négociée sur le bail (brouillon) l'emporte sur le réglage, et c'est elle qui est figée. */
    public function test_a_negotiated_value_is_the_one_frozen(): void
    {
        $this->setting(EarlyTerminationService::SETTING_KEY, 2);
        $lease = $this->signableLease();
        Sanctum::actingAs($lease->landlord);
        $this->patchJson("/api/leases/{$lease->id}", ['early_termination_penalty_months' => 1, 'rent_review_max_pct' => 5])->assertOk();

        app(LeaseSignatureService::class)->request($lease->fresh(), $lease->landlord);

        $fresh = $lease->fresh();
        $this->assertSame(1, $fresh->early_termination_penalty_months);
        $this->assertStringContainsString('1 mois de loyer au plus', (string) $fresh->frozenContractBytes());
        $this->assertStringContainsString('Variation de 5 % au plus', (string) $fresh->frozenContractBytes());
    }

    public function test_frozen_execution_terms_cannot_be_patched_on_an_active_lease(): void
    {
        $lease = $this->lease(['status' => LeaseStatus::Active, 'early_termination_penalty_months' => 2, 'rent_review_max_pct' => 20]);
        Sanctum::actingAs($lease->landlord);

        $this->patchJson("/api/leases/{$lease->id}", ['early_termination_penalty_months' => 6])
            ->assertStatus(422)->assertJsonPath('code', 'lease.terms_locked');
        $this->patchJson("/api/leases/{$lease->id}", ['rent_review_max_pct' => 80])
            ->assertStatus(422)->assertJsonPath('code', 'lease.terms_locked');

        $this->assertSame([2, 20.0], [$lease->fresh()->early_termination_penalty_months, (float) $lease->fresh()->rent_review_max_pct]);
    }

    // ── VERIF-596 passe 3 (N1') — le renouvellement recopie les termes figés du parent ───────────

    /** Un parent signé et actif ; ses termes d'exécution négociés en brouillon, puis figés. */
    private function signedParent(array $negotiated = [], array $attributes = []): Lease
    {
        $lease = $this->signableLease($attributes);
        Sanctum::actingAs($lease->landlord);
        if ($negotiated !== []) {
            $this->patchJson("/api/leases/{$lease->id}", $negotiated)->assertOk();
        }
        app(LeaseSignatureService::class)->request($lease->fresh(), $lease->landlord);
        $lease->fresh()->forceFill(['status' => LeaseStatus::Active])->save();

        return $lease->fresh();
    }

    private function renew(Lease $parent, array $payload = []): Lease
    {
        $this->postJson("/api/leases/{$parent->id}/renew", $payload + ['end_date' => now()->addYears(5)->toDateString()])
            ->assertCreated();

        return Lease::query()->where('renewed_from_lease_id', $parent->id)->firstOrFail();
    }

    /**
     * Avant : l'enfant naissait `active` avec les deux colonnes nulles, et exécutait le réglage
     * global relu au jour J — 6 mois et +15 % là où le locataire avait signé 1 mois et 5 %.
     */
    public function test_a_renewal_without_signature_keeps_the_parent_frozen_terms(): void
    {
        $this->setting(EarlyTerminationService::SETTING_KEY, 2);
        $this->setting(RentReviewService::SETTING_KEY, 20);
        $parent = $this->signedParent(['early_termination_penalty_months' => 1, 'rent_review_max_pct' => 5]);

        $child = $this->renew($parent);
        $this->setting(EarlyTerminationService::SETTING_KEY, 6);

        $this->assertSame(LeaseStatus::Active, $child->status);
        $this->assertSame([1, 5.0], [$child->early_termination_penalty_months, (float) $child->rent_review_max_pct]);
        $this->assertEquals(100_000, app(EarlyTerminationService::class)->computePenalty($child->fresh(), now()->addYears(3)));
        try {
            app(RentReviewService::class)->review($child->fresh(), $child->landlord, ['new_rent' => 115_000, 'reason' => 'Révision annuelle du loyer']);
            $this->fail('une hausse de 15 % passe le plafond de 5 % signé sur le parent');
        } catch (ValidationException $e) {
            $this->assertArrayHasKey('new_rent', $e->errors());
        }
        $this->assertEquals(100_000, (float) $child->fresh()->monthly_rent);
    }

    /** Un parent antérieur (colonnes nulles) donne un enfant nul : il garde la sémantique du réglage. */
    public function test_a_renewal_of_a_legacy_lease_stays_unfrozen(): void
    {
        $parent = $this->lease(['status' => LeaseStatus::Active, 'monthly_rent' => 100_000, 'end_date' => now()->addMonths(2)->toDateString()]);
        Sanctum::actingAs($parent->landlord);

        $child = $this->renew($parent);

        $this->assertSame([null, null], [$child->early_termination_penalty_months, $child->rent_review_max_pct]);
    }

    /** Renégocier au renouvellement est légitime : le corps l'emporte sur le parent, dans les bornes du PATCH. */
    public function test_a_renewal_can_renegotiate_the_execution_terms(): void
    {
        $parent = $this->signedParent(['early_termination_penalty_months' => 1, 'rent_review_max_pct' => 5]);

        $this->postJson("/api/leases/{$parent->id}/renew", ['early_termination_penalty_months' => 13])
            ->assertStatus(422)->assertJsonValidationErrors('early_termination_penalty_months');
        $this->postJson("/api/leases/{$parent->id}/renew", ['rent_review_max_pct' => 101])
            ->assertStatus(422)->assertJsonValidationErrors('rent_review_max_pct');

        $child = $this->renew($parent, ['early_termination_penalty_months' => 3, 'rent_review_max_pct' => 8]);

        $this->assertSame([3, 8.0], [$child->early_termination_penalty_months, (float) $child->rent_review_max_pct]);
        // VERIF-596 passe 4 (m-e, P4-N1p.e) — le journal et l'avis de renouvellement nomment les
        // termes renégociés : le locataire ne les apprend pas au contrat seulement.
        $changes = Activity::query()->where('event', 'lease_renewed')->where('subject_id', $parent->id)->sole()->properties['changes'];
        $this->assertEquals(['from' => 1, 'to' => 3], $changes['early_termination_penalty_months']);
        $this->assertEquals(['from' => '5.00', 'to' => '8.00'], $changes['rent_review_max_pct']);
    }

    /** Un enfant `pending_signature` hérite de la valeur négociée, que la demande fige et imprime. */
    public function test_a_renewal_awaiting_signature_prints_the_inherited_terms(): void
    {
        $this->setting(EarlyTerminationService::SETTING_KEY, 2);
        $parent = $this->signedParent(['early_termination_penalty_months' => 1, 'rent_review_max_pct' => 5]);
        Setting::query()->updateOrCreate(['key' => 'lease.require_signature'], ['value' => true, 'scope' => SettingScope::Global]);
        $this->setting(EarlyTerminationService::SETTING_KEY, 6);

        $child = $this->renew($parent);
        $this->assertSame(LeaseStatus::PendingSignature, $child->status);
        app(LeaseSignatureService::class)->request($child, $child->landlord);

        $frozen = (string) $child->fresh()->frozenContractBytes();
        $this->assertSame(1, $child->fresh()->early_termination_penalty_months);
        $this->assertStringContainsString('1 mois de loyer au plus', $frozen);
        $this->assertStringContainsString('Variation de 5 % au plus', $frozen);
    }

    // ── VERIF-596 passe 3 (m-a) — un PATCH qui croise une activation se juge sous verrou ──────────

    /**
     * La seconde signature valide l'activation APRÈS la liaison de route (instance encore
     * `pending_signature`) et AVANT le contrôle du statut : la policy est le dernier point entre les
     * deux. Avant : le contrôle passait sur l'instance périmée, les termes s'écrivaient sur un bail
     * actif, et la garde du modèle — lisant l'ancien statut — défigeait son contrat.
     */
    public function test_a_patch_racing_an_activation_is_judged_on_the_locked_row(): void
    {
        $this->setting(EarlyTerminationService::SETTING_KEY, 2);
        $lease = $this->signableLease();
        app(LeaseSignatureService::class)->request($lease, $lease->landlord);
        $before = $lease->fresh();
        $this->assertNotNull($before->contract_sha256);

        $activated = false;
        Gate::before(function ($user, string $ability, array $arguments) use ($lease, &$activated) {
            if (! $activated && $ability === 'update' && ($arguments[0] ?? null) instanceof Lease) {
                $activated = true;
                Lease::query()->whereKey($lease->id)->update(['status' => LeaseStatus::Active->value, 'signed_at' => now()]);
            }

            return null;
        });
        Sanctum::actingAs($lease->landlord);

        $this->patchJson("/api/leases/{$lease->id}", ['early_termination_penalty_months' => 6, 'late_fee_percent' => 40])
            ->assertStatus(422)->assertJsonPath('code', 'lease.terms_locked');

        $this->assertTrue($activated);
        $after = $lease->fresh();
        $this->assertSame(LeaseStatus::Active, $after->status);
        $this->assertSame($before->contract_sha256, $after->contract_sha256);
        $this->assertSame(2, $after->early_termination_penalty_months);
        $this->assertEquals((float) $before->late_fee_percent, (float) $after->late_fee_percent);
    }

    // ── VERIF-596 passe 3 (m-b) — `force` ne dépasse pas un plafond figé ─────────────────────────

    /**
     * Le contrat signé imprime « Variation de 10 % au plus », sans réserve : la plateforme n'exécute
     * pas une exception qu'aucune partie n'a lue. Le dépassement d'un plafond contractuel passe par un
     * renouvellement ou un avenant signé. Avant : +30 % forcé par le super-admin passait (130 000).
     */
    public function test_force_cannot_exceed_a_frozen_rent_review_cap(): void
    {
        $this->setting(RentReviewService::SETTING_KEY, 10);
        // TCK-3090 (ADR-0144) — `force` est la capacité de l'admin de l'agence DU BAIL : le bail en a une.
        $agency = Agency::factory()->create();
        $lease = $this->signableLease(['agency_id' => $agency->id]);
        app(LeaseSignatureService::class)->request($lease, $lease->landlord);
        $lease->fresh()->forceFill(['status' => LeaseStatus::Active])->save();
        $this->setting(RentReviewService::SETTING_KEY, 50);
        $this->actingAsRole('agency_admin', ['agency' => $agency]);

        $this->patchJson("/api/leases/{$lease->id}/rent", ['new_rent' => 130_000, 'reason' => 'Révision forcée', 'force' => true])
            ->assertStatus(422)->assertJsonPath('code', 'lease.rent_review_above_contract_cap');
        $this->assertEquals(100_000, (float) $lease->fresh()->monthly_rent);

        $this->patchJson("/api/leases/{$lease->id}/rent", ['new_rent' => 110_000, 'reason' => 'Révision au plafond', 'force' => true])
            ->assertOk();
        $this->assertEquals(110_000, (float) $lease->fresh()->monthly_rent);
    }

    /** Un bail antérieur (plafond non figé) : `force` dépasse encore le réglage, avec la capacité. */
    public function test_force_still_exceeds_the_setting_on_a_legacy_lease(): void
    {
        Notification::fake();
        $this->setting(RentReviewService::SETTING_KEY, 10);
        $agency = Agency::factory()->create();
        $lease = $this->lease(['status' => LeaseStatus::Active, 'monthly_rent' => 100_000, 'agency_id' => $agency->id]);
        $this->assertNull($lease->rent_review_max_pct);
        $this->actingAsRole('agency_admin', ['agency' => $agency]);

        $this->patchJson("/api/leases/{$lease->id}/rent", ['new_rent' => 130_000, 'reason' => 'Révision forcée', 'force' => true])
            ->assertOk();
        $this->assertEquals(130_000, (float) $lease->fresh()->monthly_rent);
    }

    // ── VERIF-596 passe 4 (M-T) — la résiliation facture l'indemnité figée ─────────────

    /** Une activation validée à la LIAISON de route : l'instance liée reste `pending_signature`. */
    private function slipActivationAtBinding(int $id): void
    {
        $slipped = false;
        Lease::retrieved(function (Lease $model) use ($id, &$slipped): void {
            if (! $slipped && $model->id === $id && $model->status === LeaseStatus::PendingSignature) {
                $slipped = true;
                Lease::query()->whereKey($id)->update(['status' => LeaseStatus::Active->value, 'signed_at' => now()]);
            }
        });
    }

    private function depart(Lease $lease): TestResponse
    {
        return $this->postJson("/api/leases/{$lease->id}/early-termination", ['effective_date' => now()->addDays(45)->toDateString()]);
    }

    public function test_a_termination_bills_the_frozen_penalty(): void
    {
        $this->setting(EarlyTerminationService::SETTING_KEY, 2);
        $billed = [];
        foreach ([1 => 100_000.0, 0 => 0.0, 6 => 600_000.0] as $months => $expected) {
            $lease = $this->signedParent(['early_termination_penalty_months' => $months], ['end_date' => now()->addMonths(10)->toDateString()]);
            $this->depart($lease)->assertCreated()->assertJsonPath('data.status', 'terminating');
            $billed[$months] = [(float) $lease->fresh()->early_termination_penalty_amount, $expected];
        }

        foreach ($billed as $months => [$actual, $expected]) {
            $this->assertSame($expected, $actual, "figé à {$months} mois");
        }
    }

    /** Un bail antérieur (colonne nulle) suit le réglage. */
    public function test_a_termination_of_a_legacy_lease_follows_the_setting(): void
    {
        $this->setting(EarlyTerminationService::SETTING_KEY, 4);
        $lease = $this->lease(['status' => LeaseStatus::Active, 'monthly_rent' => 100_000, 'end_date' => now()->addMonths(10)->toDateString()]);
        Sanctum::actingAs($lease->landlord);

        $this->depart($lease)->assertCreated();

        $this->assertSame(400_000.0, (float) $lease->fresh()->early_termination_penalty_amount);
    }

    /** m-c — une activation glissée à la liaison de route : le statut se juge sur la ligne verrouillée. */
    public function test_a_termination_is_judged_on_the_locked_row(): void
    {
        $this->setting(EarlyTerminationService::SETTING_KEY, 2);
        $lease = $this->signableLease(['end_date' => now()->addMonths(10)->toDateString()]);
        app(LeaseSignatureService::class)->request($lease, $lease->landlord);
        $this->slipActivationAtBinding($lease->id);
        Sanctum::actingAs($lease->landlord);

        $this->depart($lease)->assertCreated();

        $this->assertSame(LeaseStatus::Terminating, $lease->fresh()->status);
        $this->assertSame(200_000.0, (float) $lease->fresh()->early_termination_penalty_amount);
    }

    // ── VERIF-596 passe 4 (M-R) — la demande ne fige pas un rendu que le bail ne porte plus ──────

    /** Le rendu exécute `$during` une fois, comme une écriture concurrente validée pendant le rendu. */
    private function renderingWhile(callable $during): void
    {
        $done = false;
        $this->mock(DocumentPdfService::class, function ($mock) use ($during, &$done): void {
            $mock->shouldReceive('render')->andReturnUsing(function (string $template, array $data) use ($during, &$done) {
                $html = (string) preg_replace('/Document généré le [^<]*/u', '', view($template, $data)->render());
                if (! $done) {
                    $done = true;
                    $during();
                }

                return $html;
            });
        });
    }

    private function assertNothingFrozen(Lease $lease): void
    {
        $fresh = $lease->fresh();
        $this->assertSame(LeaseStatus::Draft, $fresh->status);
        $this->assertNull($fresh->contract_sha256);
        $this->assertCount(0, $fresh->getMedia('signed_contract'));
    }

    /**
     * Émulation Q2c : un `PATCH` (5 % → 40 %) valide pendant le rendu, hors verrou. Avant : le bail
     * était figé sur un PDF qui imprime « 5 % » quand le bail exécute 40 %.
     */
    public function test_a_term_patched_during_the_render_is_never_frozen(): void
    {
        $lease = $this->signableLease(['late_fee_percent' => 5, 'late_fee_grace_days' => 3]);
        $this->renderingWhile(fn () => Lease::query()->whereKey($lease->id)->update(['late_fee_percent' => 40, 'late_fee_grace_days' => 0]));
        Sanctum::actingAs($lease->landlord);

        $this->postJson("/api/leases/{$lease->id}/signature-request", ['rent_settled_until' => 'none', 'deposit_settled' => '0'])
            ->assertStatus(409)->assertJsonPath('code', 'lease_signature.terms_changed');

        $this->assertNothingFrozen($lease);
        $this->assertEquals(40, (float) $lease->fresh()->late_fee_percent);
    }

    /** Un terme d'exécution changé pendant le rendu n'est pas écrasé en silence par la valeur rendue. */
    public function test_an_execution_term_changed_during_the_render_is_not_overwritten(): void
    {
        $this->setting(EarlyTerminationService::SETTING_KEY, 2);
        $lease = $this->signableLease(['early_termination_penalty_months' => 1]);
        $this->renderingWhile(fn () => Lease::query()->whereKey($lease->id)->update(['early_termination_penalty_months' => 6]));
        Sanctum::actingAs($lease->landlord);

        $this->postJson("/api/leases/{$lease->id}/signature-request", ['rent_settled_until' => 'none', 'deposit_settled' => '0'])
            ->assertStatus(409)->assertJsonPath('code', 'lease_signature.terms_changed');

        $this->assertNothingFrozen($lease);
        $this->assertSame(6, $lease->fresh()->early_termination_penalty_months);
    }

    /** Un garant rattaché pendant le rendu : le contrat rendu ne l'imprime pas, rien n'est figé. */
    public function test_a_guarantor_attached_during_the_render_is_never_frozen(): void
    {
        $lease = $this->signableLease();
        $guarantor = Guarantor::factory()->create(['added_by_id' => $lease->landlord_id]);
        $this->renderingWhile(fn () => $lease->guarantors()->attach($guarantor->id));
        Sanctum::actingAs($lease->landlord);

        $this->postJson("/api/leases/{$lease->id}/signature-request", ['rent_settled_until' => 'none', 'deposit_settled' => '0'])
            ->assertStatus(409)->assertJsonPath('code', 'lease_signature.terms_changed');

        $this->assertNothingFrozen($lease);
    }

    /** Sans écriture concurrente, la demande fige comme avant. */
    public function test_a_quiet_render_is_frozen(): void
    {
        $lease = $this->signableLease();
        $this->renderingWhile(fn () => null);
        Sanctum::actingAs($lease->landlord);

        $this->postJson("/api/leases/{$lease->id}/signature-request", ['rent_settled_until' => 'none', 'deposit_settled' => '0'])->assertOk();

        $this->assertNotNull($lease->fresh()->contract_sha256);
        $this->assertCount(1, $lease->fresh()->getMedia('signed_contract'));
    }

    // ── VERIF-596 passe 4 (m-c) — un garant ajouté ou retiré se juge sur la ligne verrouillée ────

    /**
     * Activation glissée à la liaison de route. Avant : `unfreezeContract()` jugeait l'instance liée
     * (`pending_signature`) et remettait à NULL l'empreinte d'un bail devenu actif.
     */
    public function test_attaching_a_guarantor_racing_an_activation_keeps_the_frozen_contract(): void
    {
        $lease = $this->signableLease();
        app(LeaseSignatureService::class)->request($lease, $lease->landlord);
        $sha = $lease->fresh()->contract_sha256;
        $this->slipActivationAtBinding($lease->id);
        Sanctum::actingAs($lease->landlord);

        // TCK-607 (n3) — la ligne verrouillée est `active` : ses garants sont figés (409), jugé sous le
        // verrou et non sur l'instance liée encore `pending_signature`.
        $this->postJson("/api/leases/{$lease->id}/guarantors", ['first_name' => 'Awa', 'last_name' => 'Diop', 'phone' => '+221770000000'])
            ->assertStatus(409)->assertJsonPath('code', 'lease.guarantors_frozen');

        $this->assertSame(LeaseStatus::Active, $lease->fresh()->status);
        $this->assertSame($sha, $lease->fresh()->contract_sha256);
        $this->assertSame(0, $lease->guarantors()->count());
    }

    public function test_detaching_a_guarantor_racing_an_activation_keeps_the_frozen_contract(): void
    {
        $lease = $this->signableLease();
        $guarantor = Guarantor::factory()->create(['added_by_id' => $lease->landlord_id]);
        $lease->guarantors()->attach($guarantor->id);
        app(LeaseSignatureService::class)->request($lease->fresh(), $lease->landlord);
        $sha = $lease->fresh()->contract_sha256;
        $this->slipActivationAtBinding($lease->id);
        Sanctum::actingAs($lease->landlord);

        // TCK-607 (n3) — même jugement sous verrou au retrait.
        $this->deleteJson("/api/leases/{$lease->id}/guarantors/{$guarantor->id}")
            ->assertStatus(409)->assertJsonPath('code', 'lease.guarantors_frozen');

        $this->assertSame(LeaseStatus::Active, $lease->fresh()->status);
        $this->assertSame($sha, $lease->fresh()->contract_sha256);
        $this->assertSame(1, $lease->guarantors()->count());
    }

    // ── VERIF-596 passe 4 (m-d) — un renouvellement qui change un terme signé se signe ───────────

    /**
     * Parent figé à 10 %, actif un an encore : un renouvellement à J+1 à +50 % naissait `active` dès
     * le lendemain, sans signature du locataire — un avenant unilatéral qui dépassait le plafond que
     * m-b refuse même au super-admin. Désormais il naît `pending_signature`, quel que soit le réglage,
     * et ne s'exécute qu'une fois signé (ici, la voie papier).
     */
    public function test_a_renewal_changing_a_signed_term_awaits_signature(): void
    {
        Bus::fake([GenerateLeasePaymentSchedule::class]);
        $parent = $this->signedParent(['rent_review_max_pct' => 10], ['end_date' => now()->addYear()->toDateString()]);

        $child = $this->renew($parent, ['start_date' => now()->addDay()->toDateString(), 'monthly_rent' => 150_000]);

        $this->assertSame(LeaseStatus::PendingSignature, $child->status);
        $this->assertNull($child->signed_at);
        $this->assertEquals(150_000, (float) $child->monthly_rent);
        $this->assertEquals(100_000, (float) $parent->fresh()->monthly_rent);
        Bus::assertNotDispatched(GenerateLeasePaymentSchedule::class);

        app(LeaseSignatureService::class)->signOnPaper($child, UploadedFile::fake()->create('avenant.pdf', 20, 'application/pdf'), $child->landlord);
        $this->assertSame(LeaseStatus::Active, $child->fresh()->status);
    }

    /** Chaque terme imprimé renégociable compte, pas seulement le loyer. */
    public function test_any_signed_term_change_makes_the_renewal_await_signature(): void
    {
        $changes = [
            'deposit_amount' => 900_000, 'late_fee_percent' => 9, 'late_fee_grace_days' => 1,
            'terms' => 'Clauses neuves.', 'special_conditions' => 'AUCUN ANIMAL',
            'early_termination_penalty_months' => 12, 'rent_review_max_pct' => 100,
        ];
        $statuses = [];
        foreach ($changes as $field => $value) {
            $parent = $this->signedParent();
            $statuses[$field] = $this->renew($parent, [$field => $value])->status;
        }

        $this->assertSame(array_fill_keys(array_keys($changes), LeaseStatus::PendingSignature), $statuses);
    }

    /** Sans changement de terme — dates seules, ou loyer redit à l'identique — rien ne change. */
    public function test_a_renewal_without_term_change_is_active_as_before(): void
    {
        $parent = $this->signedParent(['rent_review_max_pct' => 10]);

        $child = $this->renew($parent, ['monthly_rent' => 100_000]);

        $this->assertSame(LeaseStatus::Active, $child->status);
    }

    /** Un parent antérieur (rien de figé) garde le comportement du réglage, même à loyer changé. */
    public function test_a_legacy_renewal_changing_the_rent_is_active_as_before(): void
    {
        $parent = $this->lease(['status' => LeaseStatus::Active, 'monthly_rent' => 100_000, 'end_date' => now()->addMonths(2)->toDateString()]);
        Sanctum::actingAs($parent->landlord);

        $child = $this->renew($parent, ['monthly_rent' => 150_000]);

        $this->assertSame(LeaseStatus::Active, $child->status);
    }

    // ── VERIF-596 passe 4 (m-e) — ce que les tests de m-a ne gardaient pas ───────────────────────

    /** P4-ma.b — le `PATCH` relit la ligne SOUS verrou : sans `FOR UPDATE`, la course réelle gagne 6 fois sur 6. */
    public function test_the_patch_reads_the_lease_for_update(): void
    {
        $lease = $this->lease(['late_fee_percent' => 5]);
        Sanctum::actingAs($lease->landlord);
        $locks = [];
        DB::listen(function (QueryExecuted $query) use (&$locks): void {
            if (preg_match('/from "leases" .*for update/i', $query->sql)) {
                $locks[] = $query->sql;
            }
        });

        $this->patchJson("/api/leases/{$lease->id}", ['late_fee_percent' => 7])->assertOk();

        $this->assertNotEmpty($locks, 'aucun select … from "leases" … for update pendant le PATCH');
    }

    /**
     * P4-ma.c — l'ordre inverse de m-a : la liaison lit un brouillon, une demande de signature fige
     * avant le verrou. L'écriture doit porter sur la ligne verrouillée, dont la garde du modèle voit
     * `pending_signature` et défige ; sur l'instance liée (`draft`), le contrat resterait figé sur
     * un terme qui n'est plus celui du bail.
     */
    public function test_a_patch_racing_a_signature_request_unfreezes_the_contract(): void
    {
        $lease = $this->signableLease(['late_fee_percent' => 5]);
        app(LeaseSignatureService::class)->request($lease, $lease->landlord);
        $this->assertNotNull($lease->fresh()->contract_sha256);
        Lease::query()->whereKey($lease->id)->update(['status' => LeaseStatus::Draft->value]);
        $requested = false;
        Lease::retrieved(function (Lease $model) use ($lease, &$requested): void {
            if (! $requested && $model->id === $lease->id && $model->status === LeaseStatus::Draft) {
                $requested = true;
                Lease::query()->whereKey($lease->id)->update(['status' => LeaseStatus::PendingSignature->value]);
            }
        });
        Sanctum::actingAs($lease->landlord);

        $this->patchJson("/api/leases/{$lease->id}", ['late_fee_percent' => 40])->assertOk();

        $this->assertTrue($requested);
        $fresh = $lease->fresh();
        $this->assertEquals(40, (float) $fresh->late_fee_percent);
        $this->assertNull($fresh->contract_sha256, 'le contrat figé imprime encore 5 %');
    }

    // ── VERIF-596 passe 5 (m-f) — les mutations que la course seule attrapait ────────────────────

    /**
     * P5-MT.3, P5-mc.3, P5-mc.4 — la résiliation, l'ajout et le retrait d'un garant relisent le bail
     * SOUS verrou. Sans `FOR UPDATE`, la course réelle gagnait (3/7, 1/7, 2/7) : bail activé résilié
     * sans indemnité, bail actif défigé.
     */
    public function test_termination_and_guarantor_routes_read_the_lease_for_update(): void
    {
        $lease = $this->lease(['status' => LeaseStatus::Active, 'monthly_rent' => 100_000, 'end_date' => now()->addMonths(10)->toDateString()]);
        $guarantor = Guarantor::factory()->create(['added_by_id' => $lease->landlord_id]);
        Sanctum::actingAs($lease->landlord);

        $seen = [];
        $before = 0;
        $locks = [];
        DB::listen(function (QueryExecuted $query) use (&$locks): void {
            if (preg_match('/from "leases" .*for update/i', $query->sql)) {
                $locks[] = $query->sql;
            }
        });

        // TCK-607 (n3) — sur ce bail actif, le refus (409) tombe APRÈS le verrou : c'est lui qui juge.
        $this->postJson("/api/leases/{$lease->id}/guarantors", ['guarantor_id' => $guarantor->id])->assertStatus(409);
        $seen['POST guarantors'] = count($locks) - $before;
        $before = count($locks);

        $this->deleteJson("/api/leases/{$lease->id}/guarantors/{$guarantor->id}")->assertStatus(409);
        $seen['DELETE guarantors'] = count($locks) - $before;
        $before = count($locks);

        $this->depart($lease)->assertCreated();
        $seen['POST early-termination'] = count($locks) - $before;

        foreach ($seen as $route => $count) {
            $this->assertGreaterThan(0, $count, "aucun select … from \"leases\" … for update pendant {$route}");
        }
    }

    /**
     * P5-MT.4 — la ligne verrouillée est déjà `terminated`, l'instance liée encore `active` : la
     * seconde résiliation rend 422. Jugée sur l'instance liée, elle rendait 200 et réécrivait la
     * première (date, auteur, motif).
     */
    public function test_a_termination_of_a_lease_terminated_since_binding_is_refused(): void
    {
        $lease = $this->lease(['status' => LeaseStatus::Active, 'monthly_rent' => 100_000, 'end_date' => now()->addMonths(10)->toDateString()]);
        $terminatedAt = now()->subHour()->startOfSecond();
        $slipped = false;
        Lease::retrieved(function (Lease $model) use ($lease, $terminatedAt, &$slipped): void {
            if (! $slipped && $model->id === $lease->id && $model->status === LeaseStatus::Active) {
                $slipped = true;
                Lease::query()->whereKey($lease->id)->update([
                    'status' => LeaseStatus::Terminated->value,
                    'terminated_at' => $terminatedAt,
                    'termination_reason' => 'première résiliation',
                ]);
            }
        });
        Sanctum::actingAs($lease->landlord);

        $this->depart($lease)->assertStatus(422)->assertJsonValidationErrors(['status']);

        $this->assertTrue($slipped);
        $fresh = $lease->fresh();
        $this->assertSame('première résiliation', $fresh->termination_reason);
        $this->assertSame($terminatedAt->toIso8601String(), $fresh->terminated_at->toIso8601String());
        $this->assertNull($fresh->early_termination_invoice_id);
    }

    /**
     * P5-md.5 — un parent figé par ses SEULES colonnes : l'enfant d'un renouvellement sans changement
     * naît actif, avec les termes d'exécution recopiés (et, depuis P140.01, son contrat figé). Le renouveler ensuite à
     * +50 % reste un avenant : `pending_signature`. Jugé sur l'empreinte seule, le contournement
     * de m-d en deux temps rouvrait (`active`, sans signature).
     */
    public function test_a_parent_frozen_by_its_columns_only_still_requires_a_signature(): void
    {
        $parent = $this->signedParent(['rent_review_max_pct' => 10]);
        $child = $this->renew($parent);
        $this->assertSame(LeaseStatus::Active, $child->status);
        // P140.01 (TCK-1788) — l'enfant né actif a désormais son contrat figé à sa naissance.
        $this->assertNotNull($child->contract_sha256);
        $this->assertSame(10.0, (float) $child->rent_review_max_pct);

        $grandChild = $this->renew($child, ['monthly_rent' => 150_000, 'end_date' => now()->addYears(10)->toDateString()]);

        $this->assertSame(LeaseStatus::PendingSignature, $grandChild->status);
        $this->assertNull($grandChild->signed_at);
    }

    /**
     * TCK-3784 (P326.08, ADR-0151 § 7) — le contrat d'une vente dit une vente : ses mots, et aucune ligne de location. Celui
     * d'une location garde ses mots et ses lignes.
     */
    public function test_a_sale_prints_a_contract_of_sale_without_any_rental_line(): void
    {
        $termes = [
            'deposit_amount' => 5_000_000, 'monthly_rent' => 300_000, 'monthly_charges' => 10_000, 'late_fee_percent' => 5, 'payment_day' => 5,
            'start_date' => '2026-12-25', 'end_date' => '2027-12-24', 'renewal_date' => '2027-12-25', 'terms' => 'Clauses générales A.',
        ];
        $lignes = fn (Lease $contrat): string => html_entity_decode($this->render($contrat), ENT_QUOTES);
        $deVente = ['<h1>Contrat de vente</h1>', '<th>Vendeur</th>', '<th>Acheteur</th>', 'Bien vendu', 'Prix de vente', '<th>Acompte</th>', '<th>Date de la vente</th>', '25/12/2026', 'Le vendeur', "L'acheteur", 'Clauses générales A.'];
        $deLocation = ['Contrat de bail', 'Bailleur', 'Locataire', 'Bien loué', 'Loyer', 'Charges', 'Dépôt de garantie', 'Fréquence', 'Jour de paiement', 'Pénalité de retard', '<th>Début</th>', '<th>Fin</th>', 'renouvellement', 'Préavis', 'Indemnité', 'Révision', 'Le bailleur', 'Le locataire'];

        $vente = $lignes($this->lease($termes + ['type' => LeaseType::Sale, 'sale_price' => 45_000_000]));
        foreach ($deVente as $ligne) {
            $this->assertStringContainsString($ligne, $vente);
        }
        foreach ([...$deLocation, '24/12/2027'] as $ligne) {
            $this->assertStringNotContainsStringIgnoringCase($ligne, $vente);
        }
        $this->assertStringNotContainsString('Acompte', $lignes($this->lease(['type' => LeaseType::Sale, 'sale_price' => 45_000_000, 'deposit_amount' => null])));

        $location = $lignes($this->lease($termes));
        foreach ($deLocation as $ligne) {
            $this->assertStringContainsString($ligne, $location);
        }
        foreach (array_diff($deVente, ['25/12/2026', 'Clauses générales A.']) as $ligne) {
            $this->assertStringNotContainsString($ligne, $location);
        }
    }

    /** Le titre et l'étiquette du document, sur les trois rendus : le contrat figé, lu à la volée, et l'aperçu. */
    #[TestWith(['sale', 'Contrat de vente', 'Vente', 'Aperçu du contrat de vente'])]
    #[TestWith(['residential_rent', 'Contrat de bail', 'Bail', 'Aperçu du contrat de bail'])]
    public function test_the_document_is_titled_after_the_contract(string $type, string $titre, string $etiquette, string $apercu): void
    {
        $bail = $this->signableLease(['type' => $type, 'sale_price' => $type === 'sale' ? 45_000_000 : null, 'end_date' => null]);
        // L'aperçu juge comme la création : le locataire est une fiche de l'agence du bien.
        $bail->tenant->update(['agency_id' => $bail->property->agency_id]);
        $rendus = [];
        $this->mock(DocumentPdfService::class, function ($mock) use (&$rendus): void {
            $retenir = function (string $vue, array $donnees) use (&$rendus): void {
                $rendus[] = [$donnees['title'], $donnees['document_label']];
            };
            $mock->shouldReceive('render')->andReturnUsing(function (string $vue, array $donnees) use ($retenir): string {
                $retenir($vue, $donnees);

                return 'contrat';
            });
            $mock->shouldReceive('stream')->andReturnUsing(function (string $vue, array $donnees) use ($retenir) {
                $retenir($vue, $donnees);

                return response('contrat');
            });
        });
        Sanctum::actingAs($bail->landlord);

        $this->get("/api/leases/{$bail->id}/contract/pdf")->assertOk();
        app(LeaseSignatureService::class)->request($bail->fresh(), $bail->landlord);
        $this->postJson('/api/leases/contract-preview', [
            'property_id' => $bail->property_id, 'tenant_id' => $bail->tenant_id, 'type' => $type, 'start_date' => now()->toDateString(),
        ] + ($type === 'sale' ? ['sale_price' => 45_000_000] : ['monthly_rent' => 200_000]))->assertOk();

        $this->assertSame([["{$titre} {$bail->reference_number}", $etiquette], ["{$titre} {$bail->reference_number}", $etiquette], [$apercu, $etiquette]], $rendus);
    }

    /** P392.02 — un prix de vente resté sur une location s'imprimait au-dessus du loyer. */
    public function test_a_rental_never_prints_a_sale_price(): void
    {
        $this->assertStringNotContainsString('Prix de vente', $this->render($this->lease(['type' => 'residential_rent', 'sale_price' => 50_000_000, 'monthly_rent' => 100_000])->fresh()));
    }

    /** P392.01, P392.03 — deux lignes du contrat ne se contredisent pas une fois figé, par code comme sur papier. */
    public function test_a_contradictory_draft_is_not_frozen(): void
    {
        $bientot = ['start_date' => now()->addDays(5)->toDateString()];
        $saisonnier = $this->signableLease(['type' => 'seasonal_rent', 'end_date' => null] + $bientot);
        $memePersonne = $this->signableLease($bientot);
        $memePersonne->tenant->forceFill(['user_id' => $memePersonne->landlord_id])->save();
        $garantDeLuiMeme = $this->signableLease($bientot);
        $locataire = $garantDeLuiMeme->tenant;
        $locataire->forceFill(['first_name' => 'Awa', 'last_name' => 'Diop', 'phone' => '+221771234567'])->save();
        $garantDeLuiMeme->guarantors()->attach(Guarantor::factory()->create(['first_name' => 'awa', 'last_name' => 'DIOP', 'phone' => '77 123 45 67', 'email' => null])->id);

        foreach ([[$saisonnier, 'lease_signature.seasonal_without_end'], [$memePersonne, 'lease.tenant_is_landlord'], [$garantDeLuiMeme, 'lease.guarantor_is_tenant']] as [$bail, $code]) {
            $this->actingAs($bail->landlord, 'sanctum');
            $this->postJson("/api/leases/{$bail->id}/signature-request")->assertStatus(422)->assertJsonPath('code', $code);
            $this->postJson("/api/leases/{$bail->id}/activate", ['contract' => UploadedFile::fake()->create('bail.pdf', 10, 'application/pdf')])
                ->assertStatus(422)->assertJsonPath('code', $code);
            $this->assertNull($bail->fresh()->contract_sha256);
        }
    }

    public function test_a_guarantor_of_the_same_family_is_kept(): void
    {
        $bail = $this->signableLease();
        $bail->tenant->forceFill(['first_name' => 'Awa', 'last_name' => 'Diop', 'phone' => '+221771234567'])->save();
        $this->actingAs($bail->landlord, 'sanctum');

        $this->postJson("/api/leases/{$bail->id}/guarantors", ['first_name' => 'Moussa', 'last_name' => 'Diop', 'phone' => '+221771234567'])->assertCreated();
        $this->postJson("/api/leases/{$bail->id}/guarantors", ['first_name' => 'Awa', 'last_name' => 'Diop', 'phone' => '+221771234567'])
            ->assertStatus(422)->assertJsonPath('code', 'lease.guarantor_is_tenant');
    }

    /** P392.01, P392.02 — à la création, à la modification et au renouvellement. */
    public function test_a_seasonal_rental_has_an_end_and_a_rental_has_no_sale_price(): void
    {
        $agence = Agency::factory()->create();
        $bailleur = User::factory()->withOwnerProfile($agence)->create();
        $this->actingAs($bailleur, 'sanctum');
        $corps = ['property_id' => Property::factory()->published()->create(['user_id' => $bailleur->id, 'agency_id' => $agence->id])->id,
            'tenant_id' => Customer::factory()->create(['added_by_id' => $bailleur->id, 'agency_id' => $agence->id])->id,
            'type' => 'seasonal_rent', 'start_date' => '2027-01-01', 'monthly_rent' => 100_000, 'deposit_amount' => 0, 'sale_price' => 50_000_000];

        $this->postJson('/api/leases', $corps)->assertStatus(422)->assertJsonValidationErrors('end_date');
        $id = $this->postJson('/api/leases', $corps + ['end_date' => '2027-03-31'])->assertCreated()->json('data.id');
        $this->assertNull(Lease::query()->findOrFail($id)->sale_price);
        $this->patchJson("/api/leases/{$id}", ['end_date' => null])->assertStatus(422)->assertJsonValidationErrors('end_date');

        Lease::query()->findOrFail($id)->forceFill(['status' => 'active'])->save();
        $this->postJson("/api/leases/{$id}/renew", [])->assertStatus(422)->assertJsonValidationErrors('end_date');
        $this->postJson("/api/leases/{$id}/renew", ['end_date' => '2027-06-30', 'monthly_rent' => 0])->assertStatus(422)->assertJsonValidationErrors('monthly_rent');
    }
}
