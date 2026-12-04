<?php

namespace Tests\Feature\Audit;

use App\Models\Activity;
use App\Models\Agency;
use App\Models\FeatureFlag;
use App\Models\Lease;
use App\Models\Property;
use App\Models\Setting;
use App\Models\User;
use App\Services\Audit\ActivityLabels;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/**
 * TCK-3077 — le résolveur unique des noms d'auteur et d'objet ({@see ActivityLabels}), commun au journal d'audit et à
 * l'accueil de la console : chaque type d'objet nommé, l'objet supprimé, et jamais une requête par ligne.
 */
class ActivityLabelsTest extends TestCase
{
    use RefreshDatabase;

    private function ligne(?User $auteur, object $objet, string $event = 'updated', array $proprietes = []): Activity
    {
        return Activity::create([
            'log_name' => 'T3077',
            'description' => $event,
            'event' => $event,
            'subject_type' => $objet::class,
            'subject_id' => $objet->getKey(),
            'causer_type' => $auteur ? User::class : null,
            'causer_id' => $auteur?->id,
            'properties' => $proprietes,
        ]);
    }

    /** @return list<array<string, mixed>> */
    private function resoudre(): array
    {
        return app(ActivityLabels::class)->resolve(Activity::query()->where('log_name', 'T3077')->orderBy('id')->get());
    }

    public function test_chaque_type_d_objet_est_nomme_par_le_nom_que_la_console_affiche(): void
    {
        $auteur = User::factory()->create(['first_name' => 'Mariama', 'last_name' => 'Diallo']);
        $personne = User::factory()->create(['first_name' => 'Awa', 'last_name' => 'Ndiaye']);
        $agence = Agency::factory()->create(['name' => 'Dakar Immo']);
        $bien = Property::factory()->create(['title' => 'Studio Point E']);
        $bail = Lease::factory()->create(['property_id' => $bien->id]);
        $reglage = Setting::query()->create(['key' => 'lease.late_fee_percent', 'value' => ['value' => 3], 'scope' => 'global']);
        $drapeau = FeatureFlag::query()->create(['key' => 'phone_login', 'label' => 'Connexion', 'enabled' => true]);

        foreach ([$personne, $agence, $bien, $bail, $reglage, $drapeau] as $objet) {
            $this->ligne($auteur, $objet);
        }
        $this->ligne(null, $agence, 'super_admin_agency_suspended');

        $lignes = $this->resoudre();
        $objets = collect($lignes)->pluck('subject');
        $this->assertSame(
            [['user', 'Awa Ndiaye'], ['agency', 'Dakar Immo'], ['property', 'Studio Point E'], ['lease', 'Studio Point E'], ['platform_setting', 'lease.late_fee_percent'], ['feature_flag', 'phone_login'], ['agency', 'Dakar Immo']],
            $objets->map(fn (array $o) => [$o['type'], $o['label']])->all(),
        );
        $this->assertSame(['id' => $auteur->id, 'name' => 'Mariama Diallo'], $lignes[0]['causer']);
        // Le système (aucun auteur) rend `causer: null`.
        $this->assertNull($lignes[6]['causer']);
        $this->assertStringNotContainsString('App\\', json_encode($lignes));
    }

    public function test_un_objet_supprime_rend_son_type_et_son_id_sans_libelle(): void
    {
        $auteur = User::factory()->create();
        $drapeau = FeatureFlag::query()->create(['key' => 'ephemere', 'label' => 'Éphémère', 'enabled' => false]);
        $this->ligne($auteur, $drapeau, 'deleted');
        $id = $drapeau->id;
        $drapeau->delete();

        $this->assertSame(['type' => 'feature_flag', 'id' => $id, 'label' => null], $this->resoudre()[0]['subject']);
    }

    public function test_le_nombre_de_requetes_ne_depend_pas_du_nombre_de_lignes(): void
    {
        $compter = function (): int {
            $lignes = Activity::query()->where('log_name', 'T3077')->orderBy('id')->get();
            DB::flushQueryLog();
            DB::enableQueryLog();
            app(ActivityLabels::class)->resolve($lignes);
            $n = count(DB::getQueryLog());
            DB::disableQueryLog();

            return $n;
        };
        $semer = function (int $tours): void {
            for ($i = 0; $i < $tours; $i++) {
                $auteur = User::factory()->create();
                $bien = Property::factory()->create();
                foreach ([User::factory()->create(), Agency::factory()->create(), $bien, Lease::factory()->create(['property_id' => $bien->id]), Setting::query()->create(['key' => 'k'.uniqid(), 'value' => ['value' => 1], 'scope' => 'global'])] as $objet) {
                    $this->ligne($auteur, $objet);
                }
            }
        };

        $semer(5); // 25 lignes, cinq types d'objets, cinq auteurs
        $pour25 = $compter();
        $semer(5); // 50 lignes
        $pour50 = $compter();

        $this->assertSame($pour25, $pour50, "Une requête par ligne : {$pour25} requêtes pour 25 lignes, {$pour50} pour 50.");
    }
}
