<?php

namespace Tests\Feature\Pont;

use App\Models\Customer;
use App\Models\Enums\InventoryStatus;
use App\Models\Inventory;
use App\Models\Lease;
use App\Models\Property;
use App\Models\User;
use App\Notifications\LeaseSignatureCodeNotification;
use App\Services\Lease\LeaseSignatureService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Notifications\AnonymousNotifiable;
use Illuminate\Notifications\ChannelManager;
use Illuminate\Routing\Middleware\ThrottleRequests;
use Illuminate\Support\Facades\Notification;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\ApiTestCase;
use Tests\Support\FakeSmsRouter;
use Tests\Support\SceneDuLienDAction;

/**
 * TCK-2982 (ADR-0132 § 5, ADR-0098) — signer un état des lieux par lien exige un code à 6 chiffres envoyé au
 * NUMÉRO DU LIEN : sans code, refus ; code faux, refus ; code juste, signé et le lien consommé. Un refus ne
 * consomme pas le lien.
 */
class SignatureParLienTest extends ApiTestCase
{
    use RefreshDatabase;
    use SceneDuLienDAction;

    private const SIGNATURE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAvMBAOeufn4AAAAASUVORK5CYII=';

    private const NUMERO_DU_LIEN = '+221770007788';

    private User $locataire;

