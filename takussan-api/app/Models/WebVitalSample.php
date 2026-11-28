<?php

namespace App\Models;

use App\Models\Bases\AbstractModel;

/**
 * TCK-3025 (ADR-0141 § 6) — une mesure de Core Web Vitals d'un vrai visiteur du site public, sans identifiant :
 * le gabarit de page, la métrique, sa valeur et sa note, la classe d'appareil, le type de connexion et la langue.
 * Écrite par le seul `PublicWebVitalController`, lue en 75ᵉ centile par `AdminWebVitalController`, purgée à 90 jours.
 *
 * Les listes fermées vivent ici : la validation de l'envoi et l'agrégat de la console lisent les mêmes.
 */
class WebVitalSample extends AbstractModel
{
    public const UPDATED_AT = null;

    /** Les gabarits de page du site public (`takussan-web/src/lib/mesure-des-visiteurs/signaux-web.ts`). */
    public const TEMPLATES = ['home', 'list', 'property', 'place', 'guide', 'index', 'agency', 'agent', 'other'];

    public const METRICS = ['LCP', 'INP', 'CLS', 'FCP', 'TTFB'];

    public const RATINGS = ['good', 'needs-improvement', 'poor'];

    public const DEVICES = ['mobile', 'desktop'];

    /** `navigator.connection.effectiveType` : les quatre valeurs de la spécification Network Information. */
    public const CONNECTIONS = ['slow-2g', '2g', '3g', '4g'];

    public const LOCALES = ['fr', 'en', 'wo'];

    /**
     * Les seuils de la bibliothèque `web-vitals` (bon ≤ premier, mauvais > second) : la note d'un 75ᵉ centile se
     * juge sur eux, comme la note de chaque mesure côté navigateur. ms, sauf CLS (sans unité).
     *
     * @var array<string, array{0: float, 1: float}>
     */
    public const THRESHOLDS = [
        'LCP' => [2500, 4000],
        'INP' => [200, 500],
        'CLS' => [0.1, 0.25],
        'FCP' => [1800, 3000],
        'TTFB' => [800, 1800],
    ];

    protected $fillable = ['template', 'metric', 'value', 'rating', 'device', 'connection', 'locale'];

    protected $casts = ['value' => 'float'];

    public static function ratingOf(string $metric, float $value): string
    {
        [$bon, $mauvais] = self::THRESHOLDS[$metric];

        return match (true) {
            $value <= $bon => 'good',
            $value <= $mauvais => 'needs-improvement',
            default => 'poor',
        };
    }
}
