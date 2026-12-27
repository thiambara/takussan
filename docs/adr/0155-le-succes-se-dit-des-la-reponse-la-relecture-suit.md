# ADR-0155 — Le succès d'une écriture se dit dès la réponse de l'API ; la relecture suit sans être attendue

- **Statut** : Accepté le 2026-12-26 par la session, sur la délégation du porteur du 2026-12-23
- **Date** : 2026-12-26
- **Pistes** : P336.04 et P336.06 ; déjà appliqué par P336.02 et P336.05
- **Voisins** : [ADR-0153](0153-une-ecriture-sur-une-lecture-perimee.md) (l'écriture partie d'une lecture périmée) ; P306.02 (le focus à la
  fermeture d'un dialogue)

## Contexte

`useApiMutation` relit les listes touchées, attend ces lectures, puis seulement appelle `onSuccess`. Mesuré le 2026-12-26 : une relecture en
erreur retarde le succès de 1,1 s ; une API qui ne répond plus, d'environ 61 s ; un réseau coupé pendant la relecture, jusqu'à son retour.
L'écriture est pourtant faite, et la personne qui recharge et recommence l'envoie une seconde fois. 196 appels sont concernés. Des dialogues de
la console relisent aussi avant de se fermer, d'autres après : aucune règle ne le fixait.

P306.02 avait gardé l'attente pour une raison : fermer d'abord laisse voir un instant la ligne supprimée.

## Décision

1. **Dès la réponse de l'API, l'écran dit le succès, ferme son dialogue et rend la main.** La relecture part au même moment, sans être attendue.
2. **Une ligne supprimée, archivée ou retirée quitte la liste dès la réponse**, sans attendre la relecture. Une ligne modifiée garde son
   dernier état lu, ou prend celui que l'API vient de rendre.
3. **Un écran qui a besoin de données neuves avant d'agir le demande** par une option nommée du crochet, avec sa raison en commentaire. Un
   formulaire rempli depuis la lecture en fait partie, sauf s'il se remplit de la réponse : il ne remontre jamais l'ancienne valeur.
4. **Une relecture qui échoue ne défait pas un succès.** La liste garde ses données et dit son échec comme elle le fait déjà.
5. Le focus suit P306.02 : la ligne voisine, sinon un élément stable de la liste.

Hors de cette décision : le départ vers une page de paiement (P336.03), qui revient au porteur.

Écarté : garder l'attente et la borner à quelques secondes. Le succès resterait lié à une lecture qui n'y change rien.

## Conséquences

- Les écrans qui comptent sur des données neuves dans `onSuccess` se relèvent **avant** de changer le défaut du crochet ; ils prennent l'option
  dans le même lot. Un écran oublié montrerait un instant l'ancienne valeur.
- Entre la réponse et la relecture, un compteur ou un total peut être en retard d'une lecture.
- La clé d'idempotence se renouvelle toujours dès la réponse : rien ne change là.

## Application

`useApiMutation` (`takussan-web/src/hooks/useApiQuery.ts`) et les dialogues de `takussan-web/src/components` qui relisent eux-mêmes. À livrer :
le relevé des écrans, l'option, le défaut inversé, puis une garde qui refuse une relecture attendue avant un avis de succès ou une fermeture,
hors option nommée.
