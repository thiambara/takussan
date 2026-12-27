<?php

namespace Tests\Feature\Crm;

use App\Jobs\Crm\SendProspectMatchDigest;
use App\Models\Address;
use App\Models\Agency;
use App\Models\AppNotification;
use App\Models\Customer;
use App\Models\Enums\ContractType;
use App\Models\Enums\CustomerPipelineStage;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\LeaseType;
use App\Models\Enums\PropertyStatus;
use App\Models\Enums\PropertyType;
use App\Models\Enums\PropertyVisibility;
use App\Models\Enums\RelationshipStatus;
use App\Models\Enums\RelationshipType;
use App\Models\Lease;
use App\Models\Property;
use App\Models\User;
use App\Models\UserCustomerRelationship;
use App\Services\Crm\ProspectMatcher;
use App\Services\Model\NotificationService;
use App\Services\Property\PropertyModerationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Notifications\Events\NotificationSending;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Log;
use PHPUnit\Framework\Attributes\DataProvider;
use RuntimeException;
use Tests\ApiTestCase;

/**
 * TCK-591 AC11 (récapitulatif) — le référent est notifié une fois ; personne quand rien ne
 * correspond ; un rejeu du même jour ne renotifie pas.
 */
class SendProspectMatchDigestTest extends ApiTestCase
{
    use RefreshDatabase;

    private Agency $agency;

    private User $referent;

    private User $creator;

    protected function setUp(): void
    {
        parent::setUp();

        $this->agency = Agency::factory()->create();
        $this->referent = User::factory()->create(['preferred_language' => 'en']);
        $this->materializeRoleProfile($this->referent, 'agent', $this->agency);
        $this->creator = User::factory()->create();
        $this->materializeRoleProfile($this->creator, 'agent', $this->agency);

        $prospect = Customer::factory()->create([
            'agency_id' => $this->agency->id,
            'added_by_id' => $this->creator->id,
            'pipeline_stage' => CustomerPipelineStage::Prospect,
            'seeking_contract_type' => 'rent',
            'budget_max' => 300000,
            'seeking_cities' => ['Dakar'],
            'min_bedrooms' => 2,
        ]);
        UserCustomerRelationship::query()->create([
            'user_id' => $this->referent->id,
            'customer_id' => $prospect->id,
            'relationship_type' => RelationshipType::cases()[0],
            'status' => RelationshipStatus::Active,
            'is_primary' => true,
        ]);
    }

    /** @param array<string, mixed> $overrides */
    private function property(array $overrides = []): Property
    {
        $property = Property::factory()->create(array_merge([
            'agency_id' => $this->agency->id,
            'contract_type' => ContractType::Rent,
            'type' => PropertyType::Apartment,
            'price' => 250000,
            'bedrooms' => 3,
            'status' => PropertyStatus::Available,
            'visibility' => PropertyVisibility::Private,
        ], $overrides));
        Address::factory()->create([
            'addressable_type' => Property::class,
            'addressable_id' => $property->id,
            'city' => 'Dakar',
        ]);

        return $property;
    }

    private function age(Property $property, int $days): void
    {
        DB::table('properties')->where('id', $property->id)->update([
            'created_at' => now()->subDays($days),
            'published_at' => now()->subDays($days),
        ]);
    }

    public function test_the_referent_is_notified_once_in_his_language(): void
    {
        $this->property();
        $this->property(['price' => 280000]);

        dispatch_sync(new SendProspectMatchDigest);
        dispatch_sync(new SendProspectMatchDigest);

        $notification = AppNotification::query()->sole();
        $this->assertSame($this->referent->id, $notification->user_id);
        $this->assertSame('Properties match your prospects', $notification->title);
        $this->assertStringContainsString('2 new, newly available or repriced', $notification->body);
        $this->assertSame(1, $notification->data['prospects_count']);
    }

    public function test_nobody_is_notified_when_nothing_matches(): void
    {
        $this->property(['price' => 350000]);
        $this->age($this->property(), 3);

        dispatch_sync(new SendProspectMatchDigest);

        $this->assertSame(0, AppNotification::query()->count());
    }

