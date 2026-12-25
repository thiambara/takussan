<?php

namespace Tests\Feature\Jobs;

use App\Domain\Notifications\NotificationCode;
use App\Jobs\SendLeasePaymentReminders;
use App\Models\Agency;
use App\Models\AppNotification;
use App\Models\Customer;
use App\Models\Enums\CollaboratorRole;
use App\Models\Enums\Currency;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\PaymentStatus;
use App\Models\Integration;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\LeasePaymentLink;
use App\Models\Profiles\AgentProfile;
use App\Models\Property;
use App\Models\PropertyCollaborator;
use App\Models\User;
use App\Notifications\CodedNotification;
use App\Services\Formatting\CurrencyFormatter;
use App\Services\Payments\LeasePaymentLinkService;
use App\Services\Payments\LeasePaymentReminderReader;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Notifications\AnonymousNotifiable;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Tests\Support\EnvoisParCode;
use Tests\TestCase;

/**
 * TCK-588 — relances de loyer : jours justes, solde formaté dans la langue du destinataire,
 * locataire sans compte, bailleur et récapitulatif d'agent, et un retard relancé sans pénalité.
 *
 * L'ancien test mockait `notify()->once()` sans regarder le texte : il est resté vert pendant
 * que le locataire lisait « en retard de -7.33 jour(s) ».
 */
