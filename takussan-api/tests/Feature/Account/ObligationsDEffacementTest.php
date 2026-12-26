<?php

namespace Tests\Feature\Account;

use App\Models\AccountDeletionRequest;
use App\Models\Agency;
use App\Models\Booking;
use App\Models\Customer;
use App\Models\Enums\AccountDeletionOrigin;
use App\Models\Enums\AgencyStatus;
use App\Models\Enums\BookingKind;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\InvoiceStatus;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\OwnerProfileStatus;
use App\Models\Enums\PaymentStatus;
use App\Models\Enums\PlatformProfileLevel;
use App\Models\Enums\UserStatus;
use App\Models\Invoice;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\User;
use App\Services\Account\AccountDeletionService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\ApiTestCase;
use Tests\Concerns\BuildsMoneyOut;
use Tests\Support\FabriqueDemandesEtVisites;
use Tests\Support\OperateursPlateforme;

/**
 * ADR-0048, amendement du 2026-12-26 — ce qui retient l'effacement d'un compte, pour la personne qui le demande comme
 * pour la plateforme. L'argent que l'agence doit au partant ou à un tiers : {@see EffacementEtArgentDeLAgenceTest}.
 */
class ObligationsDEffacementTest extends ApiTestCase
{
    use BuildsMoneyOut;
    use FabriqueDemandesEtVisites;
    use OperateursPlateforme;
    use RefreshDatabase;