    /** TCK-3544 (P300.10, validé sur délégation) — un bien à louer sous bail ne s'annonce qu'en préavis ; un bien à vendre habité, si. */
    public function test_a_let_property_is_announced_only_once_its_lease_is_on_notice(): void
    {
        $bail = fn (Property $bien, array $a = []) => Lease::factory()->create($a + [
            'property_id' => $bien->id, 'agency_id' => $this->agency->id, 'type' => LeaseType::ResidentialRent, 'status' => LeaseStatus::Active,
            'start_date' => now()->subMonths(3)->toDateString(), 'end_date' => now()->addMonths(9)->toDateString(),
        ]);
        $libre = $this->property();
        $bail($this->property());
        $bail($this->property(), ['start_date' => now()->addDays(10)->toDateString()]);
        $bail($preavis = $this->property(), ['status' => LeaseStatus::Terminating, 'early_termination_effective_date' => now()->addMonth()->toDateString()]);
        $bail($sortie = $this->property(), ['early_termination_requested_at' => now()->subDay()]);
        $bail($echu = $this->property(), ['end_date' => now()->subDay()->toDateString()]);
        $bail($vente = $this->property(['contract_type' => ContractType::Sale]));
        Customer::query()->update(['seeking_contract_type' => null]);

        dispatch_sync(new SendProspectMatchDigest);

        $this->assertEqualsCanonicalizing(
            [$libre->id, $preavis->id, $sortie->id, $echu->id, $vente->id],
            array_column(AppNotification::query()->sole()->data['matches'], 'property_id'),
        );
    }

    public function test_a_price_change_brings_an_old_property_back(): void
    {
        $property = $this->property(['price' => 350000]);
        $this->age($property, 30);

        $property->update(['price' => 290000]);

        dispatch_sync(new SendProspectMatchDigest);

        $this->assertSame($this->referent->id, AppNotification::query()->sole()->user_id);
    }

    public function test_without_a_staff_referent_the_creator_is_notified(): void
    {
        UserCustomerRelationship::query()->update(['status' => RelationshipStatus::Ended]);
        $this->property();

        dispatch_sync(new SendProspectMatchDigest);

        $this->assertSame($this->creator->id, AppNotification::query()->sole()->user_id);
    }

    /**
     * TCK-941 (P05.08) — la clé d'idempotence du jour est posée AVANT l'envoi : un envoi qui
     * échoue en cours de route ne fait pas partir un second récapitulatif au rejeu. Le compromis
     * est voulu : ce récapitulatif-là est perdu pour la journée, plutôt que d'être reçu deux fois.
     */
    public function test_a_send_failing_mid_way_is_not_sent_again_on_retry(): void
    {
        $this->property();
        $echoue = false;
        Event::listen(NotificationSending::class, function () use (&$echoue) {
            if (! $echoue) {
                $echoue = true;
                throw new RuntimeException('transport en panne');
            }
        });

        try {
            dispatch_sync(new SendProspectMatchDigest);
            $this->fail('le premier passage devait échouer à l\'envoi');
        } catch (RuntimeException $e) {
            $this->assertSame('transport en panne', $e->getMessage());
        }
        dispatch_sync(new SendProspectMatchDigest);

        $notification = AppNotification::query()->sole();
        $this->assertSame(now()->toDateString(), $notification->data['digest_date'] ?? null);
        $this->assertSame(SendProspectMatchDigest::KIND, $notification->data['kind'] ?? null);
    }

    /** TCK-941 (P05.08) — l'échec d'un bien se journalise sans le message de l'exception (TCK-601). */
    public function test_a_failing_property_is_logged_without_the_exception_message(): void
    {
        $property = $this->property();
        $this->mock(ProspectMatcher::class, function ($mock) {
            $mock->shouldReceive('customersFor')->andThrow(new RuntimeException('awa.diop@example.sn'));
        });
        Log::spy();

        dispatch_sync(new SendProspectMatchDigest);

        Log::shouldHaveReceived('error')->once()->withArgs(function (string $event, array $context) use ($property) {
            return $event === 'prospect_match_digest.failed'
                && $context['property_id'] === $property->id
                && $context['exception'] === RuntimeException::class
                && ! str_contains(json_encode($context), 'awa.diop');
        });
        $this->assertSame(0, AppNotification::query()->count());
    }

    /** Un bien de 40 jours, entré dans `$statut` depuis longtemps. */
    private function ancien(PropertyStatus $statut, array $overrides = []): Property
    {
        $property = $this->property(['status' => $statut] + $overrides);
        $this->age($property, 40);

        return $property->fresh();
    }

    private function adminDeLAgence(): User
    {
        $admin = User::factory()->create();
        $this->materializeRoleProfile($admin, 'agency_admin', $this->agency);

        return $admin;
    }

    private function assertAnnonceUneSeuleFois(string $cas): void
    {
        $this->travel(1)->days();
        dispatch_sync(new SendProspectMatchDigest);
        $this->assertSame(1, AppNotification::query()->where('user_id', $this->referent->id)->where('code', 'prospect_match.digest')->count(), $cas);
        $this->travel(1)->days();
        dispatch_sync(new SendProspectMatchDigest);
        $this->assertSame(1, AppNotification::query()->where('user_id', $this->referent->id)->where('code', 'prospect_match.digest')->count(), $cas);
    }

