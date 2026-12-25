# ADR-0151 — Une vente n'est pas une location : ce qu'un contrat de vente émet, dure, donne et compte

- **Statut** : Accepté le 2026-12-25 par le porteur (« je valide tes recommandations sur les piste », décisions 264, 265 et 267 à 273)
- **Date** : 2026-12-25
- **Pistes** : P326.01, P326.02, P326.04 à P326.10 ; suite de [ADR-0148](0148-un-bien-n-a-qu-un-bail-en-cours-une-chambre-est-un-bien.md)

## Contexte

La vente et la location partagent la table `leases`. Presque tout le code lit le statut du contrat, jamais son type. Mesuré sur `pre-dev`
(764d86390) : une vente signée reçoit douze loyers à 0 F, expire à sa date de fin, se renouvelle, s'imprime en « Contrat de bail »,
accueille l'acheteur en locataire et lui en donne les droits, et empêche pour toujours l'acheteur et le vendeur d'effacer leur compte.

## Décision

1. **Une vente n'émet aucun loyer.** Seul l'acompte prévu a une échéance. Les loyers à 0 F encore ouverts sont annulés, pas supprimés.
2. **Une vente n'expire pas et n'a pas de date de fin.** Celles qui ont déjà expiré se relisent une par une : aucune migration ne les
   réécrit.
3. **Une vente ne se renouvelle pas.** Pour la corriger, on l'annule, sans indemnité (ADR-0148), et on en refait une.
4. **Seuls l'agence et le vendeur annulent une vente signée**, par « Annuler la vente ». L'acheteur la leur demande par message.
5. **Une vente est conclue quand son bien passe « Vendu ».** Elle ne retient plus alors l'effacement des comptes, le départ du bailleur, ni
   la suppression de la fiche client ou du bien. Une seconde vente reste refusée.
6. **L'acheteur n'est pas un locataire.** Il garde son contrat, ses documents et la messagerie. Il n'a ni le rôle `tenant`, ni la demande
   d'intervention, ni les annonces aux locataires, ni les cartes de loyer et de logement, ni l'accueil et la liste d'entrée.
7. **Le contrat dit une vente** : « Contrat de vente », « Vendeur », « Acheteur », « Bien vendu », « Prix de vente », « Acompte », « Date de la
   vente », sans aucune clause de location. Un contrat déjà signé reste figé.
8. **Les comptes de baux ne prennent que les locations**, comme les fins de bail et l'agenda. L'onglet « En cours » garde les ventes.

Écarté : un nouveau statut « conclue ». Le statut du bien porte déjà ce fait, et l'écran le propose à la signature.

## Conséquences

- Une seule portée « location en cours » (statuts et type) remplace la liste de statuts chez ses lecteurs. Un lecteur neuf s'en sert.
- L'acheteur perd des droits qu'il exerce aujourd'hui, et ne reçoit plus d'avis de bienvenue ni rien à sa place.
- La série des baux actifs de la plateforme change au jour du correctif, sans rattrapage.

## Application

`LeaseService`, `GestesDuBail`, `BauxEnCours`, `ExpireEndedLeasesJob`, `HasProfiles`, `contract.blade.php`. Ordre : P326.01 d'abord, P326.02
avant P326.08, P326.09 avant P326.10. Tests : une vente et une location témoin jouées ensemble dans chaque ticket.
