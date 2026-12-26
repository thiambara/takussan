<?php

namespace Tests\Feature\Api;

use App\Domain\Notifications\NotificationCode;
use App\Models\Agency;
use App\Models\AppNotification;
use App\Models\Enums\AgencyKind;
use App\Models\Enums\Capability;
use App\Models\Enums\CollaborationStatus;
use App\Models\Enums\OwnerProfileStatus;
use App\Models\Enums\PayoutMethodKind;
use App\Models\NotificationPreference;
use App\Models\PayoutMethod;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\User;
use App\Notifications\CodedNotification;
use App\Services\Notifications\PreferenceResolver;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Spatie\Activitylog\Models\Activity;
use Tests\Concerns\BuildsMoneyOut;
use Tests\Concerns\CreatesAgencyMembers;
use Tests\TestCase;

/**
 * TCK-594 (AC16) — une destination de paiement : chiffrée en base, masquée à l'agence, claire au
 * titulaire, vérifiée avant de servir, dé-vérifiée et signalée au titulaire quand elle change.
 */
class PayoutMethodTest extends TestCase
{
    use BuildsMoneyOut;
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private const NUMBER = '+221 77 123 45 67';

    public function test_ac16_the_raw_columns_are_encrypted_and_no_activity_holds_the_number(): void
    {
        Notification::fake();
        $landlord = $this->landlordOf($this->moneyAgency());
        $this->actingWithStepUp($landlord);

        $id = $this->postJson('/api/me/payout-methods', [
            'kind' => 'wave', 'account_identifier' => self::NUMBER, 'account_holder_name' => 'Awa Diop',
        ])->assertCreated()
            ->assertJsonPath('data.account_identifier', self::NUMBER)
            ->assertJsonPath('data.masked_identifier', '•••• 4567')
            ->assertJsonPath('data.verified', false)
            ->json('data.id');
        $this->patchJson("/api/me/payout-methods/{$id}", ['account_holder_name' => 'Awa N. Diop'])->assertOk();

        $raw = DB::table('payout_methods')->where('id', $id)->first();
        $this->assertNotSame(self::NUMBER, $raw->account_identifier);
        $this->assertStringNotContainsString('1234567', $raw->account_identifier);
        $this->assertNotSame('Awa N. Diop', $raw->account_holder_name);
        $this->assertSame(self::NUMBER, PayoutMethod::find($id)->account_identifier);

        foreach (Activity::all() as $activity) {
            $this->assertStringNotContainsString('1234567', json_encode($activity->toArray()));
            $this->assertStringNotContainsString('123 45 67', json_encode($activity->toArray()));
        }
    }

    public function test_ac16_the_agency_reads_the_masked_form_the_holder_the_clear_one(): void
    {
        Notification::fake();
        $agency = $this->moneyAgency();
        $landlord = $this->landlordOf($agency);
        $method = PayoutMethod::factory()->create(['user_id' => $landlord->id, 'account_identifier' => self::NUMBER, 'masked_identifier' => PayoutMethod::mask(self::NUMBER)]);

        $this->actingWithStepUp($this->agencyAgent($agency));
        $row = $this->getJson("/api/payout-methods?filter[user_id]={$landlord->id}")->assertOk()->json('data.0');
        $this->assertSame('•••• 4567', $row['masked_identifier']);
        $this->assertArrayNotHasKey('account_identifier', $row);
        $this->assertArrayNotHasKey('account_holder_name', $row);

        // Une autre agence ne lit rien.
        $this->actingWithStepUp($this->agencyAgent($this->moneyAgency()));
        $this->getJson("/api/payout-methods?filter[user_id]={$landlord->id}")->assertForbidden();

        $this->actingWithStepUp($landlord);
        $this->getJson('/api/me/payout-methods')->assertOk()
            ->assertJsonPath('data.0.id', $method->id)
            ->assertJsonPath('data.0.account_identifier', self::NUMBER);
    }

