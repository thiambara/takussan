# ADR-0159 — L'argent est tenu par celui qui l'a reçu : le bailleur, l'agence ou la plateforme

- **Statut** : Accepté le 2026-12-26 par le porteur (décisions 332 à 335, 341 à 344 et 347, « ok pour tout »)
- **Date** : 2026-12-26
- **Pistes** : P351.01 à P351.04, P352.01 à P352.04 et P352.07
- **Voisins** : [ADR-0039](0039-les-sorties-d-argent.md) (reversements, reprises, constatés),
  [ADR-0158](0158-un-encaissement-saisi-par-erreur-s-annule-il-ne-se-rembourse-pas.md) (annulation d'une saisie)

## Contexte

Les comptes supposent que l'agence détient toute somme payée. Ce n'est pas toujours vrai. Le bailleur peut marquer reçu un loyer, une pénalité, un
acompte ou une caution : l'agence les lui doit alors une seconde fois. S'il rend lui-même un acompte, la somme lui est reprise. Et un doublon encaissé
par l'intégration de la plateforme est réclamé à l'agence, qui n'a rien reçu.

## Décision

### A. Ce que le bailleur reçoit ou rend lui-même

1. **Le règlement dit qui a reçu la somme** : l'agence, par défaut, ou le bailleur, quand c'est lui qui saisit. Un bailleur qui est aussi du personnel
   de l'agence saisit pour l'agence. Vaut pour le loyer, les charges, la pénalité, l'acompte et la caution. Les lignes déjà payées ne changent pas.
2. **Une somme reçue par le bailleur solde le payeur et n'est jamais reversée.** Elle reste au relevé, sur une ligne « reçu par vous ». Elle ne compte
   pas dans l'argent encaissé par l'agence, et n'attend aucun crédit sur son relevé bancaire.
3. **La commission reste due par le bailleur.** Elle devient une reprise de son montant, imputée au reversement suivant, reportée ou soldée à la main
   comme les autres (ADR-0039, amendement du 2026-10-24, point 2). Si l'encaissement est annulé, elle tombe avec lui ; déjà retenue, elle est rendue
   au reversement suivant.
4. **Une caution reçue par le bailleur est détenue par lui.** Elle sort des cautions détenues par l'agence. Lui seul en constate la restitution, sans
   versement de l'agence. La part retenue reste chez lui, avec son motif.
5. **Le remboursement d'un acompte dit qui rend l'argent.** Rendu par le bailleur : ni versement constaté, ni reprise. L'agence lui doit ce qu'elle a
   gardé de cet acompte : tout s'il n'était pas reversé, sa commission s'il l'était. Rien si le bailleur l'avait reçu lui-même.
6. **L'agence est avertie** quand le bailleur encaisse, et la préparation d'un reversement le dit sur la ligne. C'est la seule exception à « aucun avis
   pour un encaissement saisi à la main » (P320.01).

### B. Une somme payée deux fois

7. **L'encaisseur d'un doublon se lit sur l'intégration de sa transaction.** Celui qui a encaissé rembourse. Pour la plateforme : l'avis va à la
   console, l'agence lit que le remboursement passe par la plateforme, et son constat manuel est refusé.
8. **Un remboursement s'impute d'abord au doublon** de sa transaction, puis à la pénalité, puis au loyer. Ceci précise le point 7 de l'amendement du
   2026-10-24 de l'ADR-0039, qui ne prévoyait pas une pénalité payée deux fois.
9. **Un doublon n'est éteint que rendu en entier.** L'entrée garde la somme déjà rendue.
10. **Un doublon encaissé par l'agence est un crédit attendu à part**, à son montant et à sa date, avec son propre état « rapproché ». Il reste à
    rembourser après le rapprochement. Seule une transaction entière en double compte : une pénalité payée deux fois dans un checkout qui porte le loyer
    arrive dans le crédit du loyer.
11. **Un doublon rendu par l'agence ou par son intégration écrit un `Payout` constaté**, au montant rendu, comme les autres remboursements. Ceci
    remplace « le geste ne touche aucun montant » (TCK-608, TCK-3742). Rien pour un doublon encaissé par la plateforme.
12. **La plateforme ne prend pas de commission sur la part à rendre.**

## Conséquences

- Le reversement, le relevé, les cautions détenues, l'encaissé et le rapprochement lisent tous qui a reçu la somme.
- Une reprise peut naître sans remboursement : sa part dit « commission ».
- Aucune reprise de données. Une ligne ancienne saisie par un bailleur garde l'agence comme détentrice, à corriger par l'annulation d'ADR-0158.

## Alternatives écartées

- **Fermer l'encaissement au bailleur dès que son bien a une agence** : l'argent continuerait d'être reçu en main propre, et le locataire serait relancé.
- **Lire l'auteur de la saisie (`collector_id`)** : il dit qui a saisi, pas qui détient.

## Amendement du 2026-12-27 — ce que l'agence doit au bailleur, et la caution encaissée en deux fois

*Choix de réalisation de TCK-4051 (points 3 à 5).*

- **Ce que l'agence rend au bailleur est un crédit** (`payout_credits`), pas une reprise négative : il a sa ligne au reversement suivant et peut le
  constituer seul. Annulé ou échoué, le reversement le rend.
- **Une caution est tenue par le bailleur si toutes ses lignes encaissées ont été reçues par lui.** Encaissée en partie par l'agence, ou reprise d'un bail
  d'avant Takussan, elle reste rendue par l'agence.
- **Toute somme de séjour saisie par le bailleur est chez lui**, pas seulement l'acompte et le solde (TCK-4090). Les frais sont à l'agence : il les lui doit
  en entier, retenus au reversement suivant. Une caution de séjour et un paiement « autre » ne portent aucune commission.
- **Une commission soldée à la main se rend** si l'encaissement s'annule ensuite, comme une commission retenue (TCK-4090).
- **La file « À traiter » ne demande une restitution qu'à qui détient la caution** (TCK-4090).
