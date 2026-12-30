---
id: TCK-3617
title: "Une agence suspendue : le tiers sait ce qui lui reste possible"
status: done
phase: P1
family: bug
estimate: M
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: [TCK-3601, TCK-3603, TCK-3605]
blocks: []
spec_refs:
  features:
    - "docs/features.md#17-communication--messagerie"
  models: []
  adr:
    - "docs/adr/0048-effet-d-une-suspension-d-agence.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-295"
tags: [full, suspension, droits, notifications, pistes]
---

## Objectif utilisateur

Le locataire ou le client d'une agence suspendue ne voit plus de bouton que l'API refuse. Il lit ce qui lui reste possible, est
prévenu une fois, et sait qui joindre pour une panne urgente.

## Contexte

Réf : P295.05. Les droits rendus suivent les policies ; le refus vient d'`EnsureAgencyWritable`, qu'elles ne connaissent pas.
Suspendue, l'API déclarait possibles des gestes qu'elle refusait en 423, avec un texte écrit pour l'équipe, et seuls les
administrateurs de l'agence étaient prévenus.

## Décision du porteur

« après P295.04, P295.06 et P295.07 : (1) tout droit que le verrou refuse est rendu faux par une règle commune à tous les objets, et une phrase dit ce qui reste possible à la place des boutons retirés ; (2) le 423 porte un texte propre au tiers, sans toucher à celui du personnel ; (3) à la suspension, un avis unique aux locataires d'un bail en cours et aux clients qui ont une demande, une réservation ou une visite à venir, en file, sans donner le motif de la suspension ; (4) pour une panne urgente, le contact est l'assistance Takussan, lu d'un réglage de plateforme ; réglage vide → aucune coordonnée affichée, jamais une valeur inventée ; tests : droits faux pour chaque geste refusé, vrais pour les gestes ouverts, un seul avis par personne même suspendue deux fois le même jour ; textes en `fr` et `en`, texte français en `wo` ; spec : ADR-0048, et action de déploiement, écrite ou amendée par la session »

## Livré

1. `App\Support\Security\DroitsSousSuspension` : tout droit rendu y passe (`BaseResource::droits()` dans les ressources), jugé sur
   la même agence que le verrou. Restent vrais : le préavis du locataire, l'annulation du client et du visiteur, le paiement du
   payeur, les lectures. `DroitsRendusSousSuspensionTest` recense les fichiers qui rendent un droit.
2. `agency_suspension` sur le bail, la réservation, la visite, l'intervention, la liste des interventions et le fil : `null`, ou le
   contact de l'assistance, au tiers seul. Le front y rend `AvisDAgenceSuspendue`.
3. Le 423 garde son code (`agency.suspended`) ; le texte change pour qui n'est pas de l'agence, liens d'action compris.
4. `PrevenirLesTiersDeLaSuspension`, en file : un avis par personne et par 24 h, sans le motif.
5. Réglages de plateforme `support.phone` et `support.email`, vides par défaut.

## Hypothèses

- L'avis part dans la cloche et par e-mail. Un SMS à tous les locataires d'une agence a un coût que la décision ne tranche pas.
- « Le même jour » se lit sur 24 heures glissantes : une suspension à 23 h puis à 1 h n'envoie qu'un avis.
- Les textes `wo` neufs sont le texte français, tel quel.

## Reste à faire

- Un client sans compte et sans adresse e-mail ne reçoit pas l'avis.

## Critères d'acceptation

- [x] Droits faux pour chaque geste refusé, vrais pour les gestes ouverts, pour le tiers comme pour l'équipe.
- [x] Le texte du 423 change pour le tiers, pas pour l'équipe.
- [x] Un seul avis par personne, même suspendue deux fois le même jour, sans le motif.
- [x] Réglage vide : aucune coordonnée affichée.

## Notes d'implémentation

- Ablation (règle des droits, texte du tiers et borne de l'avis retirés) : 5 rouges sur 6 dans `DroitsSousSuspensionTest`.
- La liste des agences suspendues se lit une fois par requête HTTP ; vide, aucune ligne ne coûte rien. Les tests de budget de
  requêtes restent verts.
- `manage` et `feedback_customer` d'une visite restent rendus : l'écran y lit qui est le lecteur, pas un geste.