class SendLeasePaymentRemindersTest extends TestCase
{
    use EnvoisParCode, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
    }

    private function run_(): void
    {
        app()->call([new SendLeasePaymentReminders, 'handle']);
    }

    /**
     * @param  array<string, mixed>  $payment
     * @param  array<string, mixed>  $lease
     */
    private function payment(array $payment = [], ?Customer $tenant = null, array $lease = []): LeasePayment
    {
        $tenant ??= Customer::factory()->create([
            'user_id' => User::factory()->create(['preferred_language' => 'fr'])->id,
        ]);
        // Signé avant ses échéances : la fabrique signe « maintenant », et un loyer d'avant la signature suit une autre règle (TCK-3764).
        $leaseModel = Lease::factory()->active()->create($lease + ['tenant_id' => $tenant->id, 'signed_at' => now()->subYear()]);

        return LeasePayment::factory()->create($payment + [
            'lease_id' => $leaseModel->id,
            'amount' => 150000,
            'currency' => Currency::XOF,
            'status' => PaymentStatus::Late,
        ]);
    }

    private function inLocale(string $locale, \Closure $callback): mixed
    {
        $previous = app()->getLocale();
        app()->setLocale($locale);
        try {
            return $callback();
        } finally {
            app()->setLocale($previous);
        }
    }

    private function fcfa(float $amount, string $locale = 'fr'): string
    {
        return app(CurrencyFormatter::class)->format($amount, Currency::XOF, $locale);
    }

    /** @return Collection<int, AppNotification> */
    private function rows(User $user, ?NotificationCode $code = null)
    {
        return AppNotification::query()
            ->where('user_id', $user->id)
            ->when($code, fn ($q) => $q->where('code', $code->value))
            ->get();
    }

    // ─── AC1 — jours et montant ─────────────────────────────────────────────────────────

    public function test_ac1_le_retard_annonce_des_jours_entiers_et_un_montant_lisible(): void
    {
        Carbon::setTestNow('2026-10-06 08:00:00');
        $payment = $this->payment(['due_date' => '2026-09-29']);
        $tenant = $payment->lease->tenant->user;

        $this->run_();

        $row = $this->rows($tenant, NotificationCode::LeasePaymentOverdue)->sole();
        $title = $payment->lease->property->title;
        $this->assertSame(
            "Votre loyer de {$this->fcfa(150000)} pour {$title}, dû le 29 septembre 2026, est en retard de 7 jours.",
            $row->body,
        );
        $this->assertStringNotContainsString('150000.00', $row->body);
        $this->assertStringNotContainsString('XOF', $row->body);
        $this->assertSame(7, $row->params['days']);
        $this->assertSame("/app/leases/{$payment->lease_id}", $row->target['path']);
    }

    public function test_ac1_a_j_plus_1_il_dit_un_jour(): void
    {
        Carbon::setTestNow('2026-09-30 08:00:00');
        $payment = $this->payment(['due_date' => '2026-09-29']);

        $this->run_();

        $row = $this->rows($payment->lease->tenant->user, NotificationCode::LeasePaymentOverdue)->sole();
        $this->assertStringContainsString('en retard de 1 jour.', $row->body);
    }

    // ─── AC3 — locataire sans compte ────────────────────────────────────────────────────

    public function test_ac3_un_locataire_sans_compte_recoit_un_sms_et_aucune_ligne(): void
    {
        Carbon::setTestNow('2026-09-30 08:00:00');
        $tenant = Customer::factory()->create(['user_id' => null, 'phone' => '+221 77 123 45 67']);
        $this->payment(['due_date' => '2026-09-29'], $tenant);

        $this->run_();

        Notification::assertSentOnDemandTimes(CodedNotification::class, 1);
        Notification::assertSentOnDemand(CodedNotification::class, function (CodedNotification $n, array $channels, AnonymousNotifiable $to, ?string $locale) {
            return $n->code === NotificationCode::LeasePaymentOverdue
                && $channels === ['sms']
                && $to->routes['sms'] === '+221771234567'
                && $locale === 'fr'
                && str_contains($this->inLocale($locale, fn () => $n->toSms($to)), 'en retard de 1 jour');
        });
        // Le locataire n'a pas de ligne (`user_id` vise `users`) ; le bailleur, lui, en a une.
        $this->assertSame(0, AppNotification::query()->where('code', NotificationCode::LeasePaymentOverdue->value)->count());
    }

    public function test_ac3_sans_telephone_rien_ne_part_et_rien_ne_leve(): void
    {
        Carbon::setTestNow('2026-09-30 08:00:00');
        $tenant = Customer::factory()->create(['user_id' => null, 'phone' => null]);
        $this->payment(['due_date' => '2026-09-29'], $tenant);

        $this->run_();

        Notification::assertSentOnDemandTimes(CodedNotification::class, 0);
        $this->assertSame(0, AppNotification::query()->where('code', 'lease_payment.overdue')->count());
    }

    // ─── AC4 — bailleur et agent ────────────────────────────────────────────────────────

    public function test_ac4_bailleurs_et_un_seul_recapitulatif_par_agent_isole_par_agence(): void
    {
        Carbon::setTestNow('2026-09-30 08:00:00');
        $agency = Agency::factory()->create();
        $ailleurs = Agency::factory()->create();
        $agent = User::factory()->create();
        $idleAgent = User::factory()->create();
        $otherAgent = User::factory()->create();
        // TCK-590 — le contact principal d'un bien d'agence est un membre de son PERSONNEL : un
        // collaborateur sans profil dans l'agence n'en est pas un (`PrimaryPropertyContact`).
        foreach ([[$agent, $agency], [$idleAgent, $agency], [$otherAgent, $ailleurs]] as [$membre, $agence]) {
            AgentProfile::factory()->create(['user_id' => $membre->id, 'agency_id' => $agence->id]);
        }

        $landlords = [User::factory()->create(), User::factory()->create()];
        $properties = [];
        foreach ($landlords as $landlord) {
            $property = Property::factory()->create(['agency_id' => $agency->id, 'user_id' => $landlord->id]);
            PropertyCollaborator::create(['property_id' => $property->id, 'user_id' => $agent->id, 'role' => CollaboratorRole::Agent->value, 'invited_at' => now()]);
            $properties[] = $property;
        }
        // Un bien sans retard pour l'agent inactif.
        $quiet = Property::factory()->create(['agency_id' => $agency->id]);
        PropertyCollaborator::create(['property_id' => $quiet->id, 'user_id' => $idleAgent->id, 'role' => CollaboratorRole::Agent->value, 'invited_at' => now()]);

        // Trois retards sur deux baux du même agent.
        // TCK-2806 — le récapitulatif suit l'agence du BAIL (`leases.agency_id`, celle de `/app/payments`).
        $lease1 = $this->payment(['due_date' => '2026-09-29'], null, ['property_id' => $properties[0]->id, 'landlord_id' => $landlords[0]->id, 'agency_id' => $agency->id])->lease;
        LeasePayment::factory()->create(['lease_id' => $lease1->id, 'amount' => 100000, 'status' => PaymentStatus::Pending, 'due_date' => '2026-09-29']);
        $this->payment(['due_date' => '2026-09-23'], null, ['property_id' => $properties[1]->id, 'landlord_id' => $landlords[1]->id, 'agency_id' => $agency->id]);

        // Un retard dans une autre agence.
        $elsewhere = Property::factory()->create(['agency_id' => $ailleurs->id]);
        PropertyCollaborator::create(['property_id' => $elsewhere->id, 'user_id' => $otherAgent->id, 'role' => CollaboratorRole::Agent->value, 'invited_at' => now()]);
        $this->payment(['due_date' => '2026-09-29'], null, ['property_id' => $elsewhere->id, 'agency_id' => $ailleurs->id]);

        $this->run_();

        foreach ($landlords as $i => $landlord) {
            $rows = $this->rows($landlord, NotificationCode::LeasePaymentOverdueLandlord);
            $this->assertNotEmpty($rows);
            $this->assertSame($properties[$i]->title, $rows->first()->params['property']);
            $this->assertStringContainsString($properties[$i]->title, $rows->first()->body);
            $this->assertNotSame('', trim((string) $rows->first()->params['tenant']));
        }

        $digest = $this->rows($agent, NotificationCode::LeasePaymentOverdueDigest)->sole();
        $this->assertSame(3, $digest->params['count']);
        $this->assertSame('400000.00', $digest->params['total']['amount']);
        $this->assertSame('/app/payments', $digest->target['path']);

        $this->assertSame(1, $this->rows($otherAgent, NotificationCode::LeasePaymentOverdueDigest)->sole()->params['count']);
        $this->assertCount(0, $this->rows($idleAgent));

        // Relancer le job le même jour n'envoie rien de plus.
        $before = AppNotification::query()->count();
        $this->run_();
        $this->assertSame($before, AppNotification::query()->count());
    }

    // ─── AC15 — un retard est relancé sans pénalité ─────────────────────────────────────

    public function test_ac15_un_bail_sans_penalite_est_relance(): void
    {
        Carbon::setTestNow('2026-09-30 08:00:00');
        $payment = $this->payment(['due_date' => '2026-09-29', 'status' => PaymentStatus::Pending], null, ['late_fee_percent' => null]);

        $this->run_();

        $this->assertCount(1, $this->rows($payment->lease->tenant->user, NotificationCode::LeasePaymentOverdue));
    }

    public function test_ac15_un_bail_a_delai_de_grace_est_relance_a_j_plus_1(): void
    {
        Carbon::setTestNow('2026-09-30 08:00:00');
        $payment = $this->payment(['due_date' => '2026-09-29', 'status' => PaymentStatus::Pending], null, ['late_fee_percent' => 5, 'late_fee_grace_days' => 3]);

        $this->run_();

        $this->assertCount(1, $this->rows($payment->lease->tenant->user, NotificationCode::LeasePaymentOverdue));
    }

    public function test_ac15_une_echeance_partiellement_payee_annonce_son_solde(): void
    {
        Carbon::setTestNow('2026-09-26 08:00:00');
        $payment = $this->payment([
            'due_date' => '2026-09-29',
            'status' => PaymentStatus::PartiallyPaid,
            'metadata' => ['paid_amount' => 100000],
        ]);

        $this->run_();

        $row = $this->rows($payment->lease->tenant->user, NotificationCode::LeasePaymentDueSoon)->sole();
        $this->assertSame('50000.00', $row->params['amount']['amount']);
        $this->assertStringContainsString($this->fcfa(50000), $row->body);
    }

    public function test_ac15_une_echeance_payee_ou_remboursee_n_est_pas_relancee(): void
    {
        Carbon::setTestNow('2026-09-30 08:00:00');
        $paid = $this->payment(['due_date' => '2026-09-29', 'status' => PaymentStatus::Paid]);
        $refunded = $this->payment(['due_date' => '2026-09-29', 'status' => PaymentStatus::Refunded]);

        $this->run_();

        foreach ([$paid, $refunded] as $payment) {
            $this->assertCount(0, $this->rows($payment->lease->tenant->user)->whereIn('code', [
                NotificationCode::LeasePaymentOverdue->value,
                NotificationCode::LeasePaymentDueSoon->value,
            ]));
        }
    }

    /**
     * TCK-2375 (P04.10) — l'échéance de caution n'est pas relancée : aucun texte de relance de caution
     * n'existe, et les textes de loyer annonceraient « Votre loyer de… ». Ni J-3, ni retard, ni avis
     * au bailleur ; un loyer du même jour l'est toujours.
     */
    public function test_tck2375_l_echeance_de_caution_n_est_pas_relancee(): void
    {
        Carbon::setTestNow('2026-09-30 08:00:00');
        $soon = $this->payment(['due_date' => '2026-10-03', 'status' => PaymentStatus::Pending, 'payment_type' => LeasePaymentType::Deposit]);
        $late = $this->payment(['due_date' => '2026-09-29', 'status' => PaymentStatus::Pending, 'payment_type' => LeasePaymentType::Deposit]);
        $rent = $this->payment(['due_date' => '2026-09-29', 'status' => PaymentStatus::Pending, 'payment_type' => LeasePaymentType::Rent]);

        $this->run_();

        foreach ([$soon, $late] as $deposit) {
            $this->assertCount(0, $this->rows($deposit->lease->tenant->user));
            $this->assertCount(0, $this->rows($deposit->lease->landlord));
            $this->assertSame([], array_keys(array_filter($deposit->fresh()->metadata ?? [], fn ($key) => str_starts_with($key, 'reminder_'), ARRAY_FILTER_USE_KEY)));
        }
        $this->assertCount(1, $this->rows($rent->lease->tenant->user, NotificationCode::LeasePaymentOverdue));
    }

    public function test_le_rappel_j_moins_3_part_une_seule_fois(): void
    {
        Carbon::setTestNow('2026-09-26 08:00:00');
        $payment = $this->payment(['due_date' => '2026-09-29', 'status' => PaymentStatus::Pending]);

        $this->run_();
        $this->run_();

        $this->assertCount(1, $this->rows($payment->lease->tenant->user, NotificationCode::LeasePaymentDueSoon));
    }

    // ─── TCK-739 (P05.02) — un jalon manqué se rattrape pendant 3 jours ────────────────

    public function test_tck739_un_j_plus_1_manque_part_le_lendemain_une_seule_fois(): void
    {
        Carbon::setTestNow('2026-10-01 08:00:00');
        $payment = $this->payment(['due_date' => '2026-09-29']);

        $this->run_();
        Carbon::setTestNow('2026-10-02 08:00:00');
        $this->run_();

        $row = $this->rows($payment->lease->tenant->user, NotificationCode::LeasePaymentOverdue)->sole();
        $this->assertSame(2, $row->params['days']);
    }

    public function test_tck739_un_j_moins_3_manque_part_avant_l_echeance(): void
    {
        Carbon::setTestNow('2026-09-27 08:00:00');
        $payment = $this->payment(['due_date' => '2026-09-29', 'status' => PaymentStatus::Pending]);

        $this->run_();
        $this->run_();

        $this->assertCount(1, $this->rows($payment->lease->tenant->user, NotificationCode::LeasePaymentDueSoon));
    }

    public function test_tck739_au_dela_de_trois_jours_le_jalon_est_perdu(): void
    {
        // J+5 : 4 jours après le jalon J+1, 2 jours avant J+7.
        Carbon::setTestNow('2026-10-04 08:00:00');
        $payment = $this->payment(['due_date' => '2026-09-29']);

        $this->run_();

        $this->assertCount(0, $this->rows($payment->lease->tenant->user));
    }

    // ─── TCK-740 (P05.03) — réserver et envoyer échéance par échéance ──────────────────

    /**
     * TCK-3344 (P282.02) — un envoi qui lève ne coûte que lui-même : le bailleur de l'échéance, le
     * récapitulatif de l'agent (qui la compte) et les échéances suivantes partent au même passage. La
     * tâche finit en échec, et le nouvel essai ne relance rien deux fois (« au plus une fois »).
     */
    public function test_tck740_un_envoi_qui_leve_ne_prive_que_son_destinataire(): void
    {
        Carbon::setTestNow('2026-09-30 08:00:00');
        [$a, $agentA] = $this->echeanceDAgence();
        [$b, $agentB] = $this->echeanceDAgence();
        $enPanne = $a->lease->tenant->user;
        $this->lesAvisLeventPour($enPanne);

        $this->assertLaTacheEchoue('avis en panne');

        $this->assertCount(0, $this->rows($enPanne));
        $this->assertCount(1, $this->rows($a->lease->landlord, NotificationCode::LeasePaymentOverdueLandlord));
        $this->assertCount(1, $this->rows($b->lease->tenant->user, NotificationCode::LeasePaymentOverdue));
        foreach ([$agentA, $agentB] as $agent) {
            $this->assertSame(1, $this->rows($agent, NotificationCode::LeasePaymentOverdueDigest)->sole()->params['count']);
        }

        $avant = AppNotification::query()->count();
        $this->run_();
        $this->assertSame($avant, AppNotification::query()->count());
    }

    /** TCK-3344 (P282.02) — un bailleur, puis un agent, que l'envoi n'atteint pas ne privent pas les autres. */
    public function test_tck3344_un_avis_au_bailleur_ou_un_recapitulatif_qui_leve_n_arrete_pas_les_autres(): void
    {
        Carbon::setTestNow('2026-09-30 08:00:00');
        [$a, $agentA] = $this->echeanceDAgence();
        [$b, $agentB] = $this->echeanceDAgence();
        $this->lesAvisLeventPour($a->lease->landlord, $agentA);

        $this->assertLaTacheEchoue('avis en panne');

        $this->assertCount(1, $this->rows($a->lease->tenant->user, NotificationCode::LeasePaymentOverdue));
        $this->assertCount(1, $this->rows($b->lease->landlord, NotificationCode::LeasePaymentOverdueLandlord));
        $this->assertCount(1, $this->rows($agentB, NotificationCode::LeasePaymentOverdueDigest));
    }

    /** TCK-3344 (P282.02) — le rappel J-3 passe en premier : son échec ne retarde plus les retards. */
    public function test_tck3344_un_rappel_avant_terme_qui_leve_n_arrete_pas_les_retards(): void
    {
        Carbon::setTestNow('2026-09-30 08:00:00');
        $bientot = $this->payment(['due_date' => '2026-10-03', 'status' => PaymentStatus::Pending]);
        $retard = $this->payment(['due_date' => '2026-09-29']);
        $this->lesAvisLeventPour($bientot->lease->tenant->user);

        $this->assertLaTacheEchoue('avis en panne');

        $this->assertCount(1, $this->rows($retard->lease->tenant->user, NotificationCode::LeasePaymentOverdue));
    }

    /**
     * TCK-3344 (P282.02) — une échéance dont la RÉSERVATION échoue n'est pas marquée : les autres
     * partent, et le nouvel essai, que l'échec de la tâche provoque, la relance.
     */
    public function test_tck3344_une_reservation_qui_leve_n_arrete_pas_les_autres_et_se_rejoue(): void
    {
        Carbon::setTestNow('2026-09-30 08:00:00');
        $fautive = $this->payment(['due_date' => '2026-09-29']);
        $suivante = $this->payment(['due_date' => '2026-09-29']);
        // Lue une fois par la sélection, puis relue sous son verrou : c'est cette lecture-là qui lève.
        $lectures = 0;
        LeasePayment::retrieved(function (LeasePayment $lue) use ($fautive, &$lectures): void {
            if ($lue->id === $fautive->id && ++$lectures === 2) {
                throw new \RuntimeException('verrou en panne');
            }
        });

        $this->assertLaTacheEchoue('verrou en panne');
        $this->assertCount(0, $this->rows($fautive->lease->tenant->user));
        $this->assertCount(1, $this->rows($suivante->lease->tenant->user, NotificationCode::LeasePaymentOverdue));

        $this->run_();
        $this->assertCount(1, $this->rows($fautive->lease->tenant->user, NotificationCode::LeasePaymentOverdue));
        $this->assertCount(1, $this->rows($suivante->lease->tenant->user, NotificationCode::LeasePaymentOverdue));
    }

    /** TCK-3344 (P282.02) — la sélection d'un jalon qui échoue ne perd pas le récapitulatif de l'autre. */
    public function test_tck3344_la_selection_d_un_jalon_qui_leve_laisse_partir_l_autre_et_son_recapitulatif(): void
    {
        Carbon::setTestNow('2026-09-30 08:00:00');
        [, $agent] = $this->echeanceDAgence();
        $septJours = $this->payment(['due_date' => '2026-09-23']);
        LeasePayment::retrieved(function (LeasePayment $lue) use ($septJours): void {
            if ($lue->id === $septJours->id) {
                throw new \RuntimeException('lecture en panne');
            }
        });

        $this->assertLaTacheEchoue('lecture en panne');

        $this->assertCount(1, $this->rows($agent, NotificationCode::LeasePaymentOverdueDigest));
    }

    /**
     * TCK-3344 (P282.02) — des identifiants de paiement illisibles valent « pas de paiement en ligne » :
     * la relance part sans lien, et la tâche finit sans échec.
     */
    public function test_tck3344_une_integration_illisible_ne_coute_que_le_lien_de_paiement(): void
    {
        Carbon::setTestNow('2026-09-30 08:00:00');
        [, $agentA] = $this->echeanceDAgence();
        $sansCompte = Customer::factory()->create(['user_id' => null, 'phone' => '+221 77 123 45 67']);
        [$b, $agentB] = $this->echeanceDAgence($sansCompte);
        [, $agentC] = $this->echeanceDAgence();
        $integration = Integration::factory()->create(['agency_id' => $b->lease->agency_id, 'provider' => 'wave', 'is_active' => true]);
        DB::table('integrations')->where('id', $integration->id)->update(['credentials' => 'illisible']);

        $this->run_();

        [$relance] = self::envoisALaDemande(NotificationCode::LeasePaymentOverdue)
            ->filter(fn (array $envoi): bool => ($envoi[2]->routes['sms'] ?? null) === '+221771234567')->sole();
        $this->assertArrayNotHasKey('payment_url', $relance->params);
        $this->assertCount(1, $this->rows($b->lease->landlord, NotificationCode::LeasePaymentOverdueLandlord));
        foreach ([$agentA, $agentB, $agentC] as $agent) {
            $this->assertSame(1, $this->rows($agent, NotificationCode::LeasePaymentOverdueDigest)->sole()->params['count']);
        }
    }

    /**
     * Un retard d'un jour dans une agence neuve, avec son agent.
     *
     * @return array{LeasePayment, User}
     */
    private function echeanceDAgence(?Customer $locataire = null): array
    {
        $agence = Agency::factory()->create();
        $agent = User::factory()->create();
        AgentProfile::factory()->create(['user_id' => $agent->id, 'agency_id' => $agence->id]);
        $bien = Property::factory()->create(['agency_id' => $agence->id]);
        PropertyCollaborator::create(['property_id' => $bien->id, 'user_id' => $agent->id, 'role' => CollaboratorRole::Agent->value, 'invited_at' => now()]);

        return [$this->payment(['due_date' => '2026-09-29'], $locataire, ['property_id' => $bien->id, 'agency_id' => $agence->id]), $agent];
    }

    private function lesAvisLeventPour(User ...$destinataires): void
    {
        $ids = array_map(fn (User $user): int => $user->id, $destinataires);
        AppNotification::creating(function (AppNotification $avis) use ($ids): void {
            if (in_array((int) $avis->user_id, $ids, true)) {
                throw new \RuntimeException('avis en panne');
            }
        });
    }

    private function assertLaTacheEchoue(string $message): void
    {
        try {
            $this->run_();
        } catch (\RuntimeException $e) {
            $this->assertSame($message, $e->getMessage());

            return;
        }
        $this->fail('La tâche devait finir en échec.');
    }

    // ─── TCK-602 — le lien de paiement dans la relance ─────────────────────────────────

    /**
     * TCK-602 (ADR-0051 §1) — la relance d'un locataire SANS COMPTE porte le lien de paiement quand
     * un fournisseur sert l'agence : le même d'une relance à l'autre.
     */
    public function test_tck602_la_relance_porte_le_lien_de_paiement_quand_un_fournisseur_sert_l_agence(): void
    {
        config()->set('app.frontend_url', 'https://front.test');
        Carbon::setTestNow('2026-09-30 08:00:00');
        $tenant = Customer::factory()->create(['user_id' => null, 'phone' => '+221 77 123 45 67']);
        $payment = $this->payment(['due_date' => '2026-09-29'], $tenant);

        $this->run_();
        $this->assertArrayNotHasKey('payment_url', self::envoisALaDemande(NotificationCode::LeasePaymentOverdue)->sole()[0]->params);

        Integration::factory()->create([
            'agency_id' => $payment->lease->agency_id,
            'provider' => 'wave',
            'is_active' => true,
            'credentials' => ['api_key' => 'k', 'webhook_secret' => 's'],
        ]);
        Carbon::setTestNow('2026-10-06 08:00:00');
        $this->run_();

        $url = self::envoisALaDemande(NotificationCode::LeasePaymentOverdue)->last()[0]->params['payment_url'] ?? null;
        $this->assertMatchesRegularExpression('#^https://front\.test/fr/pay/[A-Za-z0-9_-]{43}$#', (string) $url);
        // Le même lien d'une relance à l'autre : celui qu'un nouvel appel relit.
        $this->assertSame($url, app(LeasePaymentLinkService::class)->urlFor($payment, locale: 'fr'));
    }

    /**
     * VERIF-602 M2 — un locataire AVEC compte ne reçoit jamais le lien porteur : ni dans sa cloche
     * (`app_notifications.params`, `body`), ni dans l'envoi ; aucun lien n'est même émis pour lui.
     */
    public function test_tck602_un_compte_ne_recoit_jamais_le_lien_porteur(): void
    {
        config()->set('app.frontend_url', 'https://front.test');
        Carbon::setTestNow('2026-10-06 08:00:00');
        $payment = $this->payment(['due_date' => '2026-09-29']);
        $tenant = $payment->lease->tenant->user;
        Integration::factory()->create([
            'agency_id' => $payment->lease->agency_id,
            'provider' => 'wave',
            'is_active' => true,
            'credentials' => ['api_key' => 'k', 'webhook_secret' => 's'],
        ]);

        $this->run_();

        $row = $this->rows($tenant, NotificationCode::LeasePaymentOverdue)->sole();
        $this->assertArrayNotHasKey('payment_url', $row->params);
        $this->assertStringNotContainsString('/pay/', (string) $row->body);
        Notification::assertSentTo($tenant, CodedNotification::class, fn (CodedNotification $n): bool => ! array_key_exists('payment_url', $n->params));
        $this->assertSame(0, LeasePaymentLink::query()->count());
    }

    // ─── P324.08 (ADR-0152 § 6, TCK-3764) — un loyer échu avant la signature ─────────────

    /** @return list<string> « jour → échéance relancée », pour le locataire, du premier au dernier jour joué */
    private function relancesJourParJour(Lease $bail, string $du, string $au): array
    {
        $relances = [];
        for ($jour = Carbon::parse($du.' 08:00:00'); $jour->toDateString() <= $au; $jour = $jour->copy()->addDay()) {
            Carbon::setTestNow($jour);
            $avant = $this->rows($bail->tenant->user, NotificationCode::LeasePaymentOverdue)->pluck('id');
            $this->run_();
            foreach ($this->rows($bail->tenant->user, NotificationCode::LeasePaymentOverdue)->whereNotIn('id', $avant) as $avis) {
                $relances[] = $jour->toDateString().' → '.$avis->params['due_date'];
            }
        }

        return $relances;
    }

    public function test_un_bail_signe_trois_jours_apres_l_echeance_se_relance_une_fois_a_sept_jours(): void
    {
        Carbon::setTestNow('2026-12-08 17:00:00');
        $loyer = $this->payment(['due_date' => '2026-12-05', 'status' => PaymentStatus::Pending], lease: ['signed_at' => '2026-12-08 17:00:00']);

        $this->assertSame(['2026-12-15 → 2026-12-05'], $this->relancesJourParJour($loyer->lease, '2026-12-08', '2026-12-31'));

        $this->assertCount(1, $this->rows($loyer->lease->landlord, NotificationCode::LeasePaymentOverdueLandlord));
        // Les jours annoncés restent comptés depuis l'échéance ; le dossier d'impayé sait de quoi la relance compte.
        $this->assertSame(10, $this->rows($loyer->lease->tenant->user, NotificationCode::LeasePaymentOverdue)->sole()->params['days']);
        $this->assertSame(['signed_7'], array_column(app(LeasePaymentReminderReader::class)->forPayment($loyer->fresh()), 'milestone'));
    }

    public function test_un_bail_de_six_mois_n_a_qu_une_relance_celle_de_la_derniere_echeance_d_avant_la_signature(): void
    {
        Carbon::setTestNow('2026-12-10 10:00:00');
        $dernier = $this->payment(['due_date' => '2026-12-05', 'status' => PaymentStatus::Pending], lease: ['signed_at' => '2026-12-10 10:00:00']);
        foreach (['2026-10-05', '2026-11-05'] as $ancienne) {
            LeasePayment::factory()->create(['lease_id' => $dernier->lease_id, 'amount' => 150000, 'status' => PaymentStatus::Pending, 'due_date' => $ancienne]);
        }

        $this->assertSame(['2026-12-17 → 2026-12-05'], $this->relancesJourParJour($dernier->lease, '2026-12-10', '2026-12-31'));
    }

    public function test_la_derniere_echeance_payee_ne_laisse_pas_sa_place_a_une_plus_ancienne(): void
    {
        Carbon::setTestNow('2026-12-10 10:00:00');
        $ancienne = $this->payment(['due_date' => '2026-11-05', 'status' => PaymentStatus::Pending], lease: ['signed_at' => '2026-12-10 10:00:00']);
        LeasePayment::factory()->paid()->create(['lease_id' => $ancienne->lease_id, 'due_date' => '2026-12-05']);

        $this->assertSame([], $this->relancesJourParJour($ancienne->lease, '2026-12-10', '2026-12-31'));
    }

    public function test_une_echeance_du_jour_de_la_signature_ou_apres_garde_ses_jalons(): void
    {
        Carbon::setTestNow('2026-12-05 09:00:00');
        $loyer = $this->payment(['due_date' => '2026-12-05', 'status' => PaymentStatus::Pending], lease: ['signed_at' => '2026-12-05 09:00:00']);

        $this->assertSame(['2026-12-06 → 2026-12-05', '2026-12-12 → 2026-12-05'], $this->relancesJourParJour($loyer->lease, '2026-12-05', '2026-12-31'));
    }
}
