<?php

namespace Tests\Unit\Testing;

use InvalidArgumentException;
use PHPUnit\Framework\Attributes\TestWith;
use PHPUnit\Framework\TestCase;
use RuntimeException;
use Symfony\Component\Finder\Finder;
use Tests\Support\TestShard;

/** TCK-3096 — un fichier absent de toutes les parts serait un test que la CI ne joue plus, en vert. */
class TestShardTest extends TestCase
{
    #[TestWith([1])]
    #[TestWith([4])]
    #[TestWith([6])]
    public function test_les_parts_sont_disjointes_et_leur_reunion_est_la_suite_entiere(int $total): void
    {
        $racine = dirname(__DIR__, 3);
        $reunion = [];
        for ($part = 1; $part <= $total; $part++) {
            $reunion = [...$reunion, ...TestShard::files($racine, $part, $total)];
        }
        sort($reunion);

        // Relevé indépendant de TestShard : ce que `<directory>` de phpunit.xml ramasse.
        $attendus = [];
        foreach (Finder::create()->files()->name('*Test.php')->in([$racine.'/tests/Unit', $racine.'/tests/Feature']) as $fichier) {
            $attendus[] = substr($fichier->getPathname(), strlen($racine) + 1);
        }
        sort($attendus);

        $this->assertGreaterThan(1000, count($attendus));
        $this->assertSame($attendus, $reunion);
    }

    public function test_les_dossiers_partages_sont_ceux_de_phpunit_xml(): void
    {
        $xml = simplexml_load_string((string) file_get_contents(dirname(__DIR__, 3).'/phpunit.xml'));

        $this->assertNotFalse($xml);
        $this->assertSame(
            ['tests/Unit', 'tests/Feature'],
            array_map(strval(...), $xml->xpath('//testsuites/testsuite/directory') ?: []),
            'phpunit.xml a gagné ou perdu un dossier de tests : TestShard::weights() doit suivre.',
        );
    }

    #[TestWith([0, 6])]
    #[TestWith([7, 6])]
    #[TestWith([1, 0])]
    public function test_une_part_impossible_leve(int $part, int $total): void
    {
        $this->expectException(InvalidArgumentException::class);
        TestShard::files(dirname(__DIR__, 3), $part, $total);
    }

    public function test_la_configuration_ne_change_que_la_liste_des_tests(): void
    {
        $origine = (string) file_get_contents(dirname(__DIR__, 3).'/phpunit.xml');
        $reduite = TestShard::configuration($origine, ['tests/Unit/ATest.php']);

        $sansSuites = fn (string $xml): string => (string) preg_replace('#<testsuites>.*</testsuites>#s', '', $xml);
        $this->assertSame($sansSuites($origine), $sansSuites($reduite));
        $this->assertSame(
            ['tests/Unit/ATest.php'],
            array_map(strval(...), simplexml_load_string($reduite)->xpath('//testsuites//file') ?: []),
        );

        $this->expectException(RuntimeException::class);
        TestShard::configuration('<phpunit/>', ['tests/Unit/ATest.php']);
    }
}
