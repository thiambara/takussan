# ADR-0174 — L'argent d'une vente se suit par parts reçues, et se rend en entier si elle s'annule

- **Statut** : Accepté le 2026-12-27 par la session, sur délégation
- **Date** : 2026-12-27
- **Pistes** : P361.03, P362.01 à P362.05
- **Voisins** : [ADR-0151](0151-une-vente-n-est-pas-une-location.md) (une vente n'est pas une location),
  [ADR-0158](0158-un-encaissement-saisi-par-erreur-s-annule-il-ne-se-rembourse-pas.md) (annuler une saisie)

## Contexte

Le contrat de vente porte un prix (`leases.sale_price`), mais aucun type de paiement ne permettait de l'encaisser : ni le reste dû ni le total versé ne se
lisaient nulle part. Le seul argent connu, l'acompte, était rangé en « caution détenue », même une fois la vente conclue. À l'annulation, seule cette
caution pouvait se rendre. Le vendeur et l'acheteur lisaient « caution », « loyer » et « locataire ».

## Décision

1. **Une part du prix se saisit reçue.** Type `sale_price`, par `POST /api/leases/{id}/sale-payments`. Le contrat ne dit pas d'échéancier : aucune ligne en
   attente ne naît, donc ni relance, ni retard, ni paiement en ligne.
2. **Jamais plus que le prix.** Le total versé (acompte compris) plus l'acompte encore attendu ne dépassent pas `sale_price`, sous le verrou du contrat.
3. **Tant que la vente n'est pas conclue, l'argent est détenu pour l'acheteur.** Conclue veut dire ce que dit l'ADR-0151 : le contrat est signé et le bien est
   « Vendu ». Il sort alors des sommes détenues. Il n'est jamais compté comme un loyer.
4. **Une vente annulée rend tout ce qui a été versé**, acompte et parts du prix, par le geste de restitution qui existe déjà.
5. **Une saisie fausse s'annule** selon l'ADR-0158 ; la ligne passe `cancelled`, puisqu'elle ne répondait à aucune échéance.

## Conséquences

- La fiche de la vente dit « Versé » et « Reste ».
- *(Remplacé par l'amendement du 2026-12-27 ci-dessous.)* **Le reversement au vendeur n'est pas fait** : après la conclusion, l'argent ne figure ni au relevé du bailleur ni aux versements. L'agence le règle hors de
  Takussan. C'est un reste assumé, à reprendre dans `PayoutCalculator`.
- Un échéancier du prix demanderait une autre décision.

## Alternatives écartées

- **Réutiliser `deposit` pour tout le prix** : le mot serait faux, et l'acompte convenu ne se distinguerait plus du reste du prix.
- **Créer une ligne en attente du solde** : elle passerait en retard sans qu'aucune date n'ait été convenue.

## Application

`App\Services\Lease\PrixDeVente`, `Lease::collectedDeposit()`, `LeasePayment::scopeHeldDepositMovements()`. Tests : `ArgentDUneVenteTest`,
`LeaseDetail.argent-de-la-vente.test.tsx`.

## Amendement du 2026-12-27 — le reversement au vendeur (TCK-4090)

*Choix de réalisation, sur délégation du porteur.*

6. **Conclue, la vente se reverse au vendeur** par le même geste qu'un loyer : l'acompte et les parts du prix entrent dans la préparation, le relevé et les
   sommes que l'agence lui doit, à la date de leur encaissement.
   - **La commission est celle du contrat** (`commission_amount`, à défaut `commission_rate`, à défaut aucune), jamais le taux de gestion de l'agence. Son
     taux se déduit d'un montant : les copies de reversement et de reprise le gardent à huit décimales.
   - **Avant la conclusion, rien n'est reversable.** Un reversement déjà préparé ne se verse plus si la vente s'annule ou si le bien quitte « Vendu »
     (`payout.items_changed`).
   - **Annulée après le reversement**, la vente rend tout à l'acheteur, et ce que le vendeur a reçu se reprend au net sur ses versements suivants.
   - **Le prix que le vendeur a reçu lui-même** ne se reverse pas (ADR-0159). Sa commission naît à la conclusion et tombe si la vente se défait. Lui seul
     le rend à l'acheteur.
   - **Reçu en partie par le vendeur et en partie par l'agence**, le prix se rend par l'agence ; une fois l'argent parti, elle reprend au vendeur, en entier,
     la part qu'il avait reçue. Une caution reçue en deux parts suit la même règle.
   - Conséquence : le relevé d'un mois déjà envoyé porte une rectification quand la vente se conclut plus tard, puisque la somme a été encaissée ce mois-là.
