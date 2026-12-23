<?php

namespace Tests\Support;

use FilesystemIterator;
use InvalidArgumentException;
use RecursiveDirectoryIterator;
use RecursiveIteratorIterator;
use RuntimeException;

/**
 * Le partage de la suite entre les runners de la CI (TCK-3096).
 *
 * Déterministe : chaque runner calcule seul la même répartition, donc les parts sont disjointes et leur
 * réunion est la suite entière (`TestShardTest`). Le poids d'un fichier est son nombre de tests, faute d'un
 * relevé des durées, qui se périmerait ; du plus lourd au plus léger, chacun va à la part la moins chargée.
 */
final class TestShard
{
    /** @return list<string> chemins relatifs à `$root`, triés */
    public static function files(string $root, int $shard, int $total): array
    {
        if ($total < 1 || $shard < 1 || $shard > $total) {
            throw new InvalidArgumentException("part {$shard}/{$total} impossible.");
        }

        $weights = self::weights($root);
        // Le nom départage les poids égaux : l'ordre du système de fichiers varie d'une machine à l'autre.
        uksort($weights, fn (string $a, string $b): int => [$weights[$b], $a] <=> [$weights[$a], $b]);

        $loads = array_fill(1, $total, 0);
        $files = [];
        foreach ($weights as $file => $weight) {
            $target = array_search(min($loads), $loads, true);
            $loads[$target] += $weight;
            if ($target === $shard) {
                $files[] = $file;
            }
        }

        if ($files === []) {
            throw new RuntimeException("la part {$shard}/{$total} est vide.");
        }

        sort($files);

        return $files;
    }

    /** @param list<string> $files */
    public static function configuration(string $phpunitXml, array $files): string
    {
        $suite = "<testsuites>\n        <testsuite name=\"Part\">\n";
        foreach ($files as $file) {
            $suite .= '            <file>'.htmlspecialchars($file, ENT_XML1)."</file>\n";
        }
        $suite .= "        </testsuite>\n    </testsuites>";

        $xml = preg_replace_callback('#<testsuites>.*?</testsuites>#s', fn (): string => $suite, $phpunitXml, -1, $count);
        if ($count !== 1 || ! is_string($xml)) {
            throw new RuntimeException('phpunit.xml ne porte pas exactement un bloc <testsuites>.');
        }

        return $xml;
    }

    /** @return array<string, int> */
    private static function weights(string $root): array
    {
        $weights = [];
        foreach (['tests/Unit', 'tests/Feature'] as $directory) {
            $entries = new RecursiveIteratorIterator(
                new RecursiveDirectoryIterator("{$root}/{$directory}", FilesystemIterator::SKIP_DOTS),
            );
            foreach ($entries as $entry) {
                // Le suffixe par défaut de `<directory>` dans PHPUnit.
                if (str_ends_with((string) $entry, 'Test.php')) {
                    $weights[substr((string) $entry, strlen($root) + 1)] = max(
                        1,
                        (int) preg_match_all('/function test\w*\s*\(|#\[Test\]/', (string) file_get_contents((string) $entry)),
                    );
                }
            }
        }

        return $weights;
    }
}
