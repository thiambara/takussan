<?php

namespace Tests\Feature\Messaging\Boite;

use App\Models\Conversation;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\PaymentStatus;
use App\Models\Inventory;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\Message;
use App\Models\Property;
use App\Models\PropertyVisit;
use App\Models\User;
use App\Services\Inventory\InventorySignatureService;
use App\Services\Lease\EarlyTerminationService;
use App\Services\Lease\LeaseRenewalService;
use App\Services\Messaging\FilDeLObjet;
use App\Services\Messaging\PropertyConversationResolver;
use App\Services\Messaging\SallesDuFil;
use App\Services\Model\InventoryService;
use App\Services\Visit\GestesDeLaVisite;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\ApiTestCase;
use Tests\Support\ScenesDeSalles;

/**
 * TCK-2967 (ADR-0128 § 7) — les objets qui ne disaient pas la fin de ce qu'ils attendaient la disent :
 *
 * - l'état des lieux : à chaque signature, `inventory.signed_by_party` clôt l'attente du signataire et
 *   attend les parties qui doivent encore signer ; signé par tous, `inventory.signed` clôt tout ;
 * - contesté, `inventory.disputed` clôt les deux attentes (TCK-3743) ;
 * - une échéance que la sortie du bail ou son renouvellement annule : `lease_payment.cancelled` (TCK-3743) ;
 * - la visite annulée : `visit.cancelled` clôt `visit.rescheduled`.
 *
 * Écrits par les chemins réels (signature, annulation), lus comme le lecteur les lit (`action_attendue`,
 * sa file). L'intervention annulée : `CloturesDesGestesTest`.
 */
class CloturesDesObjetsTest extends ApiTestCase
{
    use RefreshDatabase, ScenesDeSalles;

    private const SIGNATURE = 'data:image/png;base64,iVBORw0KGgo=';

    /** @return array<string, bool> code → `action_attendue` pour `$lecteur`, sur les événements de `$objet` */
    private function attendus(User $lecteur, Conversation $fil, Model $objet): array
    {
        Sanctum::actingAs($lecteur);

        $attendus = collect($this->getJson("/api/conversations/{$fil->id}/messages")->assertOk()->json('data'))
            ->filter(fn (array $m) => ($m['metadata']['object']['id'] ?? null) === $objet->getKey())
            ->mapWithKeys(fn (array $m) => [$m['metadata']['code'] => $m['action_attendue']])
            ->all();
        ksort($attendus);

        return $attendus;
    }

    private function file(User $lecteur, Conversation $fil): string
    {
        Sanctum::actingAs($lecteur);

        return collect($this->getJson('/api/conversations?per_page=100')->assertOk()->json('data'))->firstWhere('id', $fil->id)['file'];
    }

    private function dernier(Conversation $fil, string $code): Message
    {
        return $fil->messages()->where('content', $code)->latest('id')->firstOrFail();
    }

    public function test_chaque_signature_clot_l_attente_du_signataire_et_garde_celle_des_autres(): void
    {
        $s = $this->sceneDuBail();
        $salle = app(SallesDuFil::class)->salleDe($s['lease']);
        $inventaire = Inventory::factory()->create([
            'lease_id' => $s['lease']->id,
            'property_id' => $s['property']->id,
            'tenant_id' => $s['customer']->id,
            'conducted_by' => $s['agent']->id,
        ]);
        app(InventoryService::class)->submit($inventaire, $s['agent']);
        $this->assertSame('vous', $this->file($s['tenant'], $salle));
        $this->travel(1)->seconds();

        app(InventorySignatureService::class)->sign($inventaire->refresh(), $s['tenant'], 'tenant', self::SIGNATURE);

        $signe = $this->dernier($salle, 'inventory.signed_by_party');
        $this->assertSame(['type' => 'move_in', 'party' => 'tenant'], $signe->metadata['data']);
        $this->assertNotContains($s['tenant']->id, $signe->metadata['action_for']);
        $this->assertContains($s['landlord']->id, $signe->metadata['action_for']);
        $this->assertSame(['inventory.awaiting_signature' => false, 'inventory.signed_by_party' => false], $this->attendus($s['tenant'], $salle, $inventaire));
        $this->assertNotSame('vous', $this->file($s['tenant'], $salle), 'le locataire qui a signé n\'est plus attendu');
        $this->assertSame(['inventory.awaiting_signature' => false, 'inventory.signed_by_party' => true], $this->attendus($s['landlord'], $salle, $inventaire));
        $this->assertSame('vous', $this->file($s['landlord'], $salle), 'le bailleur doit encore signer');

        $this->travel(1)->seconds();
        app(InventorySignatureService::class)->sign($inventaire->refresh(), $s['landlord'], 'landlord', self::SIGNATURE);

        $this->assertSame([], $this->dernier($salle, 'inventory.signed')->metadata['action_for']);
        $this->assertNotContains(true, $this->attendus($s['landlord'], $salle, $inventaire));
        $this->assertNotSame('vous', $this->file($s['landlord'], $salle));
    }

