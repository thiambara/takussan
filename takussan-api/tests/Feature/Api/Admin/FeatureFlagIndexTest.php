<?php

namespace Tests\Feature\Api\Admin;

use App\Domain\Features\Flag;
use App\Models\Agency;
use App\Models\FeatureFlag;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\Profiles\ServiceProviderProfile;
use App\Models\User;
use App\Services\Features\FeatureFlagEvaluator;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * TCK-3075 (audit 13 § 8, décision 10a) — ce que « Fonctions activables » lit sur `GET admin/feature-flags` :
 *
 *  · la bascule de session de l'opérateur (`override`, `override_expires_at`), d'où part « Pour vous » — et non plus
 *    `enabled_for_me`, vrai dès que la fonction est ouverte à tous ;
 *  · les segments sous une forme fixe, avec le NOM des agences ciblées (les jetons) ;
 *  · la liste fermée des rôles ciblables (`meta.profile_types`), proposés en cases ;
 *  · `global_only` : la fonction lue sans compte ne se cible pas.
 *
 * Et la portée : `tests/fixtures/portee-des-fonctions.json` est lue ici par `evaluate()` et par la console, qui en
 * déduit ce que dit sa phrase — les segments se cumulent en « ou ».
 */
class FeatureFlagIndexTest extends TestCase
{
    use RefreshDatabase;

    public function test_la_bascule_de_session_est_rendue_avec_son_echeance(): void
    {
        $this->travelTo(now()->startOfMinute());
        $operateur = $this->actingAsRole('super_admin');
        FeatureFlag::query()->updateOrCreate(['key' => Flag::HostAutoSpace->value], ['label' => Flag::HostAutoSpace->value, 'enabled' => true, 'segments_json' => null]);

        $ligne = fn (): array => collect($this->getJson('/api/admin/feature-flags')->assertOk()->json('data'))->firstWhere('key', Flag::HostAutoSpace->value);

        // Ouverte à tous, sans bascule : l'état évalué est vrai, la bascule est absente.
        $this->assertTrue($ligne()['enabled_for_me']);
        $this->assertNull($ligne()['override']);
        $this->assertNull($ligne()['override_expires_at']);

        app(FeatureFlagEvaluator::class)->setOverride($operateur, Flag::HostAutoSpace->value, true);
        $this->assertTrue($ligne()['override']);
        $this->assertSame(now()->addHour()->utc()->format('Y-m-d\TH:i:s'), substr((string) $ligne()['override_expires_at'], 0, 19));

        // « Arrêter » pose `false` pour l'heure : la bascule est rendue telle quelle, pas effacée.
        $this->postJson('/api/admin/feature-flags/'.Flag::HostAutoSpace->value.'/override', ['enabled' => false])->assertOk();
        $this->assertFalse($ligne()['override']);
        $this->assertFalse($ligne()['enabled_for_me']);
    }

    public function test_les_agences_ciblees_sont_nommees_et_les_segments_ont_une_forme_fixe(): void
    {
        $this->actingAsRole('super_admin');
        $dakar = Agency::factory()->create(['name' => 'Dakar Immo']);
        $thies = Agency::factory()->create(['name' => 'Thiès Properties']);
        FeatureFlag::query()->updateOrCreate(['key' => Flag::HostAutoSpace->value], [
            'label' => Flag::HostAutoSpace->value,
            'enabled' => true,
            'segments_json' => ['roles' => ['agent'], 'agency_ids' => [$dakar->id, $thies->id, 999999], 'rollout_percentage' => 30],
        ]);

        $reponse = $this->getJson('/api/admin/feature-flags')->assertOk();
        $lignes = collect($reponse->json('data'))->keyBy('key');

        $this->assertSame([
            'roles' => ['agent'],
            'agency_ids' => [$dakar->id, $thies->id, 999999],
            'rollout_percentage' => 30,
            // Une agence disparue garde son identifiant, sans nom.
            'agencies' => [['id' => $dakar->id, 'name' => 'Dakar Immo'], ['id' => $thies->id, 'name' => 'Thiès Properties']],
        ], $lignes[Flag::HostAutoSpace->value]['segments']);
        // Sans ligne stockée : un objet vide de forme fixe, jamais `[]`.
        $this->assertSame(['roles' => [], 'agency_ids' => [], 'rollout_percentage' => 0, 'agencies' => []], $lignes[Flag::MediaWatermark->value]['segments']);
        $this->assertStringStartsWith('{', (string) json_encode($reponse->json('data.0.segments')));
    }

