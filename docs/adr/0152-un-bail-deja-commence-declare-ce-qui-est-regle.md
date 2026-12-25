# ADR-0152 — Un bail déjà commencé à son activation déclare ce qui était réglé avant Takussan

- **Statut** : Accepté le 2026-12-25 par le porteur (« je valide tes recommandations sur les piste », décisions 251 à 254, 256, 258 et 259)
- **Date** : 2026-12-25
- **Pistes** : P324.01, P324.02, P324.03, P324.04, P324.06, P324.08, P324.09

## Contexte

Une agence qui arrive sur Takussan saisit des baux déjà en cours. À l'activation, toutes les échéances depuis le début du bail s'écrivent
comme dues, au loyer d'aujourd'hui. Un locataire à jour devient débiteur de sept loyers, peut les payer une seconde fois, est relancé, puis
accueilli comme s'il entrait. S'ils sont enregistrés, ces loyers sont dits « à reverser » au bailleur, qui a pu déjà les toucher.

## Décision

1. **À l'activation d'un bail dont le début est passé, l'agence déclare** jusqu'à quel mois les loyers sont réglés, ou aucun, et si la caution
   est versée. Le bail garde la déclaration, son auteur et sa date.
2. **Un mois déclaré réglé n'a pas d'échéance** : ni impayé, ni encaissement, ni quittance, ni avis, ni reversement, ni solde, ni inventaire de
   départ. Il n'est pas non plus signalé comme « mois sans loyer ».
3. **La caution déclarée versée est détenue** : elle se restitue en fin de bail, sans compter comme un encaissement.
4. **Un arriéré réel s'écrit au loyer d'alors**, demandé à l'activation et prérempli au loyer actuel.
5. **Un mois signalé sans loyer s'émet depuis la fiche du bail**, au loyer en vigueur ce mois-là, une seule fois.
6. **Un loyer échu avant la signature se relance une fois**, sept jours après la signature, et seulement le dernier. Les plus anciens restent
   sans relance automatique.
7. **Un locataire déjà dans les lieux n'est pas accueilli** : ni bienvenue, ni liste d'entrée, ni rappel. Sans déclaration, un bail commencé
   plus de trente jours avant sa signature est traité de même.

Écarté : n'écrire l'échéancier qu'à partir du mois courant. Un arriéré réel et la caution détenue seraient tus.

## Conséquences

- L'activation d'un bail déjà commencé demande une réponse de plus.
- L'historique d'avant Takussan n'a pas de montant : l'application ne le connaît pas, et ne l'invente pas.
- Les baux déjà activés ne sont pas réécrits.

## Application

`LeaseService::completeActivation()`, `scheduleUnderLock()`, la préparation des reversements, les tâches de relance et
`TenantOnboardingService`. P324.01 se livre en premier.