    /** TCK-3553 (P289.02) — revenu en brouillon, l'état des lieux n'attend plus personne, jusqu'à la soumission suivante. */
    public function test_l_etat_des_lieux_remis_en_brouillon_n_attend_plus_de_signature(): void
    {
        $s = $this->sceneDuBail();
        $salle = app(SallesDuFil::class)->salleDe($s['lease']);
        $inventaire = Inventory::factory()->create([
            'lease_id' => $s['lease']->id,
            'property_id' => $s['property']->id,
            'tenant_id' => $s['customer']->id,
            'conducted_by' => $s['agent']->id,
        ]);
        app(InventoryService::class)->submit($inventaire, $s['agent']);
        $this->travel(1)->seconds();
        app(InventorySignatureService::class)->sign($inventaire->refresh(), $s['tenant'], 'tenant', self::SIGNATURE);
        $this->assertSame('vous', $this->file($s['landlord'], $salle));
        $this->travel(1)->seconds();

        app(InventoryService::class)->returnToDraft($inventaire->refresh(), $s['agent']);

        $this->assertSame(['type' => 'move_in'], $this->dernier($salle, 'inventory.returned_to_draft')->metadata['data']);
        $this->assertNotContains(true, $this->attendus($s['landlord'], $salle, $inventaire));
        $this->assertNotSame('vous', $this->file($s['landlord'], $salle));
    }

    /** TCK-3743 (P321.02) — contesté, l'état des lieux ne se signe plus : le fil n'attend plus personne. */
    #[DataProvider('avantOuApresUneSignature')]
    public function test_l_etat_des_lieux_conteste_n_attend_plus_de_signature(bool $locataireASigne): void
    {
        $s = $this->sceneDuBail();
        $salle = app(SallesDuFil::class)->salleDe($s['lease']);
        $inventaire = Inventory::factory()->create([
            'lease_id' => $s['lease']->id,
            'property_id' => $s['property']->id,
            'tenant_id' => $s['customer']->id,
            'conducted_by' => $s['agent']->id,
        ]);
        app(InventoryService::class)->submit($inventaire, $s['agent']);
        if ($locataireASigne) {
            app(InventorySignatureService::class)->sign($inventaire->refresh(), $s['tenant'], 'tenant', self::SIGNATURE);
        }
        $this->assertSame('vous', $this->file($s['landlord'], $salle));

        app(InventoryService::class)->dispute($inventaire->refresh(), 'MOTIF-LIBRE', $s['tenant']);

        $this->assertSame(['type' => 'move_in'], $this->dernier($salle, 'inventory.disputed')->metadata['data']);
        foreach (['tenant', 'landlord', 'agent'] as $partie) {
            $this->assertNotContains(true, $this->attendus($s[$partie], $salle, $inventaire), $partie);
            $this->assertNotSame('vous', $this->file($s[$partie], $salle), $partie);
        }
    }

    /** @return array<string, array{bool}> */
    public static function avantOuApresUneSignature(): array
    {
        return ['avant toute signature' => [false], 'après celle du locataire' => [true]];
    }

    /**
     * TCK-3743 (P321.02) — la sortie du bail annule des échéances : le fil le dit pour celles qu'il avait annoncées,
     * caution comprise, et pour elles seules.
     */
    public function test_l_echeance_annulee_par_la_resiliation_n_attend_plus_le_locataire(): void
    {
        $s = $this->sceneDuBail();
        $salle = app(SallesDuFil::class)->salleDe($s['lease']);
        $loyer = $this->echeanceAnnoncee($s['lease'], LeasePaymentType::Rent);
        $caution = $this->echeanceAnnoncee($s['lease'], LeasePaymentType::Deposit);
        $jamaisDite = $this->echeance($s['lease'], LeasePaymentType::Rent, 40);
        $this->assertSame('vous', $this->file($s['tenant'], $salle));

        $s['lease']->forceFill(['status' => LeaseStatus::Terminating, 'early_termination_effective_date' => now()->toDateString()])->save();
        app(EarlyTerminationService::class)->confirm($s['lease'], $s['agent']);

        $this->assertAnnuleesDansLeFil($salle, $s['tenant'], [$loyer, $caution]);
        $this->assertSame(PaymentStatus::Cancelled, $jamaisDite->refresh()->status);
    }

