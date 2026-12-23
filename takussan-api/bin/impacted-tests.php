#!/usr/bin/env php
<?php

/**
 * Lance les seuls tests que le diff courant touche.
 *
 * Usage :
 *   php bin/impacted-tests.php              # ce que dit `git status` (l'agent qui itère)
 *   php bin/impacted-tests.php --base=dev   # + tout ce qui sépare HEAD de `dev`
 *   php bin/impacted-tests.php --run        # exécute au lieu d'afficher la commande
 *   php bin/impacted-tests.php --run --parallel[=4]
 *                                           # la sélection en 4 processus (paratest)
 *   php bin/impacted-tests.php --base=origin/pre-dev --connus
 *                                           # les agents des pistes : la sélection des
 *                                           # seuls fichiers que la carte sait situer
 *
 * `--connus` (amendement d'ADR-0066 du 2026-10-24) : chaque fichier modifié est jugé
 * SEUL, et celui qui ferait escalader (fichier neuf absent de la carte, migration,
 * config, harnais, chemin non reconnu) est écarté et NOMMÉ, au lieu de rendre « SUITE
 * ENTIÈRE ». Un agent ne lance jamais la suite entière : sans cette option, un seul
 * fichier neuf dans le diff lui faisait perdre toute la sélection, et les tests que la
 * carte reliait à ses fichiers connus n'étaient pas joués. Relevé le 2026-10-24 sur
 * #1469 : `PortfolioMetrics.php` → `DashboardQueryBudgetTest`, rouge 2 h en CI. Cette
 * option ESCALADE MOINS que le défaut, à dessein : ce qu'elle écarte reste à couvrir
 * par les tests que l'agent nomme, et la CI joue la suite entière.
 *
 * ⚠ UN VERT DE CETTE COMMANDE NE DIT RIEN DE LA SUITE. C'est une boucle de retour
 * rapide pendant le développement, pas une garde. La CI et le rituel de fin de
 * branche continuent de jouer les ~2400 tests. Une carte périmée coûte alors une
 * découverte tardive — jamais une régression mergée.
 */

require __DIR__.'/../vendor/autoload.php';

use Tests\Support\ImpactMap;
use Tests\Support\ImpactSelector;
use Tests\Support\TranslationUsage;

if (! class_exists(ImpactMap::class)) {
    fwrite(STDERR, "✗ Tests\\Support\\ImpactMap est introuvable (`composer install --no-dev` ?).\n");
    exit(1);
}

$api = realpath(__DIR__.'/..');
$root = realpath($api.'/..');
$mapPath = $api.'/tests/impact-map.json';

$base = null;
$run = false;
$knownOnly = false;
$processes = null;
foreach (array_slice($argv, 1) as $arg) {
    if ($arg === '--run') {
        $run = true;
    } elseif ($arg === '--parallel' || preg_match('/^--parallel=([1-9][0-9]*)$/', $arg, $m)) {
        $processes = (int) ($m[1] ?? 4);
    } elseif ($arg === '--connus') {
        $knownOnly = true;
    } elseif (str_starts_with($arg, '--base=')) {
        $base = substr($arg, strlen('--base='));
    } else {
        fwrite(STDERR, "argument inconnu : $arg\n");
        exit(1);
    }
}

$git = function (string $args) use ($root): array {
    exec('git -C '.escapeshellarg($root).' '.$args.' 2>/dev/null', $out, $code);

    return [$out, $code];
};

// ── La carte ────────────────────────────────────────────────────────────────
if (! is_file($mapPath)) {
    fwrite(STDERR, "✗ carte absente : tests/impact-map.json\n".
        "  Elle est engendrée par la CI sur push vers `dev`. En attendant, lancer la suite\n".
        "  entière : php artisan test\n");
    exit(1);
}

try {
    $map = ImpactMap::fromJson(file_get_contents($mapPath));
} catch (Throwable $e) {
    fwrite(STDERR, "✗ carte illisible : tests/impact-map.json\n".
        '  '.$e->getMessage()."\n".
        "  Écriture interrompue ou conflit de merge non résolu ? Régénérer la carte\n".
        "  (bin/build-impact-map.php) ou, en attendant, lancer la suite entière :\n".
        "  php artisan test\n");
    exit(1);
}

