---
id: TCK-4030
title: "Une photo coupée pendant l'envoi ne fait plus renvoyer celles qui sont passées"
status: done
phase: P1
family: front
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
  models:
    - "docs/models-spec.md#3-property"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-350--gestes-faits-de-plusieurs-requêtes-coupés-au-milieu"
tags: [front, annonces, photos, pistes]
---

## Objectif utilisateur

Réessayer après une coupure n'envoie que les photos qui manquent, et l'écran dit que le bien est créé.

## Contexte

Réf : **P350.02** du fichier de pistes. Les photos passées n'étaient retenues qu'après la boucle : une action qui lève (coupure) en sortait avant, et le réessai doublait les photos. La règle est déjà écrite dans `PropertyWizard.tsx` (TCK-673) : une photo passée ne se renvoie jamais.

## Contraintes strictes (métier)

- Une photo passée ne se renvoie jamais ; le bien n'est créé qu'une fois.
- Aucun texte neuf.

## Delta à produire

- [x] `PropertyWizard` : chaque photo est retenue dès qu'elle passe ; une action qui lève vaut un refus de cette photo.
- [x] Le compteur « Envoi des photos » se retire dans tous les cas.
- [x] Des contacts sur place coupés valent un refus : levés, ils masquaient l'avertissement « Le bien est créé ».

## Critères d'acceptation

- [x] AC1 — Trois photos, la deuxième qui lève : les trois partent, puis la seule deuxième au réessai ; une création.
- [x] AC2 — L'écran dit « Le bien est créé », nomme les photos, et n'affiche plus de compteur.
- [x] AC3 — Contacts sur place coupés → « Le bien est créé », rien n'est publié.

## Hors périmètre

- La coupure après réception de la photo par le serveur (déduite, non mesurée).
- L'action des équipements qui lève : elle part avant les photos, donc ne double rien, mais affiche encore le message générique.
- La reprise du brouillon d'un bien déjà créé (P350.01, au porteur).

## Notes d'implémentation

- Ablation : chaque `.catch` retiré → son test rougit (1 sur 1).
