<?php

namespace Tests\Unit\Testing;

use PHPUnit\Framework\TestCase;
use SebastianBergmann\CodeCoverage\Report\Clover;
use Symfony\Component\Filesystem\Filesystem;
use Tests\Support\CoverageGate;
use Tests\Support\RawCoverage;

/** TCK-3096 — le cliquet lit un clover réuni de plusieurs runners : il doit dire ce qu'une seule exécution dirait. */
class RawCoverageTest extends TestCase
{
    private string $racine;

    protected function setUp(): void
    {
        // `realpath` : php-code-coverage résout les liens, et le dossier temporaire de macOS en est un.
        $this->racine = realpath(sys_get_temp_dir()).'/takussan-couverture-'.bin2hex(random_bytes(6));
        mkdir($this->racine.'/app', 0o777, true);
        // Lignes exécutables : 5, 7 et 10 pour Deux.php ; 3 pour Jamais.php, que rien ne charge.
        file_put_contents($this->racine.'/app/Deux.php', <<<'PHP'
            <?php
            function deux(bool $a): int
            {
                // le corps
                if ($a) {

                    return 1;
                }

                return 2;
            }
            PHP);
        file_put_contents($this->racine.'/app/Jamais.php', "<?php\nfunction jamais(): int {\n    return 3;\n}\n");
    }

    protected function tearDown(): void
    {
        (new Filesystem)->remove($this->racine);
    }

    public function test_une_ligne_jouee_par_un_seul_processus_est_couverte(): void
    {
        $deux = $this->racine.'/app/Deux.php';
        RawCoverage::write($this->racine.'/1', [$deux => [5 => 1, 7 => 1, 10 => -1]], $this->racine);
        RawCoverage::write($this->racine.'/2', [$deux => [5 => 1, 7 => -1, 10 => -1]], $this->racine);

        $union = RawCoverage::union(glob($this->racine.'/[12]/*.json') ?: []);

        $this->assertSame(['app/Deux.php' => [5 => 1, 7 => 1, 10 => -1]], $union);
        $this->assertSame([2, 4], $this->mesure($union), 'Jamais.php, que rien ne charge, compte au dénominateur.');
    }

    public function test_les_deux_branches_jouees_sur_deux_runners_s_additionnent(): void
    {
        $deux = $this->racine.'/app/Deux.php';
        RawCoverage::write($this->racine.'/1', [$deux => [5 => 1, 7 => 1, 10 => -1]], $this->racine);
        RawCoverage::write($this->racine.'/2', [$deux => [5 => 1, 7 => -1, 10 => 1]], $this->racine);

        $this->assertSame([3, 4], $this->mesure(RawCoverage::union(glob($this->racine.'/[12]/*.json') ?: [])));
    }

    /**
     * @param  array<string, array<int, int>>  $union
     * @return array{int, int}
     */
    private function mesure(array $union): array
    {
        $clover = $this->racine.'/clover.xml';
        (new Clover)->process(RawCoverage::report($union, $this->racine), $clover);
        $cliquet = CoverageGate::fromClover((string) file_get_contents($clover));

        return [$cliquet->executedLines, $cliquet->executableLines];
    }
}