// ── Les fichiers modifiés ───────────────────────────────────────────────────
// `git status --porcelain` couvre l'arbre de travail ET les fichiers non suivis —
// c'est exactement le cas de l'agent qui itère, et le seul qui compte au quotidien.
// Le code de sortie compte autant que la sortie : un échec silencieux (verrou
// d'index, dépôt invalide) rendrait `$changed` vide, donc « rien à lancer », donc
// un FAUX VERT — exactement la classe de bug que ce script existe pour éviter.
[$statusLines, $statusCode] = $git('status --porcelain');
$statusKnown = $statusCode === 0;
$changed = [];
foreach ($statusLines as $line) {
    $path = trim(substr($line, 3));
    // Un renommage s'écrit `R  ancien -> nouveau` : les DEUX côtés comptent.
    foreach (explode(' -> ', $path) as $part) {
        $changed[trim($part, '"')] = true;
    }
}

if ($base !== null) {
    [$diffLines, $code] = $git('diff --name-only '.escapeshellarg($base).'...HEAD');
    if ($code !== 0) {
        fwrite(STDERR, "✗ `git diff $base...HEAD` a échoué. Référence inconnue ?\n");
        exit(1);
    }
    foreach ($diffLines as $path) {
        $changed[$path] = true;
    }
}

// ── La réparation de péremption ─────────────────────────────────────────────
// Une carte vieille de deux semaines ne connaît pas les tests écrits depuis. Les
// ajouter d'office referme le trou « un test neuf couvre mon fichier » pour un coût
// nul. Si le commit de la carte est introuvable (clone superficiel), on ESCALADE :
// une réparation qu'on ne peut pas faire ne se présume pas faite.
// `--diff-filter=ACMR` exclut les suppressions : un test retiré depuis le commit de
// la carte ne doit pas être passé à `php artisan test`, qui échouerait sur un
// fichier introuvable — un faux rouge qui n'a rien à voir avec le diff courant.
[$sinceLines, $sinceCode] = $git('diff --name-only --diff-filter=ACMR '.escapeshellarg($map->commit()).'..HEAD -- takussan-api/tests');
$stalenessKnown = $sinceCode === 0;
$testClassesSince = [];
foreach ($sinceLines as $path) {
    if (str_starts_with($path, 'takussan-api/')) {
        $class = ImpactMap::classForFile(substr($path, strlen('takussan-api/')));
        if ($class !== null) {
            $testClassesSince[] = $class;
        }
    }
}

[$ahead] = $git('rev-list --count '.escapeshellarg($map->commit()).'..HEAD');
$age = (int) round((time() - strtotime($map->generatedAt())) / 86400);

printf(
    "carte : %s · engendrée il y a %d jour(s) · %s commit(s) en arrière\n",
    substr($map->commit(), 0, 8),
    $age,
    $stalenessKnown ? ($ahead[0] ?? '?') : 'historique incomplet',
);

// ── La décision ─────────────────────────────────────────────────────────────
$diffFor = function (string $path) use ($git): string {
    [$lines] = $git('diff --unified=0 -- '.escapeshellarg($path));

    return implode("\n", $lines);
};