    private Inventory $inventaire;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $bailleur = User::factory()->create();
        $bien = Property::factory()->create(['user_id' => $bailleur->id]);
        $this->locataire = User::factory()->create(['phone' => '+221770001234', 'phone_verified_at' => now()]);
        $fiche = Customer::factory()->create(['user_id' => $this->locataire->id]);
        $bail = Lease::factory()->create(['property_id' => $bien->id, 'landlord_id' => $bailleur->id, 'tenant_id' => $fiche->id]);
        $this->inventaire = Inventory::factory()->pendingSignature()->create([
            'lease_id' => $bail->id, 'property_id' => $bien->id, 'tenant_id' => $fiche->id, 'conducted_by' => $bailleur->id,
        ]);
    }

    public function test_sans_code_refus_et_le_lien_n_est_pas_consomme(): void
    {
        [$jeton, $lien] = $this->lien($this->locataire, 'inventory.sign', $this->inventaire, self::NUMERO_DU_LIEN);

        $this->postJson("/api/a/{$jeton}", ['signature' => self::SIGNATURE])
            ->assertUnprocessable()->assertJsonPath('code', 'action_link.code_required');

        $this->assertFalse((bool) $this->inventaire->fresh()->tenant_signed);
        $this->assertNull($lien->fresh()->used_at);
    }

    public function test_code_faux_refus_et_le_lien_n_est_pas_consomme(): void
    {
        [$jeton, $lien] = $this->lien($this->locataire, 'inventory.sign', $this->inventaire, self::NUMERO_DU_LIEN);
        $code = $this->demanderLeCode($jeton);

        $this->postJson("/api/a/{$jeton}", ['signature' => self::SIGNATURE, 'code' => $code === '000000' ? '111111' : '000000'])
            ->assertUnprocessable()->assertJsonPath('code', 'action_link.code_invalid');

        $this->assertFalse((bool) $this->inventaire->fresh()->tenant_signed);
        $this->assertNull($lien->fresh()->used_at);
    }

    public function test_code_juste_signe_et_consomme_le_lien(): void
    {
        [$jeton, $lien] = $this->lien($this->locataire, 'inventory.sign', $this->inventaire, self::NUMERO_DU_LIEN);
        $code = $this->demanderLeCode($jeton);

        $this->postJson("/api/a/{$jeton}", ['signature' => self::SIGNATURE, 'code' => $code])
            ->assertOk()->assertJsonPath('data.state', 'done')->assertJsonPath('data.object.tenant_signed', true);

        $this->assertTrue((bool) $this->inventaire->fresh()->tenant_signed);
        $this->assertSame(hash('sha256', self::SIGNATURE), $this->inventaire->fresh()->tenant_signature_hash);
        $this->assertNotNull($lien->fresh()->used_at);
        $this->postJson("/api/a/{$jeton}", ['signature' => self::SIGNATURE, 'code' => $code])->assertStatus(410);
    }

    /** La preuve du code est gardée comme sur place (ADR-0098 § 5) : méthode `link_otp`, canal, numéro masqué ; jamais le code. */
    public function test_la_signature_par_lien_garde_la_preuve_du_code(): void
    {
        [$jeton] = $this->lien($this->locataire, 'inventory.sign', $this->inventaire, self::NUMERO_DU_LIEN);
        $code = $this->demanderLeCode($jeton);

        $this->postJson("/api/a/{$jeton}", ['signature' => self::SIGNATURE, 'code' => $code])->assertOk();

        $signe = $this->inventaire->fresh();
        $this->assertSame(Inventory::TENANT_METHOD_LINK_OTP, $signe->tenant_signature_method);
        $this->assertSame('sms', $signe->tenant_otp_channel);
        $this->assertSame(LeaseSignatureService::maskPhone(self::NUMERO_DU_LIEN), $signe->tenant_otp_destination);
        $this->assertNotNull($signe->tenant_signed_ip);
        $this->assertNull($signe->tenant_signed_via_user_id);
        $this->assertStringNotContainsString($code, $signe->tenant_otp_channel.'|'.$signe->tenant_otp_destination);
        $this->assertNotSame(self::NUMERO_DU_LIEN, $signe->tenant_otp_destination);
    }

    public function test_un_code_juste_sans_signature_est_refuse_et_ne_consomme_ni_le_lien_ni_le_code(): void
    {
        [$jeton, $lien] = $this->lien($this->locataire, 'inventory.sign', $this->inventaire, self::NUMERO_DU_LIEN);
        $code = $this->demanderLeCode($jeton);

        $this->postJson("/api/a/{$jeton}", ['code' => $code])->assertUnprocessable()->assertJsonValidationErrors(['signature']);
        $this->postJson("/api/a/{$jeton}", ['code' => $code, 'signature' => ''])->assertUnprocessable();

        $this->assertFalse((bool) $this->inventaire->fresh()->tenant_signed);
        $this->assertNull($lien->fresh()->used_at);
        // Le code n'a pas été essayé : il sert encore.
        $this->postJson("/api/a/{$jeton}", ['signature' => self::SIGNATURE, 'code' => $code])->assertOk();
    }

    public function test_le_code_part_au_numero_du_lien_et_pas_au_compte(): void
    {
        [$jeton] = $this->lien($this->locataire, 'inventory.sign', $this->inventaire, self::NUMERO_DU_LIEN);

        $this->postJson("/api/a/{$jeton}/code")->assertOk()->assertJsonPath('data.channel', 'sms');

        Notification::assertSentOnDemand(
            LeaseSignatureCodeNotification::class,
            fn ($n, array $canaux, AnonymousNotifiable $a) => ($a->routes['sms'] ?? null) === self::NUMERO_DU_LIEN,
        );
        Notification::assertNotSentTo($this->locataire, LeaseSignatureCodeNotification::class);
    }

    /** Sans `Notification::fake()` : le code passe par le VRAI `SmsChannel` et le pilote SMS de test, au numéro du lien. */
    public function test_le_code_part_par_le_vrai_canal_sms_au_numero_du_lien(): void
    {
        Notification::swap(new ChannelManager($this->app));
        // Le seul faux est le routeur des fournisseurs : `SmsChannel` est le vrai.
        $sms = FakeSmsRouter::install();
        [$jeton, $lien] = $this->lien($this->locataire, 'inventory.sign', $this->inventaire, self::NUMERO_DU_LIEN);

        $this->postJson("/api/a/{$jeton}/code")->assertOk()->assertJsonPath('data.channel', 'sms');

        $this->assertCount(1, $sms->sent);
        $this->assertCount(1, $sms->sentTo(self::NUMERO_DU_LIEN));
        $this->assertSame([], $sms->sentTo((string) $this->locataire->phone));
        $this->assertSame(1, preg_match('/\b(\d{6})\b/', $sms->sent[0]['message'], $m));
        $this->postJson("/api/a/{$jeton}", ['signature' => self::SIGNATURE, 'code' => $m[1]])->assertOk();
        $this->assertNotNull($lien->fresh()->used_at);
    }

    public function test_le_code_n_est_envoye_que_pour_un_lien_de_signature(): void
    {
        $this->monterLaSceneDuLien();
        [$jeton] = $this->lien($this->bailleur, 'property_visit.confirm', $this->visiteAConfirmer(), self::NUMERO_DU_LIEN);

        $this->postJson("/api/a/{$jeton}/code")->assertNotFound();
        Notification::assertNothingSent();
    }

    /** TCK-3289 (P271.02) — plus rien à signer pour cette partie : la lecture le dit, sans consommer le lien ni envoyer de code. */
    #[DataProvider('etatsDesLieuxSansSignatureAttendue')]
    public function test_un_etat_des_lieux_qui_n_attend_plus_la_signature_le_dit_a_la_lecture(array $attributs): void
    {
        [$jeton, $lien] = $this->lien($this->locataire, 'inventory.sign', $this->inventaire, self::NUMERO_DU_LIEN);
        // L'autre partie a signé : le geste reste attendu de celle-ci.
        $this->inventaire->forceFill(['owner_signed' => true])->save();
        $this->getJson("/api/a/{$jeton}")->assertOk()->assertJsonPath('data.state', 'open');

        $this->inventaire->forceFill(['owner_signed' => false, ...$attributs])->save();

        $this->getJson("/api/a/{$jeton}")->assertOk()
            ->assertJsonPath('data.gesture', 'inventory.sign')
            ->assertJsonPath('data.state', 'not_expected');
        $this->assertNull($lien->fresh()->used_at);
        Notification::assertNothingSent();
    }

    /** @return array<string, array{0: array<string, mixed>}> */
    public static function etatsDesLieuxSansSignatureAttendue(): array
    {
        return [
            'déjà signé par cette partie' => [['tenant_signed' => true]],
            'signé par tous' => [['tenant_signed' => true, 'owner_signed' => true, 'status' => InventoryStatus::Signed]],
            'contesté : il ne se signe plus' => [['status' => InventoryStatus::Disputed]],
        ];
    }

    /** TCK-3311 (P271.02) — plus partie au bail, ou bien supprimé : rien de l'état des lieux ne se lit plus. */
    #[DataProvider('droitsPerdusSurUnEtatDesLieux')]
    public function test_une_partie_qui_a_perdu_le_droit_ne_lit_plus_rien_de_l_etat_des_lieux(string $perte, bool $signe): void
    {
        $this->inventaire->forceFill(['tenant_signed' => $signe])->save();
        [$jeton, $lien] = $this->lien($this->locataire, 'inventory.sign', $this->inventaire, self::NUMERO_DU_LIEN);
        $bail = $this->inventaire->lease;
        $bien = $this->inventaire->property;
        $fiche = $bail->tenant;

        match ($perte) {
            'autre locataire' => $fiche->forceFill(['user_id' => User::factory()->create()->id])->save(),
            'bail supprimé' => $bail->delete(),
            'bien supprimé' => $bien->delete(),
        };
        $this->assertLienSansProjection($jeton, $lien);
        Notification::assertNotSentTo($this->locataire, LeaseSignatureCodeNotification::class);

        match ($perte) {
            'autre locataire' => $fiche->forceFill(['user_id' => $this->locataire->id])->save(),
            'bail supprimé' => $bail->restore(),
            'bien supprimé' => $bien->restore(),
        };
        $this->getJson("/api/a/{$jeton}")->assertOk()->assertJsonPath('data.state', $signe ? 'not_expected' : 'open');
    }

    /** @return array<string, array{0: string, 1: bool}> */
    public static function droitsPerdusSurUnEtatDesLieux(): array
    {
        return [
            'la fiche du bail passe à un autre compte' => ['autre locataire', false],
            'bail supprimé' => ['bail supprimé', false],
            'bien supprimé' => ['bien supprimé', false],
            'bien supprimé, déjà signé' => ['bien supprimé', true],
        ];
    }

    /** TCK-3785 (P329.03) — l'envoi du code et le refus d'un renvoi trop tôt disent tous deux les secondes à attendre. */
    public function test_l_envoi_du_code_et_le_renvoi_trop_tot_rendent_le_delai(): void
    {
        $this->freezeSecond();
        [$jeton] = $this->lien($this->locataire, 'inventory.sign', $this->inventaire, self::NUMERO_DU_LIEN);

        $this->postJson("/api/a/{$jeton}/code")->assertOk()->assertJsonPath('data.retry_after', 60);

        $this->travel(20)->seconds();
        $this->postJson("/api/a/{$jeton}/code")
            ->assertTooManyRequests()
            ->assertJsonPath('code', 'action_link.resend_too_soon')
            ->assertJsonPath('retry_after', 40);

        $this->travel(40)->seconds();
        $this->postJson("/api/a/{$jeton}/code")->assertOk()->assertJsonPath('data.retry_after', 60);
    }

    /**
     * TCK-3785 (P329.03) — l'essai qui pose le verrou le dit tout de suite (423), comme pour le bail et la signature sur
     * place ; chaque 423 porte les secondes restantes, à la signature comme à la demande d'un code.
     */
    public function test_le_cinquieme_code_faux_rend_le_verrou_et_son_delai(): void
    {
        $this->freezeSecond();
        [$jeton, $lien] = $this->lien($this->locataire, 'inventory.sign', $this->inventaire, self::NUMERO_DU_LIEN);
        $code = $this->demanderLeCode($jeton);
        $faux = ['signature' => self::SIGNATURE, 'code' => $code === '000000' ? '111111' : '000000'];

        foreach (range(1, 4) as $essai) {
            $this->postJson("/api/a/{$jeton}", $faux)->assertUnprocessable()->assertJsonPath('code', 'action_link.code_invalid');
        }
        $this->postJson("/api/a/{$jeton}", $faux)
            ->assertStatus(423)->assertJsonPath('code', 'action_link.code_locked')->assertJsonPath('retry_after', 900);

        $this->travel(5)->minutes();
        $this->postJson("/api/a/{$jeton}", ['signature' => self::SIGNATURE, 'code' => $code])
            ->assertStatus(423)->assertJsonPath('code', 'action_link.code_locked')->assertJsonPath('retry_after', 600);
        $this->postJson("/api/a/{$jeton}/code")
            ->assertStatus(423)->assertJsonPath('code', 'action_link.code_locked')->assertJsonPath('retry_after', 600);

        $this->travel(10)->minutes();
        $this->postJson("/api/a/{$jeton}/code")->assertOk();
        $this->assertFalse((bool) $this->inventaire->fresh()->tenant_signed);
        $this->assertNull($lien->fresh()->used_at);
    }

    /** TCK-3785 (P329.03) — un code juste mais expiré est refusé comme un code faux : la réponse ne distingue pas les deux. */
    public function test_un_code_expire_est_refuse_comme_un_code_faux(): void
    {
        [$jeton] = $this->lien($this->locataire, 'inventory.sign', $this->inventaire, self::NUMERO_DU_LIEN);
        $code = $this->demanderLeCode($jeton);
        $faux = $this->postJson("/api/a/{$jeton}", ['signature' => self::SIGNATURE, 'code' => $code === '000000' ? '111111' : '000000']);

        $this->travel(11)->minutes();
        $expire = $this->postJson("/api/a/{$jeton}", ['signature' => self::SIGNATURE, 'code' => $code])->assertUnprocessable();

        $this->assertSame($faux->json(), $expire->json());
        $this->assertSame('action_link.code_invalid', $expire->json('code'));
    }

    /**
     * P339.07 (TCK-4013) — la borne horaire des SMS se compte au numéro du lien : atteinte, elle se dit avec son délai avant
     * d'émettre un code. Le dernier code parti reste donc le bon.
     */
    public function test_la_borne_des_sms_du_numero_du_lien_se_dit_sans_emettre_de_code(): void
    {
        $this->withoutMiddleware(ThrottleRequests::class);
        $this->freezeSecond();
        config()->set('sms.rate_limit.per_user_per_hour', 5);
        Notification::swap(new ChannelManager($this->app));
        $sms = FakeSmsRouter::install();
        [$jeton] = $this->lien($this->locataire, 'inventory.sign', $this->inventaire, self::NUMERO_DU_LIEN);
        foreach (range(1, 5) as $envoi) {
            $this->postJson("/api/a/{$jeton}/code")->assertOk();
            $this->travel(1)->minutes();
        }

        $this->postJson("/api/a/{$jeton}/code")
            ->assertTooManyRequests()
            ->assertJsonPath('code', 'action_link.sms_limit_reached')
            ->assertJsonPath('retry_after', 3300)
            ->assertJsonPath('params.minutes', 55)
            ->assertHeader('Retry-After', '3300');

        $this->assertCount(5, $sms->sentTo(self::NUMERO_DU_LIEN));
        $this->postJson("/api/a/{$jeton}", ['signature' => self::SIGNATURE, 'code' => $sms->lastCodeFor(self::NUMERO_DU_LIEN)])->assertOk();
    }

    private function demanderLeCode(string $jeton): string
    {
        $this->postJson("/api/a/{$jeton}/code")->assertOk();
        $code = null;
        Notification::assertSentOnDemand(LeaseSignatureCodeNotification::class, function (LeaseSignatureCodeNotification $n) use (&$code): bool {
            $code = $n->code;

            return true;
        });

        return (string) $code;
    }

    /** P367.01 — la page donne la version et la fiche où relire ; un contenu changé refuse le code, puis la signature. */
    public function test_un_etat_des_lieux_change_depuis_la_page_ne_se_signe_pas_par_lien(): void
    {
        [$jeton, $lien] = $this->lien($this->locataire, 'inventory.sign', $this->inventaire, self::NUMERO_DU_LIEN);
        $page = $this->getJson("/api/a/{$jeton}")->assertOk()->assertJsonPath('data.object.id', $this->inventaire->id);
        $lue = $page->json('data.object.content_version');
        $this->inventaire->update(['notes' => 'Retenue de 150 000 F pour la porte']);

        $this->postJson("/api/a/{$jeton}/code", ['expected_version' => $lue])
            ->assertStatus(409)->assertJsonPath('code', 'common.changed_since_read');
        $code = $this->demanderLeCode($jeton);
        $this->postJson("/api/a/{$jeton}", ['signature' => self::SIGNATURE, 'code' => $code, 'expected_version' => $lue])->assertStatus(409);
        $this->assertNull($lien->fresh()->used_at);

        $relue = $this->getJson("/api/a/{$jeton}")->json('data.object.content_version');
        $this->postJson("/api/a/{$jeton}", ['signature' => self::SIGNATURE, 'code' => $code, 'expected_version' => $relue])->assertOk();
    }
}
