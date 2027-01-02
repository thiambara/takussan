<?php

namespace Tests\Feature\Models;

use App\Models\Concerns\HydratationRapide;
use App\Models\Enums\LeaseStatus;
use App\Models\Lease;
use Illuminate\Database\Eloquent\Model;
use PHPUnit\Framework\Attributes\DataProvider;
use ReflectionClass;
use Symfony\Component\Finder\Finder;
use Tests\TestCase;

/** TCK-4104 — un modèle cloné ({@see HydratationRapide}) est celui qu'Eloquent construirait, et n'en partage rien. */
class HydratationRapideTest extends TestCase
{
    /** @return iterable<string, array{class-string<Model>}> */
    public static function modeles(): iterable
    {
        $racine = dirname(__DIR__, 3).'/app/Models';
        foreach (Finder::create()->files()->name('*.php')->in($racine) as $fichier) {
            $classe = 'App\\Models\\'.str_replace(['/', '.php'], ['\\', ''], $fichier->getRelativePathname());
            if (is_subclass_of($classe, Model::class) && ! (new ReflectionClass($classe))->isAbstract()
                && in_array(HydratationRapide::class, class_uses_recursive($classe), true)) {
                yield $classe => [$classe];
            }
        }
    }

    /** @param  class-string<Model>  $classe */
    #[DataProvider('modeles')]
    public function test_un_modele_clone_egale_un_modele_construit(string $classe): void
    {
        $construit = (new $classe)->setConnection((new $classe)->getConnectionName());
        $construit->setTable($construit->getTable());

        $this->assertEquals($construit, (new $classe)->newInstance());
        foreach ((array) (new $classe)->newInstance() as $propriete => $valeur) {
            $this->assertIsNotObject($valeur, "{$propriete} serait partagé entre les lignes.");
        }
    }

    public function test_une_ligne_ne_change_pas_la_suivante(): void
    {
        $premiere = (new Lease)->newInstance(['notes' => 'une']);
        $premiere->mergeCasts(['notes' => 'array'])->setHidden(['id'])->setRelation('tenant', null);

        $seconde = (new Lease)->newInstance();

        $this->assertNull($seconde->getAttribute('notes'));
        $this->assertArrayNotHasKey('notes', $seconde->getCasts());
        $this->assertNotContains('id', $seconde->getHidden());
        $this->assertFalse($seconde->relationLoaded('tenant'));
        $this->assertSame(LeaseStatus::class, $seconde->getCasts()['status']);
    }

    public function test_un_cast_pose_sur_la_requete_suit_ses_lignes(): void
    {
        $source = (new Lease)->mergeCasts(['compte' => 'integer']);

        $this->assertSame(3, $source->newFromBuilder(['compte' => '3'])->getAttribute('compte'));
        $this->assertSame('3', (new Lease)->newFromBuilder(['compte' => '3'])->getAttribute('compte'));
    }
}
