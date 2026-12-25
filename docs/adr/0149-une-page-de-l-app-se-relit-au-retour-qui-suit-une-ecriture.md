# ADR-0149 — Une page de `/app` se relit au retour qui suit une écriture réussie

- **Statut** : Accepté le 2026-12-25 par la session, sur la délégation que le porteur lui a donnée le 2026-12-23
- **Date** : 2026-12-25
- **Piste** : P322.08

## Contexte

Au retour en arrière, Next rend une page serveur de sa mémoire, sans relire le serveur. Un geste fait entre-temps n'y paraît pas : loyer
encaissé et toujours « en retard », visite confirmée à l'ancienne heure (P322.01 à P322.04, P322.07). Rien n'oblige un écran à périmer les
pages gardées derrière lui : `useApiMutation` ne connaît que les clés de React Query.

## Décision

1. **La coque de `/app` relit la page au retour qui suit une écriture réussie** : un seul `router.refresh()`, une fois la page de
   destination rendue. Un retour sans écriture ne relit rien.
2. **L'écriture se marque au succès, en un seul endroit** : le cache des mutations (`query-client.ts`). Les écritures d'un écran de
   `/app` faites par `apiRequest` nu se marquent elles aussi (`DepositRefundModal`). La marque s'efface à la relecture.
3. **Fermer une feuille n'est pas un retour** : un `popstate` qui ne change pas d'adresse ne relit rien et garde la marque.

Écarté : `router.refresh()` au succès de toute mutation. Il relit le serveur à chaque geste, y compris ceux qu'aucun retour ne suit.

## Conséquences

- Une lecture serveur de plus, au seul retour qui suit un geste.
- P322.01 à P322.04 et P322.07 se corrigent geste par geste, sans attendre cette règle.
- **À prouver au navigateur avant de livrer** : le défilement et une saisie en cours survivent à la relecture. Si l'un des deux se perd,
  la piste revient à valider.

## Application

`query-client.ts` et `AppShell.tsx`. Tests : écriture réussie puis retour → une relecture ; écriture échouée, retour sans écriture,
feuille fermée → aucune. Une garde refuse une écriture nue de `/app` qui ne se marque pas.
