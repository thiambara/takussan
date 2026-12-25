<?php

namespace Tests\Feature\Payments;

use App\Models\Agency;
use App\Models\Enums\PaymentStatus;
use App\Models\LeasePaymentLink;
use App\Models\User;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Tests\Support\LeaseDueFixture;
use Tests\TestCase;

/**
 * TCK-602 (ADR-0051 §1) — le lien de paiement vu par qui relance : émettre (idempotent),
 * régénérer, révoquer — sous l'autorisation de l'initiation (`update`, TCK-587).
 */
class LeasePaymentLinkTest extends TestCase
{
    use LeaseDueFixture, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Http::preventStrayRequests();
        config()->set('app.frontend_url', 'https://front.test');
    }

    public function test_the_agent_issues_reads_regenerates_and_revokes_the_link(): void
    {
        $ctx = $this->leaseDue();
        $this->actingAs($ctx['agent'], 'sanctum');
        $path = '/api/lease-payments/'.$ctx['payment']->id.'/payment-link';

        $first = $this->postJson($path)->assertOk()->json('data.url');
        $this->assertMatchesRegularExpression('#^https://front\.test/pay/[A-Za-z0-9_-]{43}$#', $first);
        $this->assertSame($first, $this->postJson($path)->assertOk()->json('data.url'));

        $second = $this->postJson($path, ['regenerate' => true])->assertOk()->json('data.url');
        $this->assertNotSame($first, $second);
        $this->assertSame(1, LeasePaymentLink::query()->whereNull('revoked_at')->count());
        $this->assertSame(2, LeasePaymentLink::query()->count());

        $this->deleteJson($path)->assertOk()->assertJsonPath('data.revoked', true);
        $this->deleteJson($path)->assertOk()->assertJsonPath('data.revoked', false);
        $this->getJson('/api/pay/'.substr($second, strlen('https://front.test/pay/')))->assertStatus(410);

        $this->assertSame(1, DB::table('activity_log')->where('event', 'lease_payment_link_revoked')->count());
        $this->assertSame(3, DB::table('activity_log')->where('event', 'lease_payment_link_issued')->count());
        // Raccord TCK-601 (ADR-0044 §3) — la ligne appartient à l'agence du BAIL, et ne porte ni jeton
        // ni URL.
        $rows = DB::table('activity_log')->whereIn('event', ['lease_payment_link_issued', 'lease_payment_link_revoked'])->get();
        $this->assertSame([$ctx['agency']->id], $rows->pluck('agency_id')->map(fn ($id) => (int) $id)->unique()->values()->all());
        foreach ($rows as $row) {
            $this->assertStringNotContainsString('/pay/', (string) $row->properties);
            $this->assertStringNotContainsString(substr($second, -43), (string) $row->properties);
        }
    }

    /**
     * TCK-3186 (P264.06) — l'agence lit quand le lien EN COURS a été ouvert, dans l'échéancier du bail ; le locataire
     * et le bailleur n'ont pas cette clé. Une seule requête pour la page, quel que soit le nombre d'échéances.
     */
    public function test_l_agence_lit_quand_le_lien_en_cours_a_ete_ouvert(): void
    {
        $this->freezeSecond();
        $ctx = $this->leaseDue();
        $path = '/api/lease-payments/'.$ctx['payment']->id.'/payment-link';
        $echeancier = "/api/leases/{$ctx['lease']->id}/payments";
        $this->actingAs($ctx['agent'], 'sanctum');

        $this->getJson($echeancier)->assertOk()->assertJsonPath('data.0.payment_link_opened_at', null);
        $url = $this->postJson($path)->assertOk()->json('data.url');
        $this->getJson($echeancier)->assertOk()->assertJsonPath('data.0.payment_link_opened_at', null);

        $this->getJson('/api/pay/'.substr($url, strlen('https://front.test/pay/')))->assertOk();
        $lectures = 0;
        DB::listen(function (QueryExecuted $q) use (&$lectures): void {
            $lectures += str_contains($q->sql, 'from "lease_payment_links"') ? 1 : 0;
        });
        $this->getJson($echeancier)->assertOk()
            ->assertJsonPath('data.0.payment_link_opened_at', now()->format('Y-m-d\TH:i:sP'));
        $this->assertSame(1, $lectures);

        // Un lien régénéré n'a pas encore été ouvert.
        $this->postJson($path, ['regenerate' => true])->assertOk();
        $this->getJson($echeancier)->assertOk()->assertJsonPath('data.0.payment_link_opened_at', null);

        $this->actingAs($ctx['tenant'], 'sanctum')->getJson($echeancier)->assertOk()
            ->assertJsonMissingPath('data.0.payment_link_opened_at');
    }

    /** P325.07 (TCK-3767, décision du porteur) — à moins de sept jours de sa fin, une relance porte un lien neuf ; avant, le même. */
    public function test_a_reminder_near_the_end_of_the_link_carries_a_new_one(): void
    {
        $ctx = $this->leaseDue(payment: ['due_date' => now()->toDateString()]);
        $this->actingAs($ctx['agent'], 'sanctum');
        $path = '/api/lease-payments/'.$ctx['payment']->id.'/payment-link';
        $premier = $this->postJson($path)->assertOk()->json('data.url');

        $this->travel(50)->days();
        $this->assertSame($premier, $this->postJson($path)->assertOk()->json('data.url'), 'dix jours restants');

        $this->travel(5)->days();
        $neuf = $this->postJson($path)->assertOk()->json('data.url');
        $this->assertNotSame($premier, $neuf, 'cinq jours restants');
        $this->getJson('/api/pay/'.substr($premier, -43))->assertStatus(410);
        $this->getJson('/api/pay/'.substr($neuf, -43))->assertOk();
        $this->assertSame($neuf, $this->postJson($path)->assertOk()->json('data.url'), 'la relance suivante rend le même');
    }

    public function test_another_agency_and_a_guest_cannot_issue_it(): void
    {
        $ctx = $this->leaseDue();
        $path = '/api/lease-payments/'.$ctx['payment']->id.'/payment-link';

        $this->postJson($path)->assertUnauthorized();

        $outsider = User::factory()->withAgentProfile(Agency::factory()->create())->create();
        $this->actingAs($outsider, 'sanctum');
        $this->postJson($path)->assertForbidden();
        $this->deleteJson($path)->assertForbidden();
        $this->assertSame(0, LeasePaymentLink::query()->count());
    }

    public function test_a_settled_instalment_gets_no_link(): void
    {
        $ctx = $this->leaseDue();
        DB::table('lease_payments')->where('id', $ctx['payment']->id)->update(['status' => PaymentStatus::Paid->value, 'paid_at' => now(), 'late_fee_paid_at' => now()]);
        $this->actingAs($ctx['agent'], 'sanctum');

        $this->postJson('/api/lease-payments/'.$ctx['payment']->id.'/payment-link')
            ->assertStatus(409)->assertJsonPath('code', 'payment.not_payable');
        $this->assertSame(0, LeasePaymentLink::query()->count());
    }

    /**
     * Raccord TCK-596 — une échéance ANNULÉE par un renouvellement ne se paie plus : aucun lien
     * neuf (409), et le lien déjà envoyé rend 410 à la lecture comme à l'initiation, sans appel
     * sortant.
     */
    public function test_a_cancelled_instalment_gets_no_link_and_its_sent_link_is_gone(): void
    {
        $ctx = $this->leaseDue();
        $this->actingAs($ctx['agent'], 'sanctum');
        $path = '/api/lease-payments/'.$ctx['payment']->id.'/payment-link';
        $token = substr($this->postJson($path)->assertOk()->json('data.url'), strlen('https://front.test/pay/'));

        DB::table('lease_payments')->where('id', $ctx['payment']->id)->update(['status' => PaymentStatus::Cancelled->value]);

        $this->postJson($path)->assertStatus(409)->assertJsonPath('code', 'payment.not_payable');
        $this->postJson($path, ['regenerate' => true])->assertStatus(409);
        $this->assertSame(1, LeasePaymentLink::query()->count());

        $this->app['auth']->forgetGuards();
        $this->getJson("/api/pay/{$token}")->assertStatus(410)->assertJsonPath('code', 'pay_link.gone');
        $this->postJson("/api/pay/{$token}/initiate", ['provider' => 'wave'])->assertStatus(410);
        Http::assertNothingSent();
    }

    /**
     * VERIF-602 m3 (S9) — deux émissions simultanées sur une échéance se sérialisent sur la ligne
     * parent : `lease_payments` est relue `FOR UPDATE` dans la transaction qui émet, avant l'écriture
     * du lien.
     */
    public function test_issuing_a_link_locks_the_instalment_row_first(): void
    {
        $ctx = $this->leaseDue();
        $this->actingAs($ctx['agent'], 'sanctum');
        $base = DB::transactionLevel();
        $seen = [];
        DB::listen(function (QueryExecuted $query) use (&$seen): void {
            if (preg_match('/from "lease_payments".*for update/is', $query->sql)) {
                $seen[] = ['lock', DB::transactionLevel()];
            } elseif (str_contains($query->sql, 'insert into "lease_payment_links"')) {
                $seen[] = ['insert', DB::transactionLevel()];
            }
        });
        $this->postJson('/api/lease-payments/'.$ctx['payment']->id.'/payment-link')->assertOk();

        $this->assertSame(['lock', 'insert'], array_column($seen, 0));
        $this->assertGreaterThan($base, $seen[0][1]);
        $this->assertSame($seen[0][1], $seen[1][1], 'Même transaction.');
    }
}
