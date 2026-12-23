#!/usr/bin/env php
<?php

use Tests\Support\TestShard;

/**
 * Écrit `phpunit.shard.xml` : `phpunit.xml`, réduit aux fichiers de test d'UNE part de la suite (TCK-3096).
 *
 * Usage :
 *   php bin/shard-tests.php 2/6 && php artisan test --parallel --configuration=phpunit.shard.xml
 *
 * PHPUnit 12 et ParaTest n'ont pas de `--shard`. Le partage lui-même, testé, est dans `Tests\Support\TestShard`.
 */
require __DIR__.'/../vendor/autoload.php';

if (preg_match('#^(\d+)/(\d+)$#', $argv[1] ?? '', $m) !== 1) {
    fwrite(STDERR, "usage : php bin/shard-tests.php <part>/<total>\n");
    exit(1);
}

$racine = dirname(__DIR__);

try {
    $fichiers = TestShard::files($racine, (int) $m[1], (int) $m[2]);
    file_put_contents(
        $racine.'/phpunit.shard.xml',
        TestShard::configuration((string) file_get_contents($racine.'/phpunit.xml'), $fichiers),
    );
} catch (Throwable $e) {
    fwrite(STDERR, '::error::Partage de la suite — '.$e->getMessage()."\n");
    exit(1);
}

echo sprintf("Part %s : %d fichiers de test.\n", $argv[1], count($fichiers));