    private const MOTIF = 'Fraude signalée, dossier 2026-345.';

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
    }

    /** @return list<array{0: string, 1: int}> */
    private function obligations(User $user, bool $parLaPlateforme = false): array
    {
        return array_map(
            fn (array $o): array => [$o['type'], $o['id']],
            app(AccountDeletionService::class)->collectOpenObligations($user->fresh(), $parLaPlateforme),
        );
    }

    private function reservation(Agency $agence, User $auteur, Customer $client): Booking
    {
        return Booking::factory()->confirmed()->create([
            'property_id' => $this->bienDe($agence)->id,
            'agency_id' => $agence->id,
            'customer_id' => $client->id,
            'created_by_id' => $auteur->id,
            'kind' => BookingKind::Application,
        ]);
    }

    /** @return iterable<string, array{string}> */
    public static function etatsDeLAgent(): iterable
    {
        yield 'actif' => ['actif'];
        yield 'bloqué' => ['bloqué'];
        yield 'retiré de l’agence' => ['retiré'];
    }

    /** P345.01 (TCK-3979) — la réservation est celle du client : le personnel qui l'a saisie n'est pas retenu. */
    #[DataProvider('etatsDeLAgent')]
    public function test_la_reservation_saisie_pour_un_client_retient_le_client_et_pas_l_agent(string $etat): void
    {
        $agence = $this->agence();
        $agent = $this->personnel($agence);
        $client = $this->client();
        $reservation = $this->reservation($agence, $agent, $this->ficheClient($agence, $client));
        if ($etat === 'bloqué') {
            $agent->forceFill(['status' => UserStatus::Blocked])->save();
        }
        if ($etat === 'retiré') {
            $agent->agentProfiles()->delete();
        }

        foreach ([false, true] as $parLaPlateforme) {
            $this->assertSame([], $this->obligations($agent, $parLaPlateforme));
            $this->assertSame([['booking', $reservation->id]], $this->obligations($client, $parLaPlateforme));
        }

        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);
        $this->postJson("/api/admin/users/{$agent->id}/erase", ['reason' => self::MOTIF])->assertStatus(202);
        $this->postJson("/api/admin/users/{$client->id}/erase", ['reason' => self::MOTIF])->assertStatus(422);

        $reservation->forceFill(['status' => BookingStatus::Completed])->save();
        $this->assertSame([], $this->obligations($client));
    }

    /** P345.01 — qui a réservé seul reste retenu, avec ou sans fiche reliée ; un agent, hors de son agence, est un client. */
    public function test_qui_a_reserve_seul_reste_retenu(): void
    {
        $agence = $this->agence();
        $client = $this->client();
        $parSaFiche = $this->reservation($agence, $client, $this->ficheClient($agence, $client));
        $this->assertSame([['booking', $parSaFiche->id]], $this->obligations($client));

        $sansFiche = $this->client();
        $anonyme = $this->reservation($agence, $sansFiche, $this->ficheClient($agence));
        $this->assertSame([['booking', $anonyme->id]], $this->obligations($sansFiche));

        $agentDAilleurs = $this->personnel($this->agence());
        $ailleurs = $this->reservation($agence, $agentDAilleurs, $this->ficheClient($agence));
        $this->assertSame([['booking', $ailleurs->id]], $this->obligations($agentDAilleurs));
    }

    /** P345.01 — la fiche d'un client sans compte ne retient personne du personnel. */
    public function test_la_reservation_d_un_client_sans_compte_ne_retient_pas_l_agent(): void
    {
        $agence = $this->agence();
        $agent = $this->personnel($agence);
        $this->reservation($agence, $agent, $this->ficheClient($agence));

        $this->assertSame([], $this->obligations($agent));
    }

    /**
     * Une agence fermée par l'effacement de son seul administrateur, qui avait saisi le bien : un bail en cours, un loyer en
     * retard et deux factures.
     *
     * @return array{0: Agency, 1: User, 2: Lease, 3: LeasePayment, 4: list<array{0: string, 1: int}>}
     */
    private function locataireDUneAgenceFermee(?User $bailleur = null, ?Agency $agence = null): array
    {
        $agence ??= $this->agence();
        $agence->forceFill(['status' => AgencyStatus::Active])->save();
        $admin = $this->personnel($agence, 'agency_admin');
        $locataire = $this->client();
        $fiche = $this->ficheClient($agence, $locataire);
        $bail = $this->leaseOf($agence, $bailleur ?? $admin);
        $bail->forceFill(['tenant_id' => $fiche->id])->save();
        $loyer = $this->leasePayment($bail, 150_000, status: PaymentStatus::Late);
        $loyer->forceFill(['payer_id' => $fiche->id])->save();
        $duBail = Invoice::factory()->create(['invoiceable_type' => Lease::class, 'invoiceable_id' => $bail->id, 'agency_id' => $agence->id, 'customer_id' => $fiche->id, 'status' => InvoiceStatus::Sent]);
        $libre = Invoice::factory()->create(['invoiceable_type' => null, 'invoiceable_id' => null, 'agency_id' => $agence->id, 'customer_id' => $fiche->id, 'status' => InvoiceStatus::Overdue]);

        $suppressions = app(AccountDeletionService::class);
        $suppressions->executeDeletion(AccountDeletionRequest::query()->create([
            'user_id' => $admin->id, 'requested_at' => now()->subDays(31), 'scheduled_for' => now()->subDay(), 'origin' => AccountDeletionOrigin::Platform,
        ]));
        $this->assertSame(AgencyStatus::Inactive, $agence->fresh()->status);

        return [$agence, $locataire, $bail, $loyer, [['lease', $bail->id], ['lease_payment', $loyer->id], ['invoice', $duBail->id], ['invoice', $libre->id]]];
    }

    /** P345.03 (TCK-3981) — plus personne n'encaisse ni ne clôt : le locataire part, et ses lignes comptables restent. */
    public function test_une_agence_fermee_et_vide_ne_retient_plus_son_locataire(): void
    {
        [, $locataire, $bail, $loyer] = $this->locataireDUneAgenceFermee();

        $this->assertSame([], $this->obligations($locataire));
        $locataire->forceFill(['password' => 'correct-horse'])->save();
        $this->actingAsApi($locataire->fresh())
            ->postJson('/api/auth/me/deletion-request', ['password' => 'correct-horse', 'reason_code' => 'privacy'])
            ->assertStatus(202);

        $this->assertSame([], $this->obligations($locataire, parLaPlateforme: true));
        app(AccountDeletionService::class)->executeDeletion(AccountDeletionRequest::query()->where('user_id', $locataire->id)->sole());
        $this->assertSoftDeleted('users', ['id' => $locataire->id]);
        $this->assertDatabaseHas('lease_payments', ['id' => $loyer->id, 'amount' => 150_000, 'status' => PaymentStatus::Late->value, 'deleted_at' => null]);
        $this->assertDatabaseHas('leases', ['id' => $bail->id, 'status' => LeaseStatus::Active->value]);
        $this->assertDatabaseHas('customers', ['id' => $bail->tenant_id, 'user_id' => null]);
    }

    /** @return iterable<string, array{string}> */
    public static function quiPeutEncoreSolder(): iterable
    {
        yield 'agence active' => ['active'];
        yield 'agence fermée qui garde un agent' => ['agent'];
    }

    /** P345.03 — témoins : quelqu'un peut encore solder ou clore, le locataire reste tenu. */
    #[DataProvider('quiPeutEncoreSolder')]
    public function test_une_agence_qui_a_encore_quelqu_un_retient_son_locataire(string $cas): void
    {
        [$agence, $locataire, , , $toutes] = $this->locataireDUneAgenceFermee();
        $cas === 'active' ? $agence->fresh()->forceFill(['status' => AgencyStatus::Active])->save() : $this->personnel($agence);

        foreach ([false, true] as $parLaPlateforme) {
            $this->assertEqualsCanonicalizing($toutes, $this->obligations($locataire, $parLaPlateforme));
        }
    }

    /** P345.03 — le bailleur du bail, tant qu'il peut agir, tient le bail et ce qui s'y rattache ; une facture sans bail, non. */
    public function test_le_bailleur_actif_du_bail_retient_encore_le_locataire(): void
    {
        $agence = $this->agence();
        $bailleur = $this->bailleur($agence);
        [, $locataire, $bail, $loyer, $toutes] = $this->locataireDUneAgenceFermee($bailleur, $agence);
        $this->bailleur($agence);

        $this->assertSame(array_slice($toutes, 0, 3), $this->obligations($locataire));

        $bailleur->ownerProfiles()->update(['status' => OwnerProfileStatus::Inactive]);
        $this->assertSame([], $this->obligations($locataire));
    }

    /** P345.07 (TCK-3985) — le registre des droits compte chaque obligation dans sa famille. */
    public function test_le_registre_compte_les_obligations_par_famille(): void
    {
        $compter = fn (User $user): array => array_filter(app(AccountDeletionService::class)->obligationCounts($user->fresh()));
        $agence = $this->agence();
        $client = $this->client();
        $this->reservation($agence, $client, $this->ficheClient($agence, $client));
        $this->assertSame(['open_bookings' => 1], $compter($client));

        [$agence, $locataire] = $this->locataireDUneAgenceFermee();
        $this->assertSame([], $compter($locataire));
        $agence->fresh()->forceFill(['status' => AgencyStatus::Active])->save();
        $this->assertSame(['open_leases' => 1, 'payments_due' => 3], $compter($locataire));

        // Ce que l'agence doit au compte, et ce qu'elle doit à un tiers : la même famille.
        $agence = $this->agence();
        $admin = $this->personnel($agence, 'agency_admin');
        $bailleur = $this->bailleur($agence);
        $bail = $this->leaseOf($agence, $bailleur);
        $bail->forceFill(['status' => LeaseStatus::Terminated])->save();
        $this->leasePayment($bail, 150_000);
        $this->assertSame(['payouts_due' => 1], $compter($bailleur));
        $this->assertSame(['payouts_due' => 1], $compter($admin));
    }
}