    /** TCK-3743 (P321.02) — le renouvellement reprend le reste de l'échéancier : même clôture, avant `lease.renewed`. */
    public function test_l_echeance_annulee_par_le_renouvellement_n_attend_plus_le_locataire(): void
    {
        $s = $this->sceneDuBail(['start_date' => now()->subYear()->toDateString(), 'end_date' => now()->addMonths(2)->toDateString()]);
        $salle = app(SallesDuFil::class)->salleDe($s['lease']);
        $loyer = $this->echeanceAnnoncee($s['lease'], LeasePaymentType::Rent);
        $jamaisDite = $this->echeance($s['lease'], LeasePaymentType::Rent, 40);

        app(LeaseRenewalService::class)->renew($s['lease']->fresh(), ['start_date' => now()->addDay()->toDateString()], $s['agent']);

        $this->assertAnnuleesDansLeFil($salle, $s['tenant'], [$loyer]);
        $this->assertSame(PaymentStatus::Cancelled, $jamaisDite->refresh()->status);
        $this->assertLessThan($this->dernier($salle, 'lease.renewed')->id, $this->dernier($salle, 'lease_payment.cancelled')->id);
    }

    private function echeance(Lease $bail, LeasePaymentType $type, int $jours): LeasePayment
    {
        return LeasePayment::factory()->create([
            'lease_id' => $bail->id,
            'payer_id' => $bail->tenant_id,
            'payment_type' => $type,
            'status' => PaymentStatus::Pending,
            'due_date' => now()->addDays($jours)->toDateString(),
            'period_start' => now()->addDays($jours)->toDateString(),
            'period_end' => now()->addDays($jours + 29)->toDateString(),
        ]);
    }

    private function echeanceAnnoncee(Lease $bail, LeasePaymentType $type): LeasePayment
    {
        $echeance = $this->echeance($bail, $type, 3);
        app(FilDeLObjet::class)->parler($echeance, 'lease_payment.due_soon', ['due_date' => $echeance->due_date->toDateString()],
            fn (User $participant): bool => $participant->id === $bail->tenant->user_id);

        return $echeance;
    }

    /** @param list<LeasePayment> $echeances */
    private function assertAnnuleesDansLeFil(Conversation $salle, User $locataire, array $echeances): void
    {
        $evenements = $salle->messages()->where('content', 'lease_payment.cancelled')->orderBy('id')->get();
        $this->assertSame(
            array_map(fn (LeasePayment $e) => [$e->id, ['due_date' => $e->due_date->toDateString()], []], $echeances),
            $evenements->map(fn (Message $m) => [$m->metadata['object']['id'], $m->metadata['data'], $m->metadata['action_for']])->all(),
        );
        foreach ($echeances as $echeance) {
            $this->assertSame(PaymentStatus::Cancelled, $echeance->refresh()->status);
            $this->assertNotContains(true, $this->attendus($locataire, $salle, $echeance));
        }
        $this->assertNotSame('vous', $this->file($locataire, $salle));
    }

    public function test_la_visite_annulee_clot_l_autre_moment_propose(): void
    {
        $proprietaire = User::factory()->create();
        $prospect = User::factory()->create();
        $bien = Property::factory()->create(['user_id' => $proprietaire->id, 'agency_id' => null]);
        $visite = PropertyVisit::factory()->create(['property_id' => $bien->id, 'visitor_id' => $prospect->id, 'scheduled_at' => now()->addDays(3)->setTime(11, 0)]);
        $fil = app(PropertyConversationResolver::class)->firstOrCreate($bien, $prospect, $proprietaire);
        // TCK-3005 — les gestes par leur seul chemin : le prospect propose, puis annule.
        app(GestesDeLaVisite::class)->proposerUnCreneau($prospect, $visite->refresh(), now()->addDays(6)->setTime(15, 0)->toImmutable());
        $this->assertTrue($this->attendus($proprietaire, $fil, $visite)['visit.rescheduled']);
        $this->travel(1)->seconds();

        app(GestesDeLaVisite::class)->annuler($prospect, $visite->refresh(), null);

        $this->assertSame([], $this->dernier($fil, 'visit.cancelled')->metadata['action_for']);
        $this->assertSame(['visit.cancelled' => false, 'visit.rescheduled' => false], $this->attendus($proprietaire, $fil, $visite));
        $this->assertNotSame('vous', $this->file($proprietaire, $fil));
    }
}
