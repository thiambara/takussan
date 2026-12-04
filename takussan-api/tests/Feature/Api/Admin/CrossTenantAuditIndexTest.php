<?php

namespace Tests\Feature\Api\Admin;

use App\Models\Activity;
use App\Models\Agency;
use App\Models\Lease;
use App\Models\Property;
use App\Models\Setting;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * TCK-3077 — `GET admin/audit` au contrat des noms (commun avec l'accueil) : auteur, objet et opérateur NOMMÉS,
 * famille, avant → après tiré des propriétés EXPURGÉES ; filtres par famille, par consultation et par objet (clé
 * stable). Le jeu reprend les écrivains réels (`UserSupportService::log`, `PlatformSettingService::persist`).
 */
class CrossTenantAuditIndexTest extends TestCase
{
    use RefreshDatabase;

    private User $operateur;

    protected function setUp(): void
    {
        parent::setUp();
        $this->operateur = $this->actingAsRole('super_admin', ['first_name' => 'Pape', 'last_name' => 'Ndiaye']);
    }

    /** @return array<string, mixed> */
    private function entree(int $id, string $requete = ''): array
    {
        $lignes = collect($this->getJson('/api/admin/audit?per_page=200'.$requete)->assertOk()->json('data'));

        return $lignes->firstWhere('id', $id) ?? $this->fail("L'entrée {$id} manque à l'index.");
    }

    /** @return list<int> */
    private function ids(string $requete): array
    {
        return collect($this->getJson('/api/admin/audit?per_page=200&'.$requete)->assertOk()->json('data'))->pluck('id')->all();
    }

    private function deblocage(User $cible): Activity
    {
        return activity('UserSupport')->causedBy($this->operateur)->performedOn($cible)
            ->withProperties(['actor_id' => $this->operateur->id, 'target_user_id' => $cible->id, 'reason' => 'Bloquée par erreur'])
            ->event('super_admin_account_unlocked')->log('User support action super_admin_account_unlocked');
    }

    public function test_ac1_l_auteur_et_l_objet_sont_nommes_et_la_famille_rendue(): void
    {
        $awa = User::factory()->create(['first_name' => 'Awa', 'last_name' => 'Ndiaye']);
        $log = $this->deblocage($awa);

        $entree = $this->entree($log->id);

        $this->assertSame(['id' => $this->operateur->id, 'name' => 'Pape Ndiaye'], $entree['causer']);
        $this->assertSame(['type' => 'user', 'id' => $awa->id, 'label' => 'Awa Ndiaye'], $entree['subject']);
        $this->assertSame('accounts', $entree['family']);
        $this->assertNull($entree['impersonator']);
        $this->assertStringNotContainsString('App\\\\', (string) json_encode($entree));
        $this->assertStringNotContainsString('App\\', (string) json_encode($entree, JSON_UNESCAPED_SLASHES));
    }

    public function test_ac1_une_action_faite_en_consultant_un_compte_nomme_l_operateur_derriere(): void
    {
        $fatou = User::factory()->create(['first_name' => 'Fatou', 'last_name' => 'Sow']);
        $bien = Property::factory()->create(['title' => 'Studio Point E']);
        $bail = Lease::factory()->create(['property_id' => $bien->id]);
        $log = activity('Lease')->causedBy($fatou)->performedOn($bail)->event('lease_payment_link_issued')->log('x');
        Activity::query()->whereKey($log->id)->update(['impersonator_id' => $this->operateur->id]);

        $entree = $this->entree($log->id);

        $this->assertSame(['id' => $fatou->id, 'name' => 'Fatou Sow'], $entree['causer']);
        $this->assertSame(['id' => $this->operateur->id, 'name' => 'Pape Ndiaye'], $entree['impersonator']);
        $this->assertSame(['type' => 'lease', 'id' => $bail->id, 'label' => 'Studio Point E'], $entree['subject']);
        $this->assertSame('account_consultation', $entree['family']);
        $this->assertSame([$log->id], array_values(array_intersect($this->ids('filter[impersonated]=1'), [$log->id])));
        $this->assertNotContains($this->deblocage($fatou)->id, $this->ids('filter[impersonated]=1'));
    }

    public function test_ac2_le_reglage_rend_son_avant_apres_par_sa_cle(): void
    {
        $reglage = Setting::query()->create(['key' => 'lease.late_fee_percent', 'value' => 3, 'scope' => 'global']);
        $log = activity('Admin')->causedBy($this->operateur)->performedOn($reglage)
            ->withProperties(['key' => 'lease.late_fee_percent', 'old_value' => 5, 'new_value' => 3])
            ->event('super_admin_setting_updated')->log('Paramètre plateforme modifié');

        $entree = $this->entree($log->id);

        $this->assertSame([['field' => 'lease.late_fee_percent', 'before' => 5, 'after' => 3]], $entree['changes']);
        $this->assertSame('settings', $entree['family']);
        $this->assertSame(['type' => 'platform_setting', 'id' => $reglage->id, 'label' => 'lease.late_fee_percent'], $entree['subject']);
    }

    /**
     * AC2 — la non-fuite. Les valeurs secrètes ne sont protégées QUE par l'expurgation (une clé neutre, `metadata`,
     * qui porte un jeton, et un JSON recopié en chaîne) : tirer `changes` des propriétés brutes les ferait passer.
     */
    public function test_ac2_changes_est_tire_des_proprietes_expurgees(): void
    {
        $agence = Agency::factory()->create();
        $log = activity('Agency')->causedBy($this->operateur)->performedOn($agence)
            ->withProperties([
                'old' => ['metadata' => ['token' => 'jeton-avant'], 'payload' => '{"password":"mdp-avant"}', 'name' => 'Avant'],
                'attributes' => ['metadata' => ['token' => 'jeton-apres'], 'payload' => '{"password":"mdp-apres"}', 'name' => 'Après', 'api_token' => 'secret-brut'],
            ])
            ->event('updated')->log('updated');
        $reglageSecret = activity('Admin')->causedBy($this->operateur)
            ->withProperties(['key' => 'payments.stripe_secret', 'old_value' => 'sk_old', 'new_value' => 'sk_new'])
            ->event('super_admin_setting_updated')->log('x');

        $json = (string) json_encode([$this->entree($log->id)['changes'], $this->entree($reglageSecret->id)['changes']], JSON_UNESCAPED_UNICODE);

        foreach (['jeton-avant', 'jeton-apres', 'mdp-avant', 'mdp-apres', 'secret-brut', 'sk_old', 'sk_new'] as $secret) {
            $this->assertStringNotContainsString($secret, $json, "« {$secret} » est passé dans `changes`.");
        }
        $this->assertStringContainsString('Après', $json);
        $this->assertSame([], $this->entree($reglageSecret->id)['changes']);
    }

    public function test_filtre_par_famille_et_par_objet_cle_stable(): void
    {
        $awa = User::factory()->create();
        $agence = Agency::factory()->create(['name' => 'Dakar Immo']);
        $deblocage = $this->deblocage($awa);
        $reglage = activity('Admin')->causedBy($this->operateur)
            ->withProperties(['key' => 'lease.late_fee_percent', 'old_value' => 5, 'new_value' => 3])
            ->event('super_admin_setting_updated')->log('x');
        $suspension = activity('Admin')->causedBy($this->operateur)->performedOn($agence)
            ->withProperties(['old_status' => 'verified', 'new_status' => 'suspended'])
            ->event('super_admin_agency_suspended')->log('x');

        $reglages = $this->ids('filter[family]=settings');
        $this->assertContains($reglage->id, $reglages);
        $this->assertNotContains($deblocage->id, $reglages);

        $this->assertSame([$suspension->id], array_values(array_intersect(
            $this->ids("filter[subject_type]=agency&filter[subject_id]={$agence->id}"),
            [$suspension->id, $deblocage->id, $reglage->id],
        )));
        $this->assertSame([['field' => 'status', 'before' => 'verified', 'after' => 'suspended']], $this->entree($suspension->id)['changes']);
        $this->getJson('/api/admin/audit?filter[family]=inconnue')->assertOk()->assertJsonPath('meta.total', 0);
    }

    public function test_le_total_du_journal_accompagne_un_filtre(): void
    {
        $this->deblocage(User::factory()->create());
        $tout = Activity::query()->count();

        $this->getJson('/api/admin/audit?filter[family]=settings')->assertOk()->assertJsonPath('meta.journal_total', $tout);
        $this->getJson('/api/admin/audit')->assertOk()->assertJsonPath('meta.journal_total', $tout)->assertJsonPath('meta.total', $tout);
        $this->getJson('/api/admin/audit')->assertJsonPath('meta.events_by_family.settings', fn (array $e) => in_array('super_admin_setting_updated', $e, true));
    }
}
