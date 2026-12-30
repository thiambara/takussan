#!/usr/bin/env php
<?php

use Tests\Support\ImpactMap;

/**
 * Réunit les cartes d'impact des parts de la suite en `tests/impact-map.json` (TCK-4100).
 *
 * Usage :
 *   php bin/merge-impact-maps.php <dossier> --parts=6 [sortie.json]
 *
 * `<dossier>` porte une carte `*.json` par part, écrite par `bin/build-impact-map.php`. Un compte de parts inexact
 * sort en 1 : une carte à laquelle il manque une part sélectionnerait moins de tests, en silence.
 *
 * Sans `vendor/` : `ImpactMap` ne dépend de rien, et le job qui réunit n'a pas à installer l'API.
 */
require __DIR__.'/../tests/Support/ImpactMap.php';

$dossier = rtrim($argv[1] ?? '', '/');
if ($dossier === '' || preg_match('/^--parts=(\d+)$/', $argv[2] ?? '', $m) !== 1) {
    fwrite(STDERR, "usage : php bin/merge-impact-maps.php <dossier> --parts=<n> [sortie.json]\n");
    exit(1);
}
$sortie = $argv[3] ?? __DIR__.'/../tests/impact-map.json';

try {
    $cartes = glob($dossier.'/*.json') ?: [];
    if (count($cartes) !== (int) $m[1]) {
        throw new RuntimeException(sprintf('%d part(s) reçue(s), %d attendue(s).', count($cartes), $m[1]));
    }

    $carte = ImpactMap::merge(array_map(
        static fn (string $f): array => json_decode((string) file_get_contents($f), true, 512, JSON_THROW_ON_ERROR),
        $cartes,
    ));
    file_put_contents($sortie, json_encode($carte, JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE)."\n");
} catch (Throwable $e) {
    fwrite(STDERR, "::error::Carte d'impact — ".$e->getMessage()."\n");
    exit(1);
}

printf(
    "carte réunie depuis %d parts : %s\n  %d classes de test · %d fichiers couverts sur %d scannés\n",
    count($cartes),
    $sortie,
    count($carte['classes']),
    count($carte['files']),
    count($carte['scanned']),
);
