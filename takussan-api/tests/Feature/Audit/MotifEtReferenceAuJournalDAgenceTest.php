<?php

namespace Tests\Feature\Audit;

use App\Models\Agency;
use App\Models\CommissionEntry;
use App\Models\Lease;
use App\Models\Property;
use App\Models\Review;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\ApiTestCase;
use Tests\Concerns\CreatesAgencyMembers;

/**
 * TCK-4022 (P348.03 ; ADR-0044, amendement « ce que l'agence lit au journal », point 3) — la liste sert le motif et la
 * référence de paiement de chaque ligne, qu'ils soient dans `properties` ou dans `attribute_changes`, et jamais le
 * motif interne d'un geste de la plateforme.
 */
class MotifEtReferenceAuJournalDAgenceTest extends ApiTestCase
{
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private Agency $agence;

    private User $admin;

    private Property $bien;

    protected function setUp(): void
    {
        parent::setUp();
        $this->agence = Agency::factory()->create();
        $this->admin = $this->agencyAdmin($this->agence);
        $this->bien = Property::factory()->published()->create(['agency_id' => $this->agence->id]);
    }

    /** @return array{?string, ?string, ?string} motif, code, référence de la dernière ligne de cet événement sur ce sujet */
    private function lu(string $evenement, string $sujet): array
    {
        $this->actingAsApi($this->admin);
        $ligne = collect($this->apiGet('/api/audit-log?per_page=100')->assertOk()->json('data'))
            ->where('event', $evenement)->where('subject_type', $sujet)->sortByDesc('id')->first();
        $this->assertNotNull($ligne, "aucune ligne « {$evenement} »");
        $this->assertArrayNotHasKey('attribute_changes', $ligne, 'rien d’autre du contenu de l’événement');

        return [$ligne['reason'], $ligne['reason_code'], $ligne['payment_reference']];
    }

    private function commission(): CommissionEntry
    {
        return CommissionEntry::factory()->create([
            'agency_id' => $this->agence->id, 'amount' => 75_000, 'earned_at' => now()->subDays(10),
            'lease_id' => Lease::factory()->create(['agency_id' => $this->agence->id])->id,
            'beneficiary_id' => $this->agencyAgent($this->agence)->id,
        ]);
    }

    public function test_un_avis_supprime_dit_son_motif(): void
    {
        $avis = Review::factory()->create(['agency_id' => $this->agence->id, 'reviewable_type' => Property::class, 'reviewable_id' => $this->bien->id]);
        $this->actingWithStepUp($this->admin);
        $this->patchJson("/api/reviews/{$avis->id}/moderate", ['decision' => 'delete', 'reason_code' => 'offensive', 'reason' => 'Insulte envers un agent.'])->assertSuccessful();

        $this->assertSame(['Insulte envers un agent.', 'offensive', null], $this->lu('review.removed', Review::class));
    }

    public function test_une_commission_annulee_dit_son_motif_range_dans_l_avant_apres(): void
    {
        $ligne = $this->commission();
        $this->actingWithStepUp($this->admin);
        $this->postJson("/api/commissions/{$ligne->id}/cancel", ['reason_code' => 'other', 'reason' => 'Doublon de saisie.'])->assertOk();

        $this->assertSame(['Doublon de saisie.', 'other', null], $this->lu('updated', CommissionEntry::class));
    }

    /** Le motif du geste, jamais celui de l'annulation effacée que la même ligne garde. */
    public function test_une_commission_remise_a_payer_dit_son_motif_et_la_reference_du_paiement(): void
    {
        $payee = $this->commission();
        $this->actingWithStepUp($this->admin);
        $this->postJson("/api/commissions/{$payee->id}/mark-paid", ['payment_method' => 'wave', 'payment_reference' => 'W-778'])->assertOk();
        $this->assertSame([null, null, 'W-778'], $this->lu('updated', CommissionEntry::class));
        $this->postJson("/api/commissions/{$payee->id}/reopen", ['reason' => 'Payée au mauvais agent.'])->assertOk();
        $this->assertSame(['Payée au mauvais agent.', null, 'W-778'], $this->lu('commission.reopened', CommissionEntry::class));

        $annulee = $this->commission();
        $this->postJson("/api/commissions/{$annulee->id}/cancel", ['reason_code' => 'wrong_beneficiary'])->assertOk();
        $this->postJson("/api/commissions/{$annulee->id}/reopen", ['reason' => 'Annulée à tort.'])->assertOk();
        $this->assertSame(['Annulée à tort.', null, null], $this->lu('commission.reopened', CommissionEntry::class));
    }

    public function test_le_motif_interne_de_la_plateforme_n_est_pas_servi_le_motif_transmis_si(): void
    {
        $operateur = User::factory()->create();
        $this->materializeRoleProfile($operateur, 'super_admin');
        activity('Agency')->performedOn($this->agence)->causedBy($operateur)->withProperties(['reason' => 'INTERNE-credits', 'amount' => 5])
            ->event('super_admin_credits_adjusted')->log('x');
        activity('Agency')->performedOn($this->agence)->causedBy($operateur)->withProperties(['reason' => 'Impayé depuis trois mois.'])
            ->event('super_admin_agency_suspended')->log('x');
        activity('Property')->performedOn($this->bien)->causedBy($operateur)
            ->withChanges(['attributes' => ['rejection_reason' => 'INTERNE-retrait', 'rejection_reason_code' => 'fraud'], 'old' => []])
            ->event('updated')->log('updated');

        $this->assertSame([null, null, null], $this->lu('super_admin_credits_adjusted', Agency::class));
        $this->assertSame(['Impayé depuis trois mois.', null, null], $this->lu('super_admin_agency_suspended', Agency::class));
        $this->assertSame([null, 'fraud', null], $this->lu('updated', Property::class));
        $this->assertStringNotContainsString('INTERNE-', $this->apiGet('/api/audit-log?per_page=100')->getContent());
    }

    /** Un motif choisi dans une liste est un code : l'écran le traduit, il ne se sert jamais comme une phrase. */
    public function test_un_motif_code_se_sert_comme_un_code(): void
    {
        foreach ([
            ['payment_ignored', ['reason' => 'other', 'note' => 'Réglé en main propre.'], ['Réglé en main propre.', 'other', null]],
            ['payment_unignored', ['reason' => 'cash_kept', 'note' => null], [null, 'cash_kept', null]],
            ['booking_expired', ['reason' => 'auto'], [null, 'auto', null]],
            ['maintenance.cancelled_property_deleted', ['reason' => 'property_deleted'], [null, 'property_deleted', null]],
            ['sans_rien', ['amount' => 3, 'reason' => '  '], [null, null, null]],
            ['un_mot', ['reason' => 'doublon'], ['doublon', null, null]],
        ] as [$evenement, $contenu, $attendu]) {
            activity('Property')->performedOn($this->bien)->causedBy($this->admin)->withProperties($contenu)->event($evenement)->log('x');
            $this->assertSame($attendu, $this->lu($evenement, Property::class), $evenement);
        }
    }
}
