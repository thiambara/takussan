<?php

namespace Tests\Feature\Invitation;

use App\Models\Agency;
use App\Models\Enums\AgencyKind;
use App\Models\Invitation;
use App\Models\Profiles\AgentProfile;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Routing\Middleware\ThrottleRequests;
use Illuminate\Support\Facades\Mail;
use Illuminate\Testing\TestResponse;
use Tests\Support\FakeSmsRouter;
use Tests\TestCase;

/**
 * Inviter un numéro dont l'indicatif ne reçoit pas nos codes (`sms.otp_allowed_country_codes`). TCK-3857 (P329.01,
 * ADR-0123, amendement du 2026-12-26) : un lien partagé, que seul le code ouvre, n'est ni créé ni renouvelé.
 */
class IndicatifNonServiTest extends TestCase
{
    use RefreshDatabase;

    private const ETRANGER = '+33612345678';

    private const SERVI = '+221770009271';

    private Agency $agency;

    private FakeSmsRouter $sms;

    protected function setUp(): void
    {
        parent::setUp();
        config(['auth.phone_login.enabled' => true, 'sms.otp_allowed_country_codes' => ['221']]);
        $this->withoutMiddleware(ThrottleRequests::class);
        Mail::fake();
        $this->sms = FakeSmsRouter::install();
        $this->agency = Agency::factory()->create(['kind' => AgencyKind::Standard]);
        $this->actingAsRole('agency_admin', ['agency_id' => $this->agency->id]);
    }

    public function test_un_lien_partage_vers_un_indicatif_non_servi_n_est_pas_cree(): void
    {
        $reponse = $this->partager(self::ETRANGER)->assertUnprocessable()
            ->assertJsonPath('code', 'invitation.share_country_not_allowed')
            ->assertJsonValidationErrors('phone');

        $this->assertSame($reponse->json('message'), $reponse->json('errors.phone.0'));
        $this->assertSame(0, Invitation::query()->count());
        $this->assertSame(0, AgentProfile::query()->whereNull('user_id')->count());
    }

    public function test_un_lien_partage_vers_un_indicatif_servi_est_cree(): void
    {
        $this->partager(self::SERVI)->assertCreated();
    }

    /** Le refus suit la configuration : il tombe si l'indicatif s'ouvre. */
    public function test_le_refus_tombe_quand_l_indicatif_s_ouvre(): void
    {
        config(['sms.otp_allowed_country_codes' => ['221', '33']]);

        $this->partager(self::ETRANGER)->assertCreated();
    }

    /** Un compte qui a déjà vérifié ce numéro accepte connecté, sans code (ADR-0123 § 4). */
    public function test_un_numero_deja_verifie_par_un_compte_recoit_un_lien_qu_il_peut_accepter(): void
    {
        $compte = User::factory()->create(['phone' => self::ETRANGER, 'phone_verified_at' => now()]);

        $this->partager(self::ETRANGER)->assertCreated();

        $jeton = Invitation::query()->sole()->token;
        $this->actingAs($compte, 'sanctum')->postJson("/api/invitations/{$jeton}/accept")->assertOk();
    }

    /** Un numéro seulement saisi sur un compte ne prouve rien. */
    public function test_un_numero_porte_sans_etre_verifie_ne_leve_pas_le_refus(): void
    {
        User::factory()->create(['phone' => self::ETRANGER, 'phone_verified_at' => null]);

        $this->partager(self::ETRANGER)->assertUnprocessable();
    }

    /** « Repartager » : refusé avant tout changement de jeton, l'ancien lien tient. */
    public function test_un_renouvellement_refuse_laisse_l_ancien_lien_intact(): void
    {
        config(['sms.otp_allowed_country_codes' => ['221', '33']]);
        $this->partager(self::ETRANGER)->assertCreated();
        $invitation = Invitation::query()->sole();
        config(['sms.otp_allowed_country_codes' => ['221']]);

        $this->postJson("/api/invitations/{$invitation->id}/share-link")->assertUnprocessable()
            ->assertJsonPath('code', 'invitation.share_country_not_allowed')
            ->assertJsonValidationErrors('phone');

        $this->assertSame($invitation->getAttributes(), $invitation->fresh()->getAttributes());
        $this->getJson("/api/public/invitations/{$invitation->token}")->assertOk();
    }

    private function partager(string $numero): TestResponse
    {
        return $this->postJson("/api/agencies/{$this->agency->id}/agents/invite", [
            'role' => 'agent', 'first_name' => 'Awa', 'last_name' => 'Ndiaye', 'phone' => $numero, 'delivery' => 'share',
        ]);
    }
}
