# ADR-0147 — Une fenêtre de maintenance ne fait perdre ni délai ni argent, et n'empêche pas de retirer un accès

- **Statut** : Accepté le 2026-12-24 par le porteur (« ok », décisions 144 à 148 de la liste)
- **Amendé le 2026-12-25** : un paiement en échec protège son échéance sept jours (cf. le dernier amendement)
- **Date** : 2026-12-24
- **Pistes** : P294.01, P294.02, P294.05, P294.06, P294.07 et P294.08

## Contexte

Pendant une fenêtre `read_only` ou `down`, l'API refuse presque toutes les écritures, mais les tâches planifiées continuent.
Mesuré sur `pre-dev` (a263bb5a8) : un loyer payé à temps prend une pénalité, un compte est effacé alors que son annulation
rend 503, une demande de réservation expire sans que l'agence ait pu la confirmer. La déconnexion est refusée elle aussi, et le
jeton reste valable.

## Décision

1. **Aucune tâche qui pénalise, relance, efface ou fait expirer ne passe pendant une fenêtre `read_only` ou `down`.** Elle
   rattrape ensuite.
2. **Le temps perdu est rendu.** Une échéance tombée pendant la fenêtre est repoussée de sa durée réelle : effacement de compte,
   demande de réservation, invitation. Pour une pénalité de loyer, le délai de grâce gagne un jour si la fenêtre en a couvert le
   dernier soir. Le calcul s'écrit en un seul endroit.
3. **Un paiement reçu mais refusé pour maintenance protège son échéance** jusqu'à son rejeu.
4. **Retirer un accès passe toujours** : se déconnecter, fermer une autre session.
5. **En `read_only`, un compte existant peut entrer pour consulter**, par téléphone et par second facteur du compte social. Les
   lectures faites en `POST` passent. Aucune inscription, et rien de cela en `down`.
6. **Les routes exemptées se nomment une à une**, jamais par préfixe.

## Conséquences

- Une pénalité posée à tort avant la livraison ne se retire pas d'office : elle s'examine au cas par cas.
- Une tâche planifiée neuve qui pénalise, relance, efface ou fait expirer doit suivre les points 1 et 2.
- `forgot-password` reste fermé pendant une fenêtre.

## Amendement du 2026-12-25 — un paiement en échec protège son échéance sept jours

*Décisions du porteur du 2026-12-25 (« Je valide les pistes »), piste P315.03.*

Le point 3 s'étend : **un `paid` authentifié dont le traitement a échoué, quel qu'en soit le motif, protège son échéance** de la
pénalité et de la relance pendant les sept jours qui suivent sa réception. Une pénalité déjà posée ne se retire pas d'office.