    public function test_ac16_paying_by_wave_to_an_unverified_destination_is_refused(): void
    {
        Notification::fake();
        $agency = $this->moneyAgency();
        $landlord = $this->landlordOf($agency);
        $method = PayoutMethod::factory()->create(['user_id' => $landlord->id]);
        $agent = $this->agencyAgent($agency);
        $this->actingWithStepUp($agent);
        $rent = $this->leasePayment($this->leaseOf($agency, $landlord), 100_000);
        $id = $this->postJson('/api/payouts', [
            'landlord_id' => $landlord->id, 'lease_payment_ids' => [$rent->id], 'payout_method_id' => $method->id,
        ])->assertCreated()->json('data.id');
        $body = ['payment_method' => 'wave', 'transaction_id' => 'WAVE-1', 'payout_method_id' => $method->id];

        $this->postJson("/api/payouts/{$id}/mark-processed", $body)
            ->assertStatus(422)
            ->assertJsonPath('code', 'payout.unverified_destination');

        // Vérifiée par l'agence, elle sert ; la destination masquée est recopiée sur le reversement.
        // Vérifiée par un AUTRE membre : son vérificateur ne la paie pas dans les 24 h (VERIF-594 M-4).
        $this->actingWithStepUp($this->agencyAgent($agency));
        $this->postJson("/api/payout-methods/{$method->id}/verify")->assertOk()->assertJsonPath('data.verified', true);
        $this->actingWithStepUp($agent);
        $this->postJson("/api/payouts/{$id}/mark-processed", $body)->assertOk()
            ->assertJsonPath('data.destination_masked', $method->masked_identifier);
    }

    public function test_ac16_a_destination_of_another_holder_is_not_a_destination(): void
    {
        Notification::fake();
        $agency = $this->moneyAgency();
        $landlord = $this->landlordOf($agency);
        $foreign = PayoutMethod::factory()->verifiedFor($agency)->create();
        $this->actingWithStepUp($this->agencyAgent($agency));
        $rent = $this->leasePayment($this->leaseOf($agency, $landlord), 100_000);
        $id = $this->postJson('/api/payouts', ['landlord_id' => $landlord->id, 'lease_payment_ids' => [$rent->id]])
            ->assertCreated()->json('data.id');

        $this->postJson("/api/payouts/{$id}/mark-processed", [
            'payment_method' => 'wave', 'transaction_id' => 'WAVE-1', 'payout_method_id' => $foreign->id,
        ])->assertStatus(422);
    }

    /** ADR-0039 §6 — l'avis de changement de destination n'a pas d'interrupteur : couper tous les e-mails ne le coupe pas. */
    public function test_ac16_the_destination_change_notice_ignores_email_preferences(): void
    {
        Notification::fake();
        $landlord = $this->landlordOf($this->moneyAgency());
        foreach (PreferenceResolver::EVENTS as $event) {
            NotificationPreference::query()->updateOrCreate(
                ['user_id' => $landlord->id, 'event_type' => $event, 'channel' => PreferenceResolver::CHANNEL_EMAIL],
                ['enabled' => false],
            );
        }
        $this->actingWithStepUp($landlord);

        $this->postJson('/api/me/payout-methods', [
            'kind' => 'wave', 'account_identifier' => '+221 77 123 45 67', 'account_holder_name' => 'Awa Ndiaye',
        ])->assertCreated();

        Notification::assertSentTo($landlord, CodedNotification::class, function ($n, array $channels): bool {
            return $n->code === NotificationCode::PayoutMethodAdded && in_array('mail', $channels, true);
        });
        $row = AppNotification::query()->where('user_id', $landlord->id)->where('code', 'payout_method.added')->sole();
        $this->assertStringContainsString('4567', $row->body);
        $this->assertStringNotContainsString('123 45', $row->body);
    }

    public function test_ac16_modifying_a_destination_unverifies_it_and_notifies_the_holder(): void
    {
        Notification::fake();
        $agency = $this->moneyAgency();
        $landlord = $this->landlordOf($agency);
        $method = PayoutMethod::factory()->verifiedFor($agency)->verifiedFor($this->moneyAgency())->create(['user_id' => $landlord->id]);
        $this->actingWithStepUp($landlord);

        $this->patchJson("/api/me/payout-methods/{$method->id}", ['account_identifier' => '+221 78 000 11 22'])
            ->assertOk()
            ->assertJsonPath('data.verified', false)
            ->assertJsonPath('data.masked_identifier', '•••• 1122');
        // VERIF-594 M-6 — modifiée, elle perd la vérification de CHAQUE agence.
        $this->assertSame(0, $method->verifications()->count());

        Notification::assertSentTo($landlord, CodedNotification::class, function ($n, array $channels): bool {
            return $n->code === NotificationCode::PayoutMethodUpdated && in_array('mail', $channels, true);
        });

        $this->deleteJson("/api/me/payout-methods/{$method->id}")->assertNoContent();
        Notification::assertSentTo($landlord, CodedNotification::class, fn ($n): bool => $n->code === NotificationCode::PayoutMethodRemoved);
    }

