#!/usr/bin/env php
<?php

use SebastianBergmann\CodeCoverage\Report\Clover;
use SebastianBergmann\CodeCoverage\Report\Html\Facade;
use Tests\Support\RawCoverage;

/**
 * Réunit les relevés PCOV bruts des parts de la suite en un clover, que lit `bin/coverage-gate.php` (TCK-3096).
 *
 * Usage :
 *   php bin/merge-coverage.php <dossier> --parts=6 --clover=storage/coverage/clover.xml [--html=<dossier>]
 *
 * `<dossier>` porte un sous-dossier par part. Un compte de parts inexact, ou une part sans relevé, sort en 1 :
 * une couverture calculée sur cinq parts sur six serait un chiffre faux qui a l'air vrai.
 */
require __DIR__.'/../vendor/autoload.php';

// Aucun plafond d'emprunt : la réunion tient dans la mémoire du runner.
ini_set('memory_limit', '4G');

$dossier = null;
$options = [];
foreach (array_slice($argv, 1) as $arg) {
    if (preg_match('/^--(parts|clover|html)=(.+)$/', $arg, $m) === 1) {
        $options[$m[1]] = $m[2];
    } elseif (! str_starts_with($arg, '-') && $dossier === null) {
        $dossier = rtrim($arg, '/');
    } else {
        fwrite(STDERR, "argument inconnu : $arg\n");
        exit(1);
    }
}

if ($dossier === null || ! isset($options['parts'], $options['clover'])) {
    fwrite(STDERR, "usage : php bin/merge-coverage.php <dossier> --parts=<n> --clover=<fichier> [--html=<dossier>]\n");
    exit(1);
}

$parts = glob($dossier.'/*', GLOB_ONLYDIR) ?: [];
if (count($parts) !== (int) $options['parts']) {
    fwrite(STDERR, sprintf("::error::Couverture — %d part(s) reçue(s), %s attendue(s).\n", count($parts), $options['parts']));
    exit(1);
}

$releves = [];
foreach ($parts as $part) {
    $duPart = glob($part.'/*.json') ?: [];
    if ($duPart === []) {
        fwrite(STDERR, "::error::Couverture — la part « {$part} » ne porte aucun relevé.\n");
        exit(1);
    }
    $releves = [...$releves, ...$duPart];
}

$rapport = RawCoverage::report(RawCoverage::union($releves), RawCoverage::root());
(new Clover)->process($rapport, $options['clover']);
if (isset($options['html'])) {
    (new Facade)->process($rapport, $options['html']);
}

echo sprintf("%d relevés de %d parts réunis dans %s\n", count($releves), count($parts), $options['clover']);
