# ADR-0157 — Un bien appartient toujours à une agence

- **Statut** : Accepté le 2026-12-26 par le porteur (décision 301, « ok pour tout »)
- **Date** : 2026-12-26
- **Pistes** : P341.05 (le constat), P341.08 et P341.09 (la mise en œuvre)
- **Voisins** : [ADR-0031](0031-personnel-de-l-agence-et-cloisonnement-des-bailleurs.md), [ADR-0036](0036-l-agent-responsable-est-le-collaborateur-principal.md)
  et [ADR-0059](0059-changer-l-agent-responsable-et-transmettre-les-biens-a-la-passation.md), qui règlent encore le bien « sans agence » ;
  [ADR-0144](0144-le-super-admin-n-a-la-vue-plateforme-que-dans-la-console.md) (hors de la console, un super-admin est un compte comme un autre)

## Contexte

`properties.agency_id` est nullable, et la clé étrangère le remet à nul si l'agence est détruite. Ce cas date d'avant l'espace individuel : un
particulier publie aujourd'hui dans son agence `individual`. Aucun chemin du code ne crée plus un bien sans agence : la création reprend celle
de l'auteur et refuse un auteur qui n'en a pas, la copie garde celle de l'original, et le Radar en pose une.

Compté le 2026-12-26, lignes supprimées comprises : 0 bien sans agence sur 582 en développement, et **1 sur 1 193** en préproduction. Ce
dernier est publié, sans bail, réservation, visite ni demande. Son auteur, un compte super-admin, a son propre espace individuel.

Des règles, des ADR et une cinquantaine de fichiers de tests entretiennent donc un cas que personne n'atteint.

## Décision

1. **`properties.agency_id` est obligatoire en base.**
2. **La migration rattache d'abord** chaque bien sans agence, lignes supprimées comprises, à l'espace `individual` dont son auteur est
   l'administrateur principal. Le bien garde son titulaire, son statut et sa visibilité. Le rattachement est journalisé, et le compteur de
   biens de l'agence suit.
3. **Si un bien n'a pas d'espace où aller, la migration s'arrête** en donnant son identifiant, sans rien écrire. Elle ne choisit pas une
   agence à sa place et ne supprime rien.
4. **Détruire une agence qui a encore des biens est refusé** par la base (`restrictOnDelete`), au lieu de les laisser sans agence.
5. **Les branches « bien sans agence » se retirent ensuite, par lots**, avec les tests qui ne jouent qu'elles. Un test qui pose un tel bien
   pour dire autre chose passe à l'hôte individuel réel, bailleur et administrateur de son espace. Aucune règle des biens d'agence ne change.

Le `down()` rend la colonne nullable et l'ancienne clé étrangère. Il ne défait pas le rattachement.

## Conséquences

- Les passages des ADR voisins sur le bien « sans agence » deviennent sans objet une fois la migration jouée. Ils ne sont pas réécrits.
- Cette décision ne porte que sur les biens. Un bail, une réservation, un fil ou une fiche client sans agence garde ses règles.
- Aucune action à la main au déploiement : `release.sh` joue la migration et réimporte les index.

## Alternatives écartées

- **Garder la colonne nullable et l'écrire comme un héritage** : chaque règle neuve devrait encore traiter un cas qui n'existe plus.
- **Écrire à la main en préproduction** : la migration laisse une trace, se teste, et vaut pour tous les environnements.
