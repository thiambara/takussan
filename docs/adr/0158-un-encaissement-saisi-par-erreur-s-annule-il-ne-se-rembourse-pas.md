# ADR-0158 — Un encaissement saisi à la main par erreur s'annule, il ne se rembourse pas

- **Statut** : Accepté le 2026-12-26 par le porteur (décisions 324 à 330, « je valide tous les nouveaux points »)
- **Amendé le 2026-12-26** : l'avis rectificatif va aussi à l'auteur de la saisie (cf. le dernier paragraphe)
- **Date** : 2026-12-26
- **Pistes** : P349.01 à P349.06 et P349.08
- **Voisins** : [ADR-0039](0039-les-sorties-d-argent.md) (reversements, reprises, factures),
  [ADR-0049](0049-attribution-des-transactions-et-grand-livre-des-commissions.md) (« Remettre à payer » d'une commission, le précédent)

## Contexte

Un loyer, une pénalité ou une facture marqués payés à la main le restent : aucun geste ne corrige l'erreur, sa date ou son moyen. Un acompte ne
se corrige que par un remboursement, qui annonce au client et au bailleur une sortie d'argent qui n'a pas eu lieu. Deux de ces gestes partent
au premier clic, et un loyer ou un acompte accepte une date à venir.

## Décision

1. **Argent rendu et saisie fausse sont deux gestes.** Le remboursement dit qu'une somme est sortie. L'annulation dit qu'elle n'est jamais
   entrée : ni reversement constaté, ni avis de remboursement.
2. **Seul un encaissement saisi à la main s'annule.** Ce qu'un fournisseur de paiement a constaté passe toujours par lui.
3. **Le geste est motivé et journalisé.** Le journal garde le montant, la date, le moyen, la référence, l'auteur de la saisie et celui de
   l'annulation. Il revient à l'administrateur de l'agence. Pour un acompte, l'auteur de la saisie le peut aussi, le jour même.
4. **La somme redevient due**, et quitte les comptes de sa date. Ceux qui avaient reçu l'avis de l'encaissement reçoivent un avis
   rectificatif. Un relevé déjà envoyé reste tel qu'il est parti.
5. **Ce qui a déjà servi d'abord se défait.** L'annulation est refusée tant que la ligne est rapprochée de la banque, ou dans un reversement
   pas encore versé : le refus dit quoi défaire. Si le reversement est versé, elle est permise et crée une reprise de la part nette du
   bailleur, imputée au reversement suivant (ADR-0039, amendement du 2026-10-24).
6. **Une facture se remet à payer** et garde son numéro. Ce n'est pas un avoir : la facture était juste, son règlement ne l'était pas.
7. **Un encaissement ne se date pas dans le futur.** Aucune borne basse.
8. **Rien ne part au premier clic** : la pénalité et la facture demandent la date et le moyen, puis une confirmation.

## Conséquences

- Les comptes d'un mois passé peuvent changer après une annulation. Le journal dit pourquoi.
- Le remboursement garde ses règles et ses avis.

## Alternatives écartées

- **Modifier la ligne sur place** : la date et le moyen changeraient sans que personne ne soit averti.
- **Décocher une ligne au moment du reversement** : l'erreur resterait au relevé, et le loyer réellement dû ne serait toujours pas réclamé.

## Amendement du 2026-12-26 — l'auteur de la saisie apprend qu'elle est annulée

*Décision du porteur du 2026-12-26 (« ok pour tout »), piste P351.09.*

Le bailleur ne reçoit plus l'avis d'un encaissement ou d'un remboursement qu'il a saisi lui-même. L'avis rectificatif du point 4 lui est donc envoyé quand
quelqu'un d'autre annule sa saisie, même s'il n'avait pas reçu le premier.
