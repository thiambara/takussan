<?php

namespace Tests\Unit\Architecture;

use App\Services\Admin\ScheduledRunRecorder;
use App\Support\Jobs\CatalogueDesTaches;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Contracts\Queue\ShouldQueue;
use RecursiveDirectoryIterator;
use RecursiveIteratorIterator;
use ReflectionClass;
use Tests\TestCase;

/**
 * TCK-3071 (audit 13, décision 3a) — le recensement du catalogue des tâches : toute classe `ShouldQueue` concrète
 * sous `app/` (tâches, mais aussi notifications, écouteurs et e-mails mis en file : tous finissent dans
 * `failed_jobs`) et tout événement planifié de `routes/console.php` a son entrée — nom lisible, domaine, sûreté du
 * rejeu. Une entrée qui ne vise plus rien rougit aussi : le catalogue ne garde pas de morts.
 */
class CatalogueDesTachesTest extends TestCase
{
    public function test_toute_classe_mise_en_file_sous_app_a_son_entree(): void
    {
        $absentes = array_values(array_filter($this->classesEnFile(), fn (string $classe): bool => CatalogueDesTaches::entree($classe) === null));

        $this->assertSame([], $absentes, 'Classes mises en file sans entrée dans CatalogueDesTaches (clé, domaine, rejeu).');
    }

    public function test_tout_evenement_planifie_a_son_entree(): void
    {
        $absents = [];
        foreach (app(Schedule::class)->events() as $evenement) {
            $nom = ScheduledRunRecorder::nomDe($evenement);
            if (CatalogueDesTaches::entree($nom) === null) {
                $absents[] = $nom;
            }
        }

        $this->assertNotEmpty(app(Schedule::class)->events(), 'Le planificateur est vide : la garde ne voit rien.');
        $this->assertSame([], array_values(array_unique($absents)), 'Tâches planifiées sans entrée dans CatalogueDesTaches.');
    }

    public function test_aucune_entree_ne_vise_une_tache_disparue(): void
    {
        $planifiees = array_map(ScheduledRunRecorder::nomDe(...), app(Schedule::class)->events());
        $connues = [...$this->classesEnFile(), ...$planifiees];

        $this->assertSame([], array_values(array_diff(CatalogueDesTaches::types(), $connues)));
    }

    public function test_chaque_entree_a_un_domaine_et_un_rejeu_connus_et_une_cle_unique(): void
    {
        $cles = [];
        foreach (CatalogueDesTaches::types() as $type) {
            $entree = CatalogueDesTaches::entree($type);
            $this->assertContains($entree['domain'], CatalogueDesTaches::DOMAINES, $type);
            $this->assertContains($entree['replay'], [CatalogueDesTaches::SAFE, CatalogueDesTaches::UNSAFE], $type);
            $this->assertMatchesRegularExpression('/^[a-z][a-z0-9_]*$/', $entree['key'], $type);
            $cles[] = $entree['key'];
        }

        $this->assertSame([], array_values(array_diff_assoc($cles, array_unique($cles))), 'Clés en double.');
    }

    /** Une classe hors catalogue (d'un paquet) : `unknown`, jamais sûre. */
    public function test_une_classe_inconnue_n_est_jamais_rejouable_sans_risque(): void
    {
        $this->assertSame(['type' => 'Vendor\\Job', 'key' => null, 'domain' => null, 'replay' => 'unknown'], CatalogueDesTaches::decrire('Vendor\\Job'));
        $this->assertFalse(CatalogueDesTaches::rejouableSansRisque('Vendor\\Job'));
        $this->assertFalse(CatalogueDesTaches::rejouableSansRisque(null));
    }

    /** @return list<class-string> */
    private function classesEnFile(): array
    {
        $racine = app_path();
        $trouvees = [];
        foreach (new RecursiveIteratorIterator(new RecursiveDirectoryIterator($racine)) as $fichier) {
            if (! $fichier->isFile() || $fichier->getExtension() !== 'php') {
                continue;
            }
            $classe = 'App\\'.str_replace('/', '\\', substr($fichier->getPathname(), strlen($racine) + 1, -4));
            if (! class_exists($classe)) {
                continue;
            }
            $reflexion = new ReflectionClass($classe);
            if (! $reflexion->isAbstract() && $reflexion->implementsInterface(ShouldQueue::class)) {
                $trouvees[] = $classe;
            }
        }
        sort($trouvees);

        return $trouvees;
    }
}