    private function assertRienAAnnoncer(string $cas = ''): void
    {
        $this->travel(1)->hours();
        dispatch_sync(new SendProspectMatchDigest);
        $this->assertSame(0, AppNotification::query()->where('code', 'prospect_match.digest')->count(), $cas);
    }

    /** P299.04 (TCK-3539) — un bien qui redevient proposable est une occasion : il s'annonce, une seule fois. */
    #[DataProvider('retours')]
    public function test_a_property_available_again_is_announced_once(PropertyStatus $statut): void
    {
        $property = $this->ancien($statut);
        $this->assertRienAAnnoncer();

        $this->actingAsApi($this->adminDeLAgence())
            ->putJson("/api/properties/{$property->id}/status", ['status' => 'available'])->assertOk();

        $this->assertAnnonceUneSeuleFois($statut->value);
    }

    public static function retours(): array
    {
        return [
            'loué' => [PropertyStatus::Rented],
            'brouillon' => [PropertyStatus::Draft],
            'en travaux' => [PropertyStatus::UnderMaintenance],
            'indisponible' => [PropertyStatus::Unavailable],
        ];
    }

    public function test_a_private_property_approved_for_the_first_time_is_announced_once(): void
    {
        $property = $this->ancien(PropertyStatus::PendingReview);
        // Le passage de la veille pose le repère et fige l'horloge : sans lui, une seconde écoulée entre l'approbation et
        // le passage suivant sortait le bien de la fenêtre de 24 h.
        $this->assertRienAAnnoncer();

        app(PropertyModerationService::class)->approve($property, $this->adminDeLAgence());

        $this->assertAnnonceUneSeuleFois('première approbation');
    }

    /** Une agence qui modère : le bien libéré passe par la file, et s'annonce à son approbation. */
    public function test_a_freed_property_that_goes_through_moderation_is_announced_at_its_approval(): void
    {
        $this->agency->update(['moderation_required' => true]);
        $property = $this->ancien(PropertyStatus::Rented);
        // Déjà rendu une première fois, il y a longtemps.
        DB::table('properties')->where('id', $property->id)->update(['offerable_since' => now()->subDays(30)]);
        $admin = $this->adminDeLAgence();
        $property->update(['status' => PropertyStatus::Available]);
        $this->assertSame(PropertyStatus::PendingReview, $property->fresh()->status);
        $this->assertRienAAnnoncer();

        app(PropertyModerationService::class)->approve($property->fresh(), $admin);

        $this->assertAnnonceUneSeuleFois('libéré puis approuvé');
    }

    /** P279.05 — une retouche réapprouvée n'est pas une arrivée, même après un refus et une nouvelle soumission. */
    public function test_a_retouched_property_approved_again_is_not_announced(): void
    {
        $property = $this->ancien(PropertyStatus::Available, ['visibility' => PropertyVisibility::Public]);
        $this->agency->update(['moderation_required' => true]);
        $admin = $this->adminDeLAgence();
        $this->actingAsApi($this->creator);
        $property->update(['title' => 'Bel appartement refait']);
        $this->assertSame(PropertyStatus::PendingReview, $property->fresh()->status);

        $moderation = app(PropertyModerationService::class);
        $moderation->reject($property->fresh(), $admin, 'Titre à revoir');
        $moderation->resubmit($property->fresh(), $this->creator);
        $moderation->approve($property->fresh(), $admin);

        $this->assertRienAAnnoncer();
        $this->assertSame(PropertyStatus::Available, $property->fresh()->status);
    }

    public function test_a_sold_property_put_back_and_a_copy_carry_no_return_date(): void
    {
        $vendu = $this->ancien(PropertyStatus::Sold);
        $vendu->update(['status' => PropertyStatus::Available]);
        $this->assertNull($vendu->fresh()->offerable_since);

        $rendu = $this->ancien(PropertyStatus::Rented);
        $rendu->update(['status' => PropertyStatus::Available]);
        $this->assertNotNull($rendu->fresh()->offerable_since);
        $copie = $rendu->fresh()->replicate(['slug', 'reference_number']);
        $copie->save();
        $this->assertNull($copie->fresh()->offerable_since);
    }

    /** Les alertes du public ne suivent pas ce repère : le bien libéré garde sa date de publication. */
    public function test_the_publication_date_does_not_move(): void
    {
        $property = $this->ancien(PropertyStatus::Rented, ['visibility' => PropertyVisibility::Public]);
        $publie = $property->published_at;

        $property->update(['status' => PropertyStatus::Available]);

        $this->assertTrue($publie->equalTo($property->fresh()->published_at));
    }

