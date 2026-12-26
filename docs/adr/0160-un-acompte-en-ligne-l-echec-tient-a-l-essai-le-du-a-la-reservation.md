# ADR-0160 — Un acompte payé en ligne : l'échec tient à l'essai, et le dû à la réservation

- **Statut** : Accepté le 2026-12-26 par le porteur (décisions 348 à 354, « ok pour tout »)
- **Date** : 2026-12-26
- **Pistes** : P353.01 à P353.07
- **Voisins** : [ADR-0046](0046-un-webhook-de-paiement-par-integration.md) (webhooks), [ADR-0159](0159-l-argent-est-tenu-par-celui-qui-l-a-recu.md) (doublons)

## Contexte

L'échec d'un essai marquait l'acompte entier « échoué », même quand un autre essai était en cours. Le client pouvait alors créer une seconde ligne, payer
deux fois, payer un séjour déjà soldé, ou payer une réservation annulée, sans qu'aucun trop-perçu ne soit signalé. Wave écrit pourtant dans sa
documentation (docs.wave.com/webhook, lue le 2026-12-26) que plusieurs échecs peuvent précéder une réussite.

## Décision

1. **Un échec s'écrit sur son checkout, jamais sur la ligne**, qui reste `pending` : la règle du loyer (TCK-593), étendue à l'acompte et à la facture.
2. **Une seule ligne ouverte par nature.** La demande du client reprend, sous le verrou de la réservation, la ligne ouverte de même nature.
3. **Ce qui reste dû se juge sur la réservation.** Un acompte ou un solde n'est payable que s'il reste une somme due. Une caution attendue se paie à part.
4. **Encaisser à la main pendant un paiement en ligne** est refusé en 409, sauf passage outre motivé, comme pour un loyer.
5. **Tout trop-perçu en ligne est un doublon.** Si rien n'est plus dû, la somme entière ; sinon la ligne est soldée et la seule part en trop est à rendre.
6. **Une réservation annulée, refusée ou expirée ferme toutes ses lignes non payées.** Un paiement qui arrive ensuite est à rendre.
7. **Changer de fournisseur après un échec ferme d'abord le premier paiement.** Même fournisseur : la même session. Autre fournisseur : la session Wave est
   expirée chez Wave, puis la nouvelle s'ouvre. Si la fermeture échoue, ou si le fournisseur n'en offre pas, le 409 reste. Vaut pour le loyer, l'acompte
   et la facture.
8. **Aucun avis à chaque échec.** La file de la console lit la date de l'échec sur le checkout, et n'y garde pas un paiement abouti depuis.

## Reprise des données

Les acomptes déjà `failed` : sur une réservation fermée, ils sont annulés ; quand une autre ligne de même nature est payée ou en attente, aussi ; sinon,
ils reviennent à `pending`, l'échec tracé sur leur checkout. La migration ne touche à aucune ligne payée.

## Conséquences

- `failed` ne s'écrit plus sur un acompte ; les lecteurs gardent la valeur pour l'historique.
- Les tests qui attendent `failed` après un webhook d'échec changent avec la règle.

## Alternatives écartées

- **N'écrire `failed` que pour le checkout courant** : un échec du checkout courant n'est pas définitif non plus.
- **Ouvrir le second paiement sans fermer le premier** : les deux pourraient aboutir.
