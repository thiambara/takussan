# ADR-0148 — Un bien n'a qu'un bail en cours à la fois ; en colocation, chaque chambre est un bien

- **Statut** : Accepté le 2026-12-24 par le porteur (« ok », décision 107 de la liste)
- **Amendé le 2026-12-25** : une seule vente active par bien, et « Vendu » proposé à sa signature (cf. le dernier amendement)
- **Date** : 2026-12-24
- **Piste** : P281.02 ; suite de [TCK-2747](../backlog/tickets/done/TCK-2747-candidature-sur-un-bien-deja-loue.md)

## Contexte

Mesuré sur `pre-dev` (4c1088b8d) : deux baux aux mêmes dates, à deux locataires, s'activent sur le même bien et produisent deux
échéanciers. Une candidature sur un logement loué est déjà refusée (TCK-2747), rien ne le disait du bail.

## Décision

1. **À la création, on prévient** : le formulaire dit le bail qui occupe le bien et sa fin. Le brouillon reste possible.
2. **À l'activation, on refuse** (409, sous le verrou du bien) si un autre bail `active` ou `terminating` partage des dates, fin
   effective du préavis comprise. Un renouvellement et son bail d'origine sont exceptés.
3. **La colocation à baux séparés se saisit par chambre** : chaque chambre est un bien rattaché au logement par
   `properties.parent_id`. La règle n'a donc pas d'exception.

## Conséquences

- Les baux déjà actifs ensemble ne sont pas touchés.
- `parent_id` permet un bâtiment, ses appartements et leurs pièces. Le porteur veut l'exploiter **plus tard** : rien n'est à
  construire ici, et la règle juge le bien du bail, pas ses parents ni ses enfants.

## Amendement du 2026-12-25 — une seule vente active par bien

*Décisions du porteur du 2026-12-25 (« Ok, je valide tout »), piste P300.09.*

1. **Une seconde vente du même bien ne s'active pas** (409, sous le verrou du bien) tant qu'une autre est `active`. On prévient dès
   la création.
2. **À l'activation d'une vente, l'écran propose « Vendu »**, sans changer le statut seul, et montre les offres et visites ouvertes.
3. **Annuler une vente n'entraîne aucune indemnité automatique** : c'est le seul moyen de libérer le bien.
4. Rien ne change entre vente et location : une vente n'occupe pas le logement.