    /**
     * VERIF-594 B-1 — rien n'est vérifié d'office, pas même le numéro du téléphone vérifié du compte :
     * ce téléphone se change en libre-service.
     */
    public function test_adding_a_destination_notifies_and_nothing_verifies_itself(): void
    {
        Notification::fake();
        $holder = User::factory()->create(['phone' => '+221771234567', 'phone_verified_at' => now()]);
        $this->actingWithStepUp($holder);

        $this->postJson('/api/me/payout-methods', ['kind' => 'orange_money', 'account_identifier' => self::NUMBER])
            ->assertCreated()->assertJsonPath('data.verified', false);
        $this->postJson('/api/me/payout-methods', ['kind' => 'wave', 'account_identifier' => '+221 70 999 88 77'])
            ->assertCreated()->assertJsonPath('data.verified', false);
        Notification::assertSentToTimes($holder, CodedNotification::class, 2);
    }

    public function test_nobody_but_the_holder_modifies_and_nobody_verifies_its_own(): void
    {
        Notification::fake();
        $agency = $this->moneyAgency();
        $landlord = $this->landlordOf($agency);
        $method = PayoutMethod::factory()->create(['user_id' => $landlord->id]);

        $this->actingWithStepUp($this->agencyAgent($agency));
        $this->patchJson("/api/me/payout-methods/{$method->id}", ['account_identifier' => '+221 78 000 11 22'])->assertForbidden();
        $this->deleteJson("/api/me/payout-methods/{$method->id}")->assertForbidden();

        $this->actingWithStepUp($landlord);
        $this->postJson("/api/payout-methods/{$method->id}/verify")->assertForbidden();

        // Un agent d'une autre agence, ou sans `payouts.create`, ne vérifie pas.
        $this->actingWithStepUp($this->agencyAgent($this->moneyAgency()));
        $this->postJson("/api/payout-methods/{$method->id}/verify")->assertForbidden();
        $this->actingWithStepUp($this->agentWithout($agency, Capability::PayoutsCreate));
        $this->postJson("/api/payout-methods/{$method->id}/verify")->assertForbidden();

        $this->assertSame(0, $method->verifications()->count());
    }

    /**
     * P293.07 (TCK-3583 ; ADR-0039, amendement du 2026-12-24, point 7) — la vérification retirée arrête le paiement,
     * même approuvé ; vérifiée de nouveau, la destination se paie, sauf par son vérificateur dans les 24 h.
     */
    public function test_retirer_la_verification_arrete_le_paiement_jusqu_a_la_suivante(): void
    {
        Notification::fake();
        $agency = $this->moneyAgency(['payout_approval_threshold' => 100_000]);
        $autre = $this->moneyAgency();
        $landlord = $this->landlordOf($agency);
        [$preparateur, $approbateur, $payeur, $verificateur] = [$this->agencyAdmin($agency), $this->agencyAdmin($agency), $this->agencyAgent($agency), $this->agencyAgent($agency)];
        $method = PayoutMethod::factory()->verifiedFor($agency, $verificateur, now()->subDays(3))->verifiedFor($autre)->create(['user_id' => $landlord->id]);
        $rent = $this->leasePayment($this->leaseOf($agency, $landlord, 0), 150_000);
        $this->actingWithStepUp($preparateur);
        $id = $this->postJson('/api/payouts', ['landlord_id' => $landlord->id, 'lease_payment_ids' => [$rent->id], 'payout_method_id' => $method->id])
            ->assertCreated()->json('data.id');
        $this->actingWithStepUp($approbateur);
        $this->postJson("/api/payouts/{$id}/approve")->assertOk();

        $retirer = fn () => $this->deleteJson("/api/payout-methods/{$method->id}/verification")->assertOk()
            ->assertJsonPath('data.verified', false)->assertJsonPath('data.verified_by', null);
        $retirer();

        $body = ['payment_method' => 'wave', 'transaction_id' => 'WAVE-1', 'payout_method_id' => $method->id];
        $this->actingWithStepUp($payeur);
        $this->postJson("/api/payouts/{$id}/mark-processed", $body)->assertStatus(422)->assertJsonPath('code', 'payout.unverified_destination');
        // La vérification d'une autre agence n'est pas la sienne à retirer.
        $this->assertTrue($method->isVerifiedFor($autre->id));

        // Journalisé une fois, rattaché à l'agence, sans le numéro ; rejoué, rien ne s'écrit.
        $retirer();
        $trace = Activity::query()->where('event', 'payout_method_unverified')->sole();
        $this->assertSame([$approbateur->id, $method->id, $agency->id], [(int) $trace->causer_id, (int) $trace->subject_id, (int) $trace->agency_id]);
        $this->assertSame($verificateur->id, $trace->properties['verified_by_id']);
        $this->assertStringNotContainsString(substr(PayoutMethod::normalize($method->account_identifier), -7), json_encode($trace->toArray()));

        $this->actingWithStepUp($verificateur);
        $this->postJson("/api/payout-methods/{$method->id}/verify")->assertOk();
        $this->postJson("/api/payouts/{$id}/mark-processed", $body)->assertForbidden()->assertJsonPath('code', 'payout.verifier_cannot_pay_yet');
        $this->actingWithStepUp($payeur);
        $this->postJson("/api/payouts/{$id}/mark-processed", $body)->assertOk();
    }

