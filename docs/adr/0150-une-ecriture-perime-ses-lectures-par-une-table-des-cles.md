# ADR-0150 — Une écriture périme ses lectures par une seule table des clés

- **Statut** : Accepté le 2026-12-25 par la session, sur la délégation que le porteur lui a donnée le 2026-12-23
- **Date** : 2026-12-25
- **Piste** : P323.06 ; complète [ADR-0149](0149-une-page-de-l-app-se-relit-au-retour-qui-suit-une-ecriture.md)

## Contexte

Une action serveur appelle `revalidatePath`, qui ne connaît pas React Query. Chaque écran complète à la main les lectures du navigateur à
périmer, et en oublie : cinq blocs restent anciens après un geste réussi (P323.01 à P323.05). Un bandeau périme même une clé que rien ne
lit. L'ADR-0149 ne relit que la page serveur.

## Décision

1. **Une seule table dit, par famille d'objet, les clés qu'une écriture périme** : bien, client, bailleur, agence. Elle se construit sur
   les fabriques de clés de `src/lib/queries/`, jamais sur des littéraux.
2. **Un seul hook enveloppe l'action serveur** de ces familles : au succès, il périme les clés de la table et appelle `router.refresh()`.
   À l'échec, rien.
3. **Les `useMutation` et `useApiMutation` de ces familles lisent la même table**, dans un second ticket.
4. **Une liste amorcée par le serveur garde la lecture la plus récente** (`OwnersList`, `ServiceProvidersList`) : `initialDataUpdatedAt`
   porte l'heure de la lecture serveur, dans un ticket à part.

Écarté : périmer tout le cache après chaque geste. Plus simple, mais il relit tout ce qui est à l'écran, et ne voit pas les
`useMutation` nus.

## Conséquences

- Une lecture neuve d'une de ces familles s'ajoute à la table : c'est le seul endroit à tenir.
- P323.01 à P323.05 et P323.07 se corrigent sans attendre.

## Application

La table et le hook sous `takussan-web/src/lib/` et `src/hooks/`. Une garde refuse une action d'écriture de ces familles appelée hors du
hook. Tests : chaque famille périme ses clés au succès, aucune à l'échec ; aucune clé de la table n'est sans lecteur.
