# ADR-0148 — Un bien n'a qu'un bail en cours à la fois ; en colocation, chaque chambre est un bien

- **Statut** : Accepté le 2026-12-24 par le porteur (« ok », décision 107 de la liste)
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