    /** P293.07 — le droit de vérifier, et rien d'autre : ni sans `payouts.create`, ni d'une autre agence, ni au titulaire. */
    public function test_seul_qui_peut_verifier_retire_la_verification(): void
    {
        $agency = $this->moneyAgency();
        $landlord = $this->landlordOf($agency);
        AgencyAdminProfile::factory()->create(['user_id' => $landlord->id, 'agency_id' => $agency->id]);
        $method = PayoutMethod::factory()->verifiedFor($agency)->create(['user_id' => $landlord->id]);

        foreach ([$this->agentWithout($agency, Capability::PayoutsCreate), $this->agencyAdmin($this->moneyAgency()), $landlord] as $refuse) {
            $this->actingWithStepUp($refuse);
            $this->deleteJson("/api/payout-methods/{$method->id}/verification")->assertForbidden();
        }
        $this->assertTrue($method->isVerifiedFor($agency->id));
        $this->assertSame(0, Activity::query()->where('event', 'payout_method_unverified')->count());
    }

    /** P293.07 — le personnel lit qui a vérifié, à la liste comme à la préparation ; le titulaire non. */
    public function test_le_personnel_lit_le_nom_du_verificateur_le_titulaire_non(): void
    {
        $agency = $this->moneyAgency();
        $landlord = $this->landlordOf($agency);
        $verificateur = $this->agencyAgent($agency);
        PayoutMethod::factory()->verifiedFor($agency, $verificateur)->create(['user_id' => $landlord->id]);
        $nom = ['id' => $verificateur->id, 'name' => $verificateur->nameWithoutContact()];

        $this->actingWithStepUp($this->agencyAdmin($agency));
        $this->getJson("/api/payout-methods?filter[user_id]={$landlord->id}")->assertOk()->assertJsonPath('data.0.verified_by', $nom);
        $this->getJson("/api/payouts/preparation?landlord_id={$landlord->id}&period_start=2026-01-01&period_end=2026-12-31")
            ->assertOk()->assertJsonPath('data.payout_methods.0.verified_by', $nom);

        $this->actingWithStepUp($landlord);
        $this->getJson('/api/me/payout-methods')->assertOk()->assertJsonPath('data.0.verified', true)->assertJsonMissingPath('data.0.verified_by');
    }

