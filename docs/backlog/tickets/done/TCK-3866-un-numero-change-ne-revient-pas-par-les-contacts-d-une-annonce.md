---
id: TCK-3866
title: "Enregistrer les contacts d'une annonce ne remet plus en ligne un numéro changé entre-temps"
status: done
phase: P1
family: full
estimate: M
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
  models:
    - "docs/models-spec.md#88-propertycontact-"
  adr:
    - "docs/adr/0153-une-ecriture-sur-une-lecture-perimee.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-330--écritures-dapi-qui-remplacent-une-liste-entière-sans-juger-la-version-lue"
tags: [back, front, annonces, concurrence, donnees-personnelles, pistes]
---

## Objectif utilisateur

Deux personnes tiennent les contacts sur place d'une annonce sans se défaire l'une l'autre, et un numéro que son titulaire a quitté ne redevient pas public.

## Contexte

Réf : **P330.03** du fichier de pistes. L'écran envoyait la liste entière telle qu'il l'avait lue, et l'API supprimait tout pour la recréer.

## Décision du porteur

> l'écran envoie les contacts avec leur `id`, et l'API n'écrit que ceux touchés, ajoutés ou retirés, sous le verrou déjà pris ; un contact touché dont le numéro a changé ailleurs se signale par la brique de P303.09 ; un numéro abandonné par son titulaire (TCK-3328) n'est jamais recréé par une liste périmée ; le remplacement entier cesse d'être appelé par l'écran ; tests : deux administrateurs, deux contacts différents → les deux restent ; numéro remplacé puis ancien enregistrement → la route publique ne sert que le nouveau ; annonce du Radar, numéro abandonné → toujours tu ; textes en `fr` et `en`, texte français en `wo`

## Contrat de données

- `PUT /api/properties/{property}/contacts` : `touched_contacts` et `removed_contact_ids`, à la place de `contacts`, qui garde son sens pour l'assistant de publication.
- `touched_contacts.*` : `id` et les seuls champs changés ; sans `id`, un contact neuf, `phone` requis.
- 422 : `contacts` avec l'une des deux autres clés ; un contact touché et retiré ; plus de trois contacts une fois la différence posée.
- Réponse inchangée.

## Direction UX / Artistique

La ligne « La valeur enregistrée a changé entre-temps » sous le champ, et « Reprendre cette valeur ». Rien ne bloque. Aucun texte neuf.

## Contraintes strictes (métier)

- Un numéro non tapé n'est jamais envoyé, donc jamais réécrit.
- La marque d'un numéro quitté (TCK-3328) suit le numéro, même retiré puis ressaisi dans le même envoi.
- L'identifiant d'un contact d'une autre annonce ne désigne rien.

## Delta à produire

- [x] `ReplacePropertyContactsRequest`, `PropertyContactController::replace()` : la différence, sous le verrou existant.
- [x] `ContactsSurPlaceDuBien` : le suivi de la relecture, l'envoi de la seule différence, la ligne d'une valeur changée ailleurs.
- [x] `ListesRemplaceesRecenseesTest` : la route passe des exceptions aux tests à deux lecteurs.

## Critères d'acceptation

- [x] AC1 — Deux personnes, deux contacts différents : les deux changements restent.
- [x] AC2 — Un numéro remplacé, puis un enregistrement depuis un ancien écran : la route publique ne sert que le nouveau.
- [x] AC3 — Annonce du Radar, numéro quitté : toujours tu, suspendu ou remplacé.
- [x] AC4 — Un contact touché dont le numéro a changé ailleurs le dit, et l'ancien numéro ne part pas.

## Hors périmètre

- L'assistant de publication : il pose les contacts d'un bien qu'il vient de créer.
- Joindre ces contacts à « Enregistrer les modifications » (P331.04).
- « WhatsApp » coché depuis un ancien écran s'applique au numéro du jour, que la personne n'a pas vu.

## Notes d'implémentation

- Un contact touché garde à l'écran le numéro d'où la personne est partie, même si elle n'a changé que le libellé : c'est ce que la décision demande de signaler. Seul le libellé part.
- Hypothèse : un contact retiré ailleurs quitte l'écran si on n'en a retouché que le libellé ou WhatsApp. Le remettre recréerait un numéro que personne n'a tapé. S'il vient de recevoir un numéro, il reste, la ligne le dit, et il s'ajoute.
- Le même ajout rejoué après une réponse perdue n'écrit rien ; le remplacement entier l'assurait sans le dire.
- Un refus relit la liste : il peut venir du contact qu'un autre vient d'ajouter.
- Ablations : l'API qui repart de zéro, 5 rouges ; la marque qui ne suit plus le numéro, 2 rouges ; l'écran qui envoie le contact entier, 4 rouges ; la ligne retirée, 4 rouges.
