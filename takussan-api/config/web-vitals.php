<?php

/**
 * TCK-3025 (ADR-0141 § 6) — les Core Web Vitals des visiteurs du site public.
 *
 * - `sample_rate` : la part des mesures reçues qui est GARDÉE, entre 0 et 1. L'échantillonnage se fait à l'API, avant
 *   l'écriture : la configuration transmise au navigateur est une liste fermée (`scripts/check-front-env-keys.mjs`),
 *   et c'est le volume de lignes, non celui des balises (quelques dizaines d'octets), qui pèserait. 1 = tout garder.
 * - `retention_days` : l'âge au-delà duquel `web-vitals:prune` supprime une mesure.
 */
return [
    'sample_rate' => (float) env('WEB_VITALS_SAMPLE_RATE', 1.0),
    'retention_days' => 90,
];