    private function passage(string $quand): void
    {
        $this->travelTo($quand);
        dispatch_sync(new SendProspectMatchDigest);
    }

    /** @return list<string> les jours où le référent a reçu un récapitulatif citant ce bien */
    private function joursAnnonces(Property $property): array
    {
        return AppNotification::query()->where('user_id', $this->referent->id)->orderBy('id')->get()
            ->filter(fn (AppNotification $n) => in_array($property->id, array_column($n->data['matches'], 'property_id'), true))
            ->map(fn (AppNotification $n) => $n->data['digest_date'])->values()->all();
    }

    /** P299.10 (TCK-3541) — la fenêtre s'ouvre au passage précédent, pas 24 h avant celui-ci. */
    public function test_a_late_run_does_not_lose_a_property(): void
    {
        $this->passage('2027-01-10 08:30:05');
        $this->travelTo('2027-01-10 08:35:00');
        $bien = $this->property();

        $this->passage('2027-01-11 08:40:00');
        $this->passage('2027-01-12 08:30:05');

        $this->assertSame(['2027-01-11'], $this->joursAnnonces($bien));
    }

    public function test_a_missed_day_is_caught_up_once_and_three_days_at_most(): void
    {
        $this->passage('2027-01-10 08:30:05');
        $this->travelTo('2027-01-10 09:00:00');
        $bien = $this->property();
        $this->passage('2027-01-12 08:30:05');
        $this->passage('2027-01-13 08:30:05');
        $this->assertSame(['2027-01-12'], $this->joursAnnonces($bien));

        $this->travelTo('2027-01-14 08:00:00');
        $tropVieux = $this->property();
        $this->travelTo('2027-01-14 09:00:00');
        $rattrape = $this->property();
        $this->passage('2027-01-17 08:30:05');
        $this->assertSame([], $this->joursAnnonces($tropVieux));
        $this->assertSame(['2027-01-17'], $this->joursAnnonces($rattrape));
    }

    /** Un second passage du jour ne déplace pas le repère : ce qui est arrivé entre les deux s'annonce le lendemain, une fois. */
    public function test_a_second_run_the_same_day_leaves_the_window_where_it_was(): void
    {
        $this->travelTo('2027-01-10 08:00:00');
        $premier = $this->property();
        $this->passage('2027-01-10 08:30:05');
        $this->travelTo('2027-01-10 10:00:00');
        Customer::factory()->create(['agency_id' => $this->agency->id, 'added_by_id' => $this->creator->id,
            'pipeline_stage' => CustomerPipelineStage::Prospect, 'seeking_contract_type' => 'rent', 'seeking_cities' => ['Dakar']]);
        $entreDeux = $this->property();
        $this->passage('2027-01-10 12:00:00');
        $this->passage('2027-01-11 08:30:05');

        $this->assertSame(['2027-01-10'], $this->joursAnnonces($premier));
        $this->assertSame(['2027-01-11'], $this->joursAnnonces($entreDeux));
        // Un agent que le premier passage n'avait pas servi ne le reçoit pas deux fois non plus.
        $this->assertSame(1, AppNotification::query()->where('user_id', $this->creator->id)->count());
    }

    public function test_a_failed_run_leaves_the_window_where_it_was(): void
    {
        $this->passage('2027-01-10 08:30:05');
        $this->travelTo('2027-01-10 09:00:00');
        $bien = $this->property();
        $matcher = $this->app->make(ProspectMatcher::class);
        $panne = $this->mock(NotificationService::class, fn ($m) => $m->shouldReceive('send')->andThrow(new RuntimeException('base en panne')));

        $this->travelTo('2027-01-11 08:30:05');
        try {
            (new SendProspectMatchDigest)->handle($matcher, $panne);
            $this->fail('le passage devait échouer');
        } catch (RuntimeException $e) {
            $this->assertSame('base en panne', $e->getMessage());
        }
        $this->app->forgetInstance(NotificationService::class);
        $this->app->offsetUnset(NotificationService::class);
        $this->passage('2027-01-12 08:30:05');

        $this->assertSame(['2027-01-12'], $this->joursAnnonces($bien));
    }

    public function test_without_a_previous_run_the_window_is_24_hours(): void
    {
        $this->travelTo('2027-01-09 08:00:00');
        $avant = $this->property();
        $this->travelTo('2027-01-09 09:00:00');
        $dedans = $this->property();

        $this->passage('2027-01-10 08:30:05');

        $this->assertSame([], $this->joursAnnonces($avant));
        $this->assertSame(['2027-01-10'], $this->joursAnnonces($dedans));
    }
}
