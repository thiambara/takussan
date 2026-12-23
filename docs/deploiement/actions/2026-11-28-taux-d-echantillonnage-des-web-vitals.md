---
titre: "Poser la part des mesures de Core Web Vitals gardées par l'API de production"
type: cle-env
tickets: [TCK-3025]
cles: [WEB_VITALS_SAMPLE_RATE]
creee: 2026-11-28
preview: a-faire
production: a-faire
---

## Quoi faire

Le site public rapporte à l'API les Core Web Vitals de ses visiteurs (LCP, INP, CLS), agrégés par gabarit et lus dans
la console sous « Vitesse du site » ([ADR-0141](../../adr/0141-le-referencement-de-reference-pages-de-lieu-indice-et-robots.md) § 6).
`WEB_VITALS_SAMPLE_RATE` est la part des mesures que l'API garde, entre `0` et `1`. Absente, elle vaut `1` : tout est
gardé, ce qui convient tant que le trafic est faible. Rien ne casse si elle manque.

1. Dans l'onglet Environment de Dokploy, `takussan-api-preview` puis `takussan-api-production` :
   `WEB_VITALS_SAMPLE_RATE=1`.
2. Redéployer. Si la table `web_vital_samples` grossit au-delà de quelques centaines de milliers de lignes sur
   90 jours, baisser la valeur (par exemple `0.25`) : le 75ᵉ percentile reste juste sur un échantillon.

## Comment vérifier

- Après quelques pages du site public visitées, `/super-admin/web-vitals` montre des lignes pour leur gabarit.
- Une valeur `≥ 1` garde tout ; une valeur `≤ 0` (ou une saisie qui n'est pas un nombre) ne garde rien et laisse la
  page de la console vide : c'est le signe d'une saisie fausse.

## Historique