    /**
     * P335.02 (TCK-3977 ; ADR-0039, amendement du 2026-12-26) — le titulaire lit l'état de sa destination pour CHAQUE
     * agence qui le paie, sans l'auteur ; « vérifiée » seulement quand toutes l'ont fait. Une agence ne lit que le sien.
     */
    public function test_le_titulaire_lit_l_etat_agence_par_agence(): void
    {
        Notification::fake();
        Storage::fake((string) config('media-library.disk_name'));
        [$a, $b] = [$this->moneyAgency(['name' => 'Agence A']), $this->moneyAgency(['name' => 'Agence B'])];
        $provider = $this->providerOf($a, $b);
        $method = PayoutMethod::factory()->verifiedFor($a, $this->agencyAgent($a))->create(['user_id' => $provider->id, 'kind' => PayoutMethodKind::BankTransfer]);

        $this->actingWithStepUp($provider);
        $ligne = $this->getJson('/api/me/payout-methods')->assertOk()
            ->assertJsonPath('data.0.agency_verifications', $this->etats([$a, 'verified'], [$b, 'pending']))
            ->assertJsonPath('data.0.verified', false)
            ->assertJsonPath('data.0.verified_at', null)
            ->assertJsonPath('data.0.verification_status', 'to_confirm')
            ->json('data.0');
        $this->assertArrayNotHasKey('verified_by', $ligne);

        // Le RIB part, sans perdre la vérification de A.
        $this->post("/api/me/payout-methods/{$method->id}/bank-statement", ['file' => UploadedFile::fake()->create('rib.pdf', 120, 'application/pdf')], ['Accept' => 'application/json'])
            ->assertCreated()
            ->assertJsonPath('data.verification_status', 'in_review')
            ->assertJsonPath('data.agency_verifications', $this->etats([$a, 'verified'], [$b, 'pending']));

        // B ne lit rien de A.
        $personnel = $this->agencyAgent($b);
        $this->actingWithStepUp($personnel);
        $lue = $this->getJson("/api/payout-methods?filter[user_id]={$provider->id}")->assertOk()->assertJsonPath('data.0.verified', false);
        $this->assertArrayNotHasKey('agency_verifications', $lue->json('data.0'));
        $this->assertStringNotContainsString('Agence A', $lue->getContent());

        $this->postJson("/api/payout-methods/{$method->id}/verify")->assertOk();
        $this->actingWithStepUp($provider);
        $this->getJson('/api/me/payout-methods')->assertOk()
            ->assertJsonPath('data.0.agency_verifications', $this->etats([$a, 'verified'], [$b, 'verified']))
            ->assertJsonPath('data.0.verified', true)
            ->assertJsonPath('data.0.verification_status', 'verified')
            ->assertJsonPath('data.0.verified_at', fn ($at) => is_string($at));
    }

    /** P335.02 — ne paie plus : collaboration en pause ou terminée, profil de bailleur inactif. Une seule agence reste : l'état d'avant. */
    public function test_seules_les_agences_qui_paient_encore_comptent(): void
    {
        [$a, $b, $c, $d] = [$this->moneyAgency(), $this->moneyAgency(), $this->moneyAgency(), $this->moneyAgency()];
        $holder = $this->providerOf($a, $b, $c);
        $holder->serviceProviderProfile->agencyCollaborations()->where('agency_id', $b->id)->update(['status' => CollaborationStatus::Ended]);
        $holder->serviceProviderProfile->agencyCollaborations()->where('agency_id', $c->id)->update(['status' => CollaborationStatus::Paused]);
        OwnerProfile::factory()->create(['user_id' => $holder->id, 'agency_id' => $d->id, 'status' => OwnerProfileStatus::Inactive]);
        PayoutMethod::factory()->verifiedFor($a)->create(['user_id' => $holder->id]);

        $this->actingWithStepUp($holder);
        $this->getJson('/api/me/payout-methods')->assertOk()
            ->assertJsonPath('data.0.agency_verifications', $this->etats([$a, 'verified']))
            ->assertJsonPath('data.0.verified', true);
    }

    /** P335.02 — l'espace individuel du titulaire ne le paie pas (ADR-0039 § 4) : personne n'y vérifierait jamais. */
    public function test_l_espace_individuel_du_titulaire_n_est_pas_une_agence_qui_le_paie(): void
    {
        $agency = $this->moneyAgency();
        $landlord = $this->landlordOf($agency);
        $espace = $this->moneyAgency(['kind' => AgencyKind::Individual]);
        OwnerProfile::factory()->create(['user_id' => $landlord->id, 'agency_id' => $espace->id, 'status' => OwnerProfileStatus::Active]);
        PayoutMethod::factory()->verifiedFor($agency)->create(['user_id' => $landlord->id]);

        $this->actingWithStepUp($landlord);
        $this->getJson('/api/me/payout-methods')->assertOk()
            ->assertJsonPath('data.0.agency_verifications', $this->etats([$agency, 'verified']))
            ->assertJsonPath('data.0.verified', true);
    }

    private function providerOf(Agency ...$agencies): User
    {
        $provider = User::factory()->withServiceProviderProfile()->create();
        foreach ($agencies as $agency) {
            $provider->serviceProviderProfile->agencyCollaborations()->create(['agency_id' => $agency->id, 'status' => CollaborationStatus::Active, 'started_at' => '2026-01-01']);
        }

        return $provider;
    }

    /**
     * @param  array{0: Agency, 1: string}  ...$etats
     * @return list<array{agency: array{id: int, name: string}, status: string}>
     */
    private function etats(array ...$etats): array
    {
        return array_map(static fn (array $e): array => ['agency' => ['id' => $e[0]->id, 'name' => $e[0]->name], 'status' => $e[1]], array_values($etats));
    }
}