    public function test_la_liste_des_roles_ciblables_est_fermee_et_couvre_profile_types(): void
    {
        $this->actingAsRole('super_admin');

        $this->assertSame(FeatureFlagEvaluator::PROFILE_TYPES, $this->getJson('/api/admin/feature-flags')->assertOk()->json('meta.profile_types'));
        $this->assertLessThanOrEqual(7, count(FeatureFlagEvaluator::PROFILE_TYPES));

        // Un compte qui porte tous les profils : chaque type qu'il émet est ciblable.
        $tout = $this->actingAsRole('super_admin');
        AgencyAdminProfile::factory()->create(['user_id' => $tout->id]);
        AgentProfile::factory()->create(['user_id' => $tout->id]);
        OwnerProfile::factory()->create(['user_id' => $tout->id]);
        ServiceProviderProfile::factory()->create(['user_id' => $tout->id]);
        $emis = $tout->fresh()->profileTypes()->all();
        $this->assertSame([], array_values(array_diff($emis, FeatureFlagEvaluator::PROFILE_TYPES)));
        $this->assertContains('tenant', FeatureFlagEvaluator::PROFILE_TYPES);
    }

    public function test_une_fonction_lue_sans_compte_se_dit_globale(): void
    {
        $this->actingAsRole('super_admin');

        $global = array_column($this->getJson('/api/admin/feature-flags')->assertOk()->json('data'), 'global_only', 'key');

        $this->assertSame([
            Flag::MediaWatermark->value => true,
            Flag::HostAutoSpace->value => false,
            Flag::RadarMandate->value => true,
        ], $global);
    }

    /** @return array<string, array{array<string,mixed>}> */
    public static function casDePortee(): array
    {
        $json = json_decode((string) file_get_contents(__DIR__.'/../../../fixtures/portee-des-fonctions.json'), true, flags: JSON_THROW_ON_ERROR);

        $out = [];
        foreach ($json['cas'] as $cas) {
            $out[$cas['nom']] = [$cas];
        }

        return $out;
    }

    /**
     * AC4 — la portée que la console écrit est celle qu'`evaluate()` applique : chaque compte du fichier partagé est
     * servi, ou non, comme il le dit.
     *
     * @param  array<string,mixed>  $cas
     */
    #[DataProvider('casDePortee')]
    public function test_la_portee_partagee_est_celle_d_evaluate(array $cas): void
    {
        $evaluateur = app(FeatureFlagEvaluator::class);
        $agences = ['A' => Agency::factory()->create(), 'B' => Agency::factory()->create()];
        $segments = $cas['segments'];
        $drapeau = new FeatureFlag(['key' => 'k_portee', 'enabled' => $cas['enabled'], 'segments_json' => [
            'roles' => $segments['roles'],
            'agency_ids' => array_map(fn (string $alias) => $agences[$alias]->id, $segments['agences']),
            'rollout_percentage' => $segments['rollout_percentage'],
        ]]);
        $part = (int) $segments['rollout_percentage'];

        foreach ($cas['comptes'] as $compte) {
            $user = $this->compteDansLeSeau($evaluateur, $part, (bool) $compte['dans_le_seau']);
            foreach ($compte['roles'] as $i => $role) {
                $agence = $agences[$compte['agences_du_compte'][$i] ?? $compte['agences_du_compte'][0] ?? 'B'];
                match ($role) {
                    'agent' => AgentProfile::factory()->create(['user_id' => $user->id, 'agency_id' => $agence->id]),
                    'owner' => OwnerProfile::factory()->create(['user_id' => $user->id, 'agency_id' => $agence->id]),
                    'agency_admin' => AgencyAdminProfile::factory()->create(['user_id' => $user->id, 'agency_id' => $agence->id]),
                };
            }

            $this->assertSame($compte['servi'], $evaluateur->evaluate($drapeau, $user->fresh()), "{$cas['nom']} : {$compte['nom']}");
        }
    }

    /** Un compte neuf dont le seau tombe dans la part (`bucket() < $part`), ou hors d'elle. */
    private function compteDansLeSeau(FeatureFlagEvaluator $evaluateur, int $part, bool $dedans): User
    {
        for ($essai = 0; $essai < 200; $essai++) {
            $user = User::factory()->create();
            $seau = $evaluateur->bucket('k_portee', $user->id);
            if (($seau < $part) === $dedans) {
                return $user;
            }
        }
        $this->fail('aucun compte '.($dedans ? 'dans' : 'hors de')." la part de {$part} % en 200 essais");
    }
}
