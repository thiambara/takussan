# ADR-0154 — Une saisie non enregistrée ne se perd pas en silence : la garder d'abord, demander sinon, enregistrer avant de publier

- **Statut** : Accepté le 2026-12-25 par la session, sur la délégation du porteur du 2026-12-23
- **Date** : 2026-12-25
- **Pistes** : P331.09 ; appliqué par P331.01, P331.03, P331.05 à P331.08 et P331.10
- **Voisin** : [ADR-0153](0153-une-ecriture-sur-une-lecture-perimee.md) (l'écriture partie d'une lecture périmée)

## Contexte

Mesuré le 2026-12-25 : sur la fiche d'un bien, la console des rôles, les plans, les annonces de la plateforme et la modération, changer de
section, d'objet ou fermer un panneau efface une correction en cours, sans rien dire. Au moins quatre protections coexistent, le dialogue de
sortie est écrit trois fois avec des mots différents, et aucune règle ne dit laquelle un écran doit prendre.

## Décision

1. **Garder la saisie d'abord.** Une section, un onglet ou une ligne repliée reste monté et caché tant qu'il est modifié. Un brouillon
   appartient à son objet (une conversation, un dossier) et ne passe jamais à un autre.
2. **Demander quand on ne peut pas garder** : choisir un autre objet, Échap, la croix, un lien qui quitte la page. Un seul dialogue,
   `DialogueDeSortie`, « Rester » par défaut. « Annuler » ferme sans demander.
3. **Enregistrer avant un geste qui publie.** Si la saisie est modifiée, le geste propose d'enregistrer d'abord ; un refus arrête le geste.
4. **Fermer ou recharger la page prévient** tant qu'une saisie est modifiée (`useAvertissementDepart`, TCK-755).
5. Sans modification, rien ne s'affiche.

Écarté : demander partout. Une question à chaque changement d'onglet se ferme sans être lue.

## Conséquences

- Un formulaire caché garde son état : sa barre d'enregistrement ne se montre que dans sa section.
- Le bouton « Précédent » du navigateur et la navigation par le routeur restent hors de portée de la garde (limites de TCK-2670).
- Ce qui se garde vit en mémoire de la page. Un brouillon qui survit au rechargement est une autre décision.

## Application

`useGardeDeSortie` et `DialogueDeSortie` (`components/admin-agency/fiche/garde-de-sortie.tsx`), `useAvertissementDepart`. À livrer (P331.09) :
la garde commune sous `src/hooks`, le dialogue unique, et un test par éditeur modifiable.
