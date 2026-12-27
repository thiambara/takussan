---
titre: "Décider des indemnités de départ et retenues sur caution déjà réglées"
type: verification
tickets: [TCK-4053]
cles: []
creee: 2026-12-27
preview: a-faire
production: a-faire
---

## Quoi faire

Depuis TCK-4053, l'indemnité de départ et la part retenue sur une caution entrent dans le relevé et le reversement du
bailleur dès que leur facture est réglée. Celles réglées AVANT la mise en service n'y entrent pas d'office : rien ne dit si
l'agence a déjà rendu cet argent au bailleur. Les lister, dans le conteneur de l'API de l'environnement :

```bash
php artisan payouts:list-landlord-invoices
```

La commande lit la base, n'écrit rien et n'affiche aucun nom.

## Comment vérifier

- Le nombre de factures est écrit ci-dessous avec sa date, et la suite décidée s'il n'est pas nul.

## Historique
