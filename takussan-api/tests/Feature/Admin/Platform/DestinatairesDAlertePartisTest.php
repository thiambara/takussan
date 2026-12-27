<?php

namespace Tests\Feature\Admin\Platform;

use App\Jobs\SendAdminAlert;
use App\Models\Agency;
use App\Models\AlertDelivery;
use App\Models\AlertRule;
use App\Models\Announcement;
use App\Models\Enums\UserStatus;
use App\Models\Profiles\PlatformProfile;
use App\Models\User;
use App\Services\Account\AccountDeletionService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Queue;
use Tests\ApiTestCase;

/** TCK-4087 (P387) — les listes rangées en JSON de la console, quand la personne ou l'agence citée est partie. */
class DestinatairesDAlertePartisTest extends ApiTestCase
{
    use RefreshDatabase;

    /** @param list<string> $emails */
    private function regle(array $emails, bool $active = true): AlertRule
    {
        return AlertRule::create([
            'event' => 'ops_queue_stalled',
            'channels_json' => ['email'],
            'recipients_json' => ['emails' => $emails],
            'is_active' => $active,
        ]);
    }

    /** @return list<string> */
    private function prevenus(AlertRule $rule): array
    {
        return array_column(SendAdminAlert::targets($rule->refresh()), 'address');
    }

    public function test_l_operateur_retire_et_le_compte_bloque_ne_recoivent_plus_les_alertes(): void
    {
        $retire = User::factory()->create(['email' => 'retire@example.test']);
        $profil = PlatformProfile::factory()->create(['user_id' => $retire->id, 'revoked_at' => null]);
        $bloque = User::factory()->create(['email' => 'bloque@example.test']);
        $rule = $this->regle(['Retire@example.test', 'bloque@example.test', 'equipe@example.test']);
        $this->assertCount(3, $this->prevenus($rule));

        $profil->forceFill(['revoked_at' => now()])->save();
        $bloque->forceFill(['status' => UserStatus::Blocked])->save();

        $this->assertSame(['equipe@example.test'], $this->prevenus($rule));
        $this->apiActingAsRole('super_admin');
        $ligne = $this->apiGet('/api/admin/alert-rules')->assertOk()->json('data.0');
        $this->assertEqualsCanonicalizing(['Retire@example.test', 'bloque@example.test'], $ligne['departed_emails']);
        $this->assertTrue($ligne['reaches_someone']);
    }

    public function test_l_effacement_du_compte_sort_son_adresse_des_regles(): void
    {
        $parti = User::factory()->create(['email' => 'parti@example.test']);
        $rule = $this->regle(['Parti@example.test', 'equipe@example.test']);

        $envoi = AlertDelivery::factory()->create(['channel' => 'email', 'recipient_label' => 'Parti@example.test']);

        app(AccountDeletionService::class)->anonymize($parti, false);

        $this->assertStringNotContainsString('arti@', $envoi->refresh()->recipient_label);

        $this->assertSame(['emails' => ['equipe@example.test']], $rule->refresh()->recipients_json);
    }

    public function test_une_regle_active_sans_destinataire_se_refuse_et_son_test_aussi(): void
    {
        Queue::fake();
        $this->apiActingAsRole('super_admin');
        $corps = ['event' => 'ops_queue_stalled', 'channels' => ['email'], 'recipients' => ['emails' => []]];

        $this->apiPost('/api/admin/alert-rules', $corps)->assertStatus(422)->assertJsonPath('code', 'alert_rule.no_recipient');
        $this->assertSame(0, AlertRule::query()->count());

        $rule = $this->regle([], false);
        $this->apiPatch("/api/admin/alert-rules/{$rule->id}", ['is_active' => true])->assertStatus(422);
        $this->apiPost("/api/admin/alert-rules/{$rule->id}/test")->assertStatus(422)->assertJsonPath('code', 'alert_rule.no_recipient');
        Queue::assertNotPushed(SendAdminAlert::class);
        $this->assertFalse($this->apiGet('/api/admin/alert-rules')->json('data.0.reaches_someone'));

        // Une règle vidée par un départ s'éteint et change d'événement sans blocage.
        $rule->forceFill(['is_active' => true])->save();
        $this->apiPatch("/api/admin/alert-rules/{$rule->id}", ['event' => 'ops_health_degraded'])->assertOk();
        $this->apiPatch("/api/admin/alert-rules/{$rule->id}", ['is_active' => false])->assertOk();
    }

    public function test_une_annonce_qui_vise_une_agence_supprimee_se_corrige_et_se_compte(): void
    {
        $this->apiActingAsRole('super_admin');
        [$partie, $autrePartie] = Agency::factory()->count(2)->create()->all();
        $annonce = Announcement::query()->create([
            'title' => ['fr' => 'Avis', 'en' => 'Notice'], 'body' => ['fr' => 'Ce soir.', 'en' => 'Tonight.'],
            'severity' => 'info', 'segment' => ['agency_ids' => [$partie->id]],
            'starts_at' => now()->subMinute(), 'is_active' => true,
        ]);
        $partie->delete();
        $autrePartie->delete();
        $segment = ['agency_ids' => [$partie->id]];

        $this->apiPatch("/api/admin/announcements/{$annonce->id}", ['title' => ['fr' => 'Avis corrigé', 'en' => 'Notice'], 'segment' => $segment])->assertOk();
        $this->assertSame($segment, $annonce->refresh()->segment);
        $this->apiPost('/api/admin/announcements/audience', ['segment' => $segment, 'announcement_id' => $annonce->id])
            ->assertOk()->assertJsonPath('data.count', 0);

        $this->apiPatch("/api/admin/announcements/{$annonce->id}", ['segment' => ['agency_ids' => [$autrePartie->id]]])
            ->assertStatus(422)->assertJsonValidationErrors(['segment.agency_ids.0']);
    }
}