if (! $statusKnown) {
    fwrite(STDERR, "✗ `git status --porcelain` a échoué (verrou d'index, dépôt invalide ?).\n".
        "  Impossible de savoir ce qui a changé → suite entière.\n");
    $command = 'php artisan test';
} elseif (! $stalenessKnown) {
    fwrite(STDERR, "⚠ le commit de la carte est introuvable dans l'historique (clone superficiel ?).\n".
        "  La réparation de péremption est impossible → suite entière.\n");
    $command = 'php artisan test';
} elseif ($changed === []) {
    // Arbre de travail propre : PAS « rien à lancer, aucun fichier modifié n'est
    // couvert par un test » (le message plus bas, pour le cas où des fichiers ONT
    // changé mais qu'aucun n'est testé) — c'est le cas de l'agent qui vient de
    // commiter et relance la commande par réflexe. Les deux phrases se ressemblent
    // mais ne se paient pas pareil : celle-ci dit vrai sur un arbre sans aucun
    // changement, l'autre sur un diff réel sans couverture. Les confondre rassure
    // à l'endroit où l'outil a le moins d'information.
    echo "rien n'a changé — arbre de travail propre. Comparer à `dev` avec --base=dev ?\n";
    exit(0);
} else {
    // TCK-476 — l'arête `lang/` → consommateurs se lit sur le DISQUE, pas dans la
    // carte : elle est construite ici et injectée, pour que `ImpactSelector` continue
    // de ne toucher ni git ni le disque.
    $translations = new TranslationUsage($api);

    // Les tests postérieurs à la carte ne sont gardés que s'ils citent une classe que le
    // diff touche (cf. `ImpactSelector::testsSinceMapCommit()`) : leur source se lit ici.
    $sourceOf = fn (string $class): string => (string) @file_get_contents($api.'/'.ImpactMap::fileForClass($class));

    $selector = new ImpactSelector($map, $translations->consumersOf(...), $sourceOf);

    // `--connus` : un fichier qui, SEUL, ferait escalader est écarté et nommé. Les règles
    // jugent chaque chemin pour lui-même : la sélection des fichiers gardés ne peut plus
    // escalader. Sans tests postérieurs à la carte ici : ils se jugent sur le diff gardé.
    $ignored = [];
    if ($knownOnly) {
        foreach (array_keys($changed) as $path) {
            $alone = $selector->select([(string) $path], $diffFor, []);
            if ($alone->fullSuite) {
                $ignored[(string) $path] = $alone->reason;
                unset($changed[$path]);
            }
        }
        if ($ignored !== []) {
            printf("--connus : %d fichier(s) écarté(s), que la carte ne sait pas situer — leurs tests se nomment à la main :\n", count($ignored));
            foreach ($ignored as $path => $reason) {
                printf("  ✗ %s (%s)\n", $path, $reason);
            }
        }
        if ($changed === []) {
            echo "règle : rien à lancer parmi les fichiers connus de la carte.\n";
            exit(0);
        }
    }

    $selection = $selector->select(array_map('strval', array_keys($changed)), $diffFor, $testClassesSince);

    if ($selection->fullSuite) {
        printf("règle : SUITE ENTIÈRE — %s\n", $selection->reason);
        $command = 'php artisan test';
    } elseif ($selection->classes === []) {
        echo "règle : rien à lancer — aucun fichier modifié n'est couvert par un test.\n";
        exit(0);
    } else {
        printf("règle : sélection partielle — %d classe(s)\n", count($selection->classes));
        foreach ($selection->testFiles() as $file) {
            printf("  %s\n", $file);
        }
        $command = 'php artisan test '.implode(' ', array_map('escapeshellarg', $selection->testFiles()));
        if ($processes !== null) {
            $command = parallelCommand($api, $selection->testFiles(), $processes);
        }
    }
}

if (! $run) {
    printf("\ncommande :\n  %s\n", $command);
    exit(0);
}

chdir($api);
// Xdebug chargé double le temps PHP, même sans débogueur (TCK-3096). `XDEBUG_MODE=debug` le rallume.
if (getenv('XDEBUG_MODE') === false) {
    putenv('XDEBUG_MODE=off');
}
passthru($command, $code);
if (isset($parallelConfig)) {
    @unlink($parallelConfig);
}
exit($code);

/**
 * `--parallel` : paratest ne prend qu'UN chemin, pas une liste de fichiers. La sélection
 * passe donc par une copie de `phpunit.xml` dont la seule suite liste ces fichiers, écrite
 * hors de l'arbre (un agent doit le rendre propre) et retirée après l'exécution. Les
 * chemins y sont absolus : une configuration se lit relativement à son propre répertoire.
 * Chaque processus a sa base (`Tests\Support\TestDatabase`, validé sous `--parallel`).
 *
 * @param  list<string>  $files
 */
function parallelCommand(string $api, array $files, int $processes): string
{
    global $parallelConfig;

    $xml = new DOMDocument;
    $xml->load($api.'/phpunit.xml');
    $root = $xml->documentElement;
    $root->removeAttributeNS('http://www.w3.org/2001/XMLSchema-instance', 'noNamespaceSchemaLocation');
    $root->setAttribute('bootstrap', $api.'/'.$root->getAttribute('bootstrap'));
    foreach (iterator_to_array($xml->getElementsByTagName('directory')) as $dir) {
        $dir->nodeValue = $api.'/'.$dir->nodeValue;
    }
    $suites = $xml->getElementsByTagName('testsuites')->item(0);
    while ($suites->firstChild) {
        $suites->removeChild($suites->firstChild);
    }
    $suite = $suites->appendChild($xml->createElement('testsuite'));
    $suite->setAttribute('name', 'impact');
    foreach ($files as $file) {
        $suite->appendChild($xml->createElement('file', $api.'/'.$file));
    }

    $parallelConfig = sys_get_temp_dir().'/impacted-tests-'.getmypid().'.xml';
    $xml->save($parallelConfig);

    return sprintf('php artisan test --parallel --processes=%d --configuration=%s', $processes, escapeshellarg($parallelConfig));
}
