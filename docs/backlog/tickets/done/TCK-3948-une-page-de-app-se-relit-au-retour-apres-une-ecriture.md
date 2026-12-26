---
id: TCK-3948
title: "Une page de /app se relit au retour qui suit une écriture réussie"
status: done
phase: P2
family: front
estimate: M
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#25-reporting--tableaux-de-bord"
  models: []
  adr:
    - "docs/adr/0149-une-page-de-l-app-se-relit-au-retour-qui-suit-une-ecriture.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-322--page-de-lespace-restaurée-par--précédent--après-un-geste-fait-sur-la-page-suivante"
tags: [front, navigation, cache, pistes]
---

## Objectif utilisateur

Après un geste, « Précédent » montre l'état d'aujourd'hui, pas celui d'avant le geste.

## Contexte

Réf : **P322.08** du fichier de pistes, et l'ADR-0149. Next rend au retour une page de sa mémoire, sans relire le serveur ; chaque écran devait penser à la périmer.

## Décision du porteur

validé — option (a), ADR-0149 : la coque de `/app` appelle `router.refresh()` une seule fois au retour qui change d'adresse et suit une écriture réussie, la page de destination rendue ; l'écriture se marque au succès dans le cache des mutations (`query-client.ts`) et dans les écritures nues d'un écran de `/app` (`DepositRefundModal`), la marque s'effaçant à la relecture ; fermer une feuille à la même adresse ne relit rien ; une garde refuse une écriture nue qui ne se marque pas ; tests : écriture réussie puis retour → une relecture, écriture échouée, retour sans écriture et feuille fermée → aucune ; avant de livrer, prouver au navigateur que le défilement et une saisie en cours survivent, sinon la piste revient à valider

## Contraintes strictes (métier)

- Un retour sans écriture ne coûte aucune lecture.
- La règle est celle de `/app` : la console et le site public n'en ont pas.

## Delta à produire

- [x] La marque d'écriture, posée par le cache des mutations et par les écritures nues des écrans de `/app`.
- [x] La relecture au retour, montée par la coque de `/app`.
- [x] Une garde : une écriture nue se marque, ou dit pourquoi aucune page gardée n'en dépend.

## Critères d'acceptation

- [x] AC1 — écriture réussie puis retour : une relecture, la page de destination rendue ; le retour suivant n'en refait pas.
- [x] AC2 — écriture refusée, retour sans écriture, lien suivi après une écriture : aucune relecture.
- [x] AC3 — une feuille fermée par le retour, à la même adresse : aucune relecture, et la marque reste.
- [x] AC4 — au navigateur, le défilement et une saisie en cours survivent à la relecture.
- [x] AC5 — la garde rougit sur une écriture nue sans marque.

## Hors périmètre

- Les actions serveur attendues hors d'une mutation : la décision vise les écritures du navigateur.
- Une écriture qui aboutit APRÈS le retour : la page rendue garde l'ancien état jusqu'au retour suivant.
- Les blocs lus par le navigateur que la relecture du serveur ne met pas à jour (angle 323).
- `takussan-web/CLAUDE.md`, fermé à l'implémenteur : il ne parle pas encore de `marquerUneEcriture()`.

## Notes d'implémentation

- La décision nommait `DepositRefundModal` ; la garde a trouvé treize autres écritures nues, dans dix écrans : lien de paiement copié, invitation d'un membre, demande de passage en agence et sa révocation, mandat, pièces et NINEA, tâche reportée, annuaire, fuseau, profil minimal. Toutes marquées.
- Une action serveur REND son refus (`{ ok: false }`) : pour le cache des mutations, c'est un succès. Elle ne marque pas.
- Un geste qui appelle déjà `router.refresh()` marque quand même : une lecture de trop au retour, contre une exception de plus à tenir.
- L'écoute vit au niveau du module, en capture, et la lecture hors de l'effet : mêmes raisons que `usePositionDuContenu` (TCK-3909), dont le React Compiler. Démontée, la coque oublie son adresse : revenir d'une page publique compte comme un changement d'adresse.
- La garde est lexicale : elle ne voit pas une écriture passée par une fonction de rappel ou un alias d'import.
- Relevé au navigateur et ablations : ligne `Mesure` de P322.08.
