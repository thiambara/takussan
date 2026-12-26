# Trois écrans réorganisés : la fiche d'un bien, la liste des biens, l'accueil de l'agence

- **Date** : 2026-12-26
- **Décision** : le porteur a choisi le périmètre ciblé (trois écrans, couleurs actuelles) le 2026-12-25, puis validé les trois maquettes
  « Assemblée » le 2026-12-26 (« ok pour tout »).
- **Maquettes** (locales, hors de git, référence de fidélité, [ADR-0106](../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md)) :
  `/fr/playground/maquettes?p=nd-fiche|nd-biens|nd-agence&a=e`, au téléphone (390) et à l'ordinateur (1280).
- **S'appuie sur** : ADR-0106 (fidélité), ADR-0107 (densité du bureau), `docs/design-guidelines.md`.

## Ce que chaque écran y gagne

| Ticket | Écran | Gain mesuré sur la maquette |
|---|---|---|
| [TCK-3850](../backlog/tickets/review/TCK-3850-fiche-d-un-bien-decision-au-premier-ecran.md) | Fiche publique d'un bien | Prix, coût d'entrée et « Demander une visite » se voient sans défiler |
| [TCK-3851](../backlog/tickets/todo/TCK-3851-liste-des-biens-deux-fois-plus-de-lignes.md) | `/app/properties` | 18 biens entiers à 1280 × 900 en Gestion, au lieu de 9 |
| [TCK-3852](../backlog/tickets/todo/TCK-3852-accueil-de-l-agence-ce-qui-attend-sur-un-ecran.md) | `/app`, administration d'agence | Ce qui attend, impayés compris, tient sur un écran |

Ordre : **3850 → 3851 → 3852**, une PR par écran vers `pre-dev`.

## Les règles communes

- **L'allure ne change pas** : couleurs, polices, rayons, boutons, badges et coque sont ceux d'aujourd'hui. Seule la composition change.
- **Aucune fonction ne se perd.** L'inventaire de la maquette, une ligne par fonction ou état, se coche avant la PR.
- **Le code l'emporte sur la maquette** pour une fonction, un état ou une règle corrigés depuis, et pour l'accessibilité (ADR-0106 § 2).
- **Rien n'est inventé** : ni donnée absente de l'API, ni texte de remplissage de la maquette.
- Un état que la maquette ne dessine pas garde son contenu d'aujourd'hui, dans la nouvelle composition.
- L'en-tête du site public ne change pas : la maquette en montre une version simplifiée.
- Contrôle aux largeurs 360, 390, 768, 1024, 1280 et 1440 : aucun débordement, aucun texte coupé sans son complet accessible.

## Hors périmètre

La recherche, l'accueil du locataire, la console, la palette, et l'ordre des sections de la fiche sous le premier écran.
