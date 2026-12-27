# ADR-0175 — Un calcul ne relit pas le journal d'activité

- **Statut** : Accepté le 2026-12-27 par la session, sur délégation
- **Date** : 2026-12-27
- **Pistes** : P393.01 à P393.05 (TCK-4093)
- **Voisins** : [ADR-0044](0044-donnees-personnelles-chiffrement-journal-d-agence-registre-des-droits.md) (durées du journal), [ADR-0048](0048-effet-d-une-suspension-d-agence.md) (suspension)

## Contexte

Le journal d'activité se purge : 12 mois par défaut, 5 ans pour les adhésions, 10 ans pour les pièces comptables (`PruneActivityLog`, durées
écrites dans la politique de confidentialité). Cinq règles y lisaient pourtant un fait dont elles avaient besoin plus longtemps. Rejoué le
2026-12-27, purge jouée : un mois ancien se facturait au loyer révisé, l'historique du loyer était vide, les mois sans loyer ne pouvaient plus
être émis, et un locataire dispensé de pénalité pendant une suspension la recevait.

## Décision

1. **Un fait qu'une règle ou un calcul relit au-delà de la durée du journal a sa colonne ou sa table.** Le journal garde sa ligne, pour l'histoire.
2. Sont déplacés : les révisions de loyer (`lease_rent_reviews`), les suspensions (`agency_suspensions`), les mois sans loyer signalés
   (`leases.unbilled_months`), la date de départ d'un bailleur (`owner_profiles.departed_at`).
3. **Un calcul peut lire le journal si sa fenêtre tient dans la durée gardée**, et il écrit cette borne. L'étape proposée d'une fiche client ne
   juge donc que des faits de moins de 12 mois.

## Conséquences

- Ce que le journal portait encore est repris par la migration ; ce qui était déjà purgé ne se retrouve pas.
- La politique de confidentialité ne change pas : aucune durée n'est allongée.
- Restent sur le journal, fenêtre comprise : le délai de réponse d'une agence (90 jours), les sorties du pipeline (30 jours), l'annulation d'une
  étape (24 heures), l'indice des prix (90 jours). Les durées moyennes par étape portent sur les 12 mois gardés. Le fil d'une fiche client montre
  ce que la politique garde.

## Alternatives écartées

- **Allonger la durée des journaux** : elle est promise dans un texte légal, et garderait des données personnelles pour un calcul.
- **Exempter quelques événements de la purge** : la règle deviendrait une liste à tenir, et le journal, une base de données.
