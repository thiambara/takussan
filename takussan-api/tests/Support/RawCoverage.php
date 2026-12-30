<?php

namespace Tests\Support;

use FilesystemIterator;
use RecursiveDirectoryIterator;
use RecursiveIteratorIterator;
use RuntimeException;
use SebastianBergmann\CodeCoverage\CodeCoverage;
use SebastianBergmann\CodeCoverage\Data\RawCodeCoverageData;
use SebastianBergmann\CodeCoverage\Driver\Driver;
use SebastianBergmann\CodeCoverage\Filter;

/**
 * La couverture relevée UNE fois par processus, au lieu d'une fois par test (TCK-3096).
 *
 * `--coverage-clover` fait relever PCOV par PHPUnit après chaque test, pour attribuer chaque ligne aux tests
 * qui la jouent. Le cliquet n'a pas besoin de cette attribution, et elle doublait la durée de la suite en CI
 * (1 220 s sans, 2 334 s avec, run 49877605709). Ici, PCOV démarre à l'amorçage, son relevé brut s'écrit à
 * l'extinction du processus, et `bin/merge-coverage.php` réunit ceux de tous les runners.
 *
 * L'analyse des lignes exécutables reste celle de php-code-coverage : 86 590 lignes au lieu de 86 592 (une
 * constante de classe repliée à la compilation selon que sa classe est déjà chargée). Le numérateur compte en plus ce qui tourne hors d'un test (`setUpBeforeClass`, fournisseurs de données).
 *
 * La carte d'impact, elle, a besoin de l'attribution : elle garde son exécution séquentielle, la nuit.
 */
final class RawCoverage
{
    public const ENV = 'COUVERTURE_BRUTE';

    /** Appelée depuis `tests/bootstrap.php` ; sans la variable d'environnement, ne fait rien. */
    public static function install(): void
    {
        $directory = getenv(self::ENV);
        if ($directory === false || $directory === '') {
            return;
        }

        // Une couverture demandée et impossible à relever est une erreur, jamais un relevé vide.
        if (! extension_loaded('pcov') || ! filter_var(ini_get('pcov.enabled'), FILTER_VALIDATE_BOOL)) {
            throw new RuntimeException(self::ENV.' est posée mais PCOV est absent ou éteint.');
        }

        \pcov\start();

        register_shutdown_function(static function () use ($directory): void {
            \pcov\stop();
            self::write($directory, \pcov\collect(\pcov\inclusive, \pcov\waiting()), self::root());
        });
    }

    /** @param array<string, array<int, int>> $collected fichier absolu → ligne → 1 (jouée) ou -1 */
    public static function write(string $directory, array $collected, string $root): void
    {
        $relative = [];
        foreach ($collected as $file => $lines) {
            $relative[substr($file, strlen($root) + 1)] = $lines;
        }

        if (! is_dir($directory)) {
            @mkdir($directory, 0o777, true);
        }

        file_put_contents(
            $directory.'/'.getmypid().'-'.bin2hex(random_bytes(4)).'.json',
            json_encode($relative, JSON_THROW_ON_ERROR),
        );
    }

    /**
     * Réunit les relevés : une ligne est couverte dès qu'un processus l'a jouée.
     *
     * @param  list<string>  $files
     * @return array<string, array<int, int>>
     */
    public static function union(array $files): array
    {
        $union = [];
        foreach ($files as $file) {
            $read = json_decode((string) file_get_contents($file), true, 512, JSON_THROW_ON_ERROR);
            foreach ($read as $source => $lines) {
                foreach ($lines as $line => $hit) {
                    $union[$source][$line] = max($hit, $union[$source][$line] ?? -1);
                }
            }
        }

        return $union;
    }

    /** @param array<string, array<int, int>> $union */
    public static function report(array $union, string $root): CodeCoverage
    {
        $filter = new Filter;
        $entries = new RecursiveIteratorIterator(
            new RecursiveDirectoryIterator($root.'/app', FilesystemIterator::SKIP_DOTS),
        );
        foreach ($entries as $entry) {
            if (str_ends_with((string) $entry, '.php')) {
                $filter->includeFile((string) $entry);
            }
        }

        $driver = new class extends Driver
        {
            public function nameAndVersion(): string
            {
                return 'PCOV (relevés réunis)';
            }

            public function start(): void {}

            public function stop(): RawCodeCoverageData
            {
                return RawCodeCoverageData::fromXdebugWithoutPathCoverage([]);
            }
        };

        $absolute = [];
        foreach ($union as $source => $lines) {
            $absolute[$root.'/'.$source] = $lines;
        }

        $coverage = new CodeCoverage($driver, $filter);
        $coverage->append(RawCodeCoverageData::fromXdebugWithoutPathCoverage($absolute), 'suite');

        return $coverage;
    }

    public static function root(): string
    {
        return dirname(__DIR__, 2);
    }
}
