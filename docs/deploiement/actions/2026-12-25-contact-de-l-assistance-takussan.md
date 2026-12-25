---
titre: "Donner le téléphone et l'adresse de l'assistance Takussan"
type: donnee
tickets: [TCK-3617, TCK-3730]
cles: []
creee: 2026-12-25
preview: a-faire
production: a-faire
---

## Quoi faire

Quand une agence est suspendue, ses locataires joignent l'assistance Takussan pour une panne urgente (piste P295.05, ADR-0048 amendé
le 2026-12-25). Le porteur donne le numéro et l'adresse à afficher, et une personne doit y répondre. Ils se saisissent dans la
console, Paramètres plateforme, catégorie « Assistance » (`support.phone`, `support.email`). Tant que le réglage est vide, aucune coordonnée ne s'affiche.

L'adresse reçoit aussi, par courriel, les pannes urgentes d'une agence fermée où il n'y a plus personne (TCK-3730) : elle doit être
lue. Vide, ces urgences ne partent à personne ; seul le journal de l'API le dit.

## Comment vérifier

- Suspendre une agence de démonstration en préproduction, ouvrir l'espace d'un de ses locataires : le contact s'affiche.

## Historique
