# ADR-0176 — Le mois d'entrée d'un bail se facture aux jours habités, sauf choix contraire

- **Statut** : Accepté le 2027-01-02 par le porteur
- **Date** : 2027-01-02
- **Ticket** : TCK-4103
- **Voisins** : [ADR-0042](0042-preuve-de-consentement-a-la-signature-du-bail.md) (termes imprimés), [ADR-0152](0152-un-bail-deja-commence-declare-ce-qui-est-regle.md) (bail repris)

## Contexte

L'échéancier facturait le mois d'entrée en entier si le jour de paiement n'était pas passé, et rien du tout sinon. Le jour de paiement
vaut 1 par défaut : toute entrée après le 1er du mois offrait la fin de ce mois, sans que personne l'ait décidé ni que l'écran le dise.

## Décision

1. Le bail porte `entry_month_billing` : `prorated` (jours habités), `full` (mois entier) ou `free` (offert). Un bail neuf prend `prorated`
   si personne ne choisit.
2. **Jours habités** : loyer et charges × jours du jour d'entrée à la fin du mois (ou du bail) ÷ jours du mois, arrondis à l'unité de la
   devise. Une entrée le 1er vaut le mois entier. Ce mois a sa propre échéance ; les périodes régulières, trimestre ou année compris,
   commencent le mois suivant. **Mois entier** : le mois d'entrée ouvre la première période. **Offert** : les loyers commencent le mois suivant.
3. Le mois d'entrée est dû au jour de paiement, ou le jour de l'entrée si ce jour est passé.
4. **`NULL` garde la règle d'avant** : les baux déjà créés, et les renouvellements. Personne n'entre lors d'un renouvellement, et cette règle
   complète exactement celle du bail précédent, qui facture son dernier mois si son jour de paiement tombe avant sa fin.
5. C'est un terme imprimé au contrat, modifiable sur un brouillon seulement.

## Conséquences

- Le « Total à l'entrée » du formulaire compte ce mois comme l'échéancier le facturera ; le premier mois d'avance, c'est lui.
- Le coût d'entrée d'une annonce ne change pas : sa date d'entrée n'est pas connue, il compte un mois entier.
- Le dernier mois d'un bail reste facturé en entier : ce n'est pas l'objet de cette décision.
- Aucun réglage d'agence ne porte le choix : il se fait bail par bail.

## Application

`EcheanceDuMois::ecrireLeMoisDEntree`, `LeaseService::scheduleUnderLock`, `RentReviewService::montantRevise` ; au site, `partDuMoisDEntree`.
Gardé par `MoisDEntreeTest`, `LeaseContractTermsTest` et `cout-d-entree.du-bail.tck-2643.test.ts`.
