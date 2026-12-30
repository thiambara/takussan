---
titre: "Relire les douze guides publics et dater leur relecture"
type: verification
tickets: [TCK-3030]
cles: []
creee: 2026-12-24
preview: a-faire
production: a-faire
---

## Quoi faire

Les douze guides de `takussan-web/content/guides/` sont en ligne sans avoir été relus par une personne (TCK-3030, AC3). Le porteur
les relit une seule fois, **après** la livraison de P280.01 à P280.07, qui en corrigent des phrases. Pour chaque guide relu, la date
va dans son en-tête, `reviewedOn`, dans les deux langues. Sans elle, la page n'affirme aucune relecture (ADR-0141 § 5, amendé).

## Comment vérifier

- Un guide daté montre « Relu par … » ; un guide sans date ne montre rien.
- `TCK-3030` peut alors cocher son AC3.

## Historique
