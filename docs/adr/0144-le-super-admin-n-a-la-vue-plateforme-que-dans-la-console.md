# ADR-0144 — Le super-admin n'a la vue plateforme que dans la console ; dans `/app`, il est un compte comme un autre

- **Statut** : Accepté le 2026-12-16 par le porteur (« je valide toutes tes recommandations, corrige tout »,
  décisions 1a, 2a, 3a, 4a du rapport d'investigation du même jour)
- **Date** : 2026-12-16
- **Tickets** : [TCK-3090](../backlog/tickets/doing/TCK-3090-api-la-vue-plateforme-se-juge-sur-la-console.md) (API),
  [TCK-3091](../backlog/tickets/doing/TCK-3091-front-le-super-admin-dans-app-est-un-compte-comme-un-autre.md) (front)
- **Amende** : [ADR-0047](0047-niveaux-d-operateur-plateforme.md) § 3 (le court-circuit du `super_admin` et
  `Gate::before` ne valent plus que dans la console), [ADR-0089](0089-le-menu-de-app-se-derive-du-profil-actif.md)
  § 2 (le persona `plateforme` disparaît), [ADR-0004](0004-profil-actif-resolu-par-middleware.md) (le
  super-admin n'a plus de résolution à part) et [ADR-0043](0043-avis-cible-eligibilite-moderation-et-verrou-plateforme.md)
  (le verrou plateforme se lève par la console seule)

## Contexte

Le porteur a constaté qu'un super-admin connecté voit dans `/app` les biens, la file de modération, les
clients… **de toutes les agences**. Mesuré le 2026-12-16 sur la base de développement, routes de liste de
`/app`, comptes côte à côte :

| Route | Super-admin | Admin de l'agence 1 | Super-admin + profil d'admin de l'agence 1 actif |
|---|---|---|---|
| `GET /api/properties` | 572 (toute la base hors archivés) | 209 | 572 |
| `GET /api/customers` | 344 | 141 | 344 |
| `GET /api/property-visits` | 1 415 | 655 | 1 415 |
| `GET /api/invoices` | 1 293 | 620 | 1 293 |

Le profil d'agence choisi ne change rien : le court-circuit passe avant lui.

La cause tient en une phrase : **l'API juge QUI appelle, jamais OÙ**. `User::isSuperAdmin()` est lu à 308
endroits de 152 fichiers hors de `/api/admin` comme « tout rendre », et `Gate::before` accorde au
super-admin toute écriture, partout. Le front ajoutait le persona `plateforme` (ADR-0089), qui donnait au
super-admin le menu de l'admin d'agence dans `/app`. C'était écrit comme voulu (ADR-0047 § 3 : « `super_admin`
garde le court-circuit (et `Gate::before`), inchangé ») — mais deux précédents allaient déjà dans l'autre sens :
le coffre de documents de l'agence rend 403 au super-admin, `GET /api/me/locate` lui rend 404.

La console `/super-admin` n'emprunte, elle, que `/api/admin/*` : son proxy (`src/app/api/super-admin/[...path]`)
ne relaie que ce préfixe, et ses gestes de modération passent par `/api/admin/moderation/{id}/decide`
(`UnifiedModerationService`, qui appelle les mêmes services que les routes d'agence).

## Décision

1. **La vue plateforme est un fait de la requête, pas du compte.** `User::agitEnConsole()` rend vrai si et
   seulement si le compte est `super_admin` **et** la requête courante vise `/api/admin` ou `/api/admin/*`
   (`App\Support\Plateforme\ConsoleCourante`). Hors requête HTTP (file, commande, planificateur), elle rend
   faux, sauf à l'intérieur de `ConsoleCourante::pendant()`, que seul un travail lancé depuis la console emploie.
2. **Toute exception à la frontière d'agence se juge sur `agitEnConsole()`** : portées de lecture
   (`*Lisibles`, scopes, `PropertyListScope`…), policies, ressources (champs servis), règles de validation,
   services, `Gate::before` et la branche plateforme de `MembershipCapabilityResolver`. Les écritures suivent
   la même règle que la lecture (décision 2a) : dans `/app`, le super-admin ne modifie que ce que ses propres
   profils lui ouvrent.
3. **`isSuperAdmin()` ne garde que l'identité** : entrer dans la console (`EnsureSuperAdmin`,
   `EnsurePlatformAbility`), le second facteur, l'émission des jetons, la cooptation et le retrait des
   opérateurs, l'impersonation, le rôle `super_admin` que le front lit pour afficher l'entrée « Console
   plateforme ». La liste des fichiers qui peuvent l'appeler est **recensée par un test** : un appelant neuf
   hors de la liste rougit.
4. **Dans `/app`, le super-admin est un compte comme un autre** (décision 1a). `ResolveActiveProfile` lui
   applique la résolution commune (signal explicite, indice, cookie, dernier espace retenu, bascule
   automatique). Sans profil d'agence, il est `client` : ses réservations, ses favoris, sa messagerie. Le
   persona `plateforme` disparaît ; l'entrée « Console plateforme » du menu reste (TCK-610).
5. **Les gestes de la console passent par la console** (décision 3a). Approuver ou refuser un bien, lever le
   verrou plateforme, modérer un avis : `/api/admin/moderation/{id}/decide`. Les routes d'agence
   (`POST /api/properties/{id}/approve|reject`, `PATCH /api/reviews/{id}/moderate`, `POST /api/reviews/{id}/approve|reject`)
   n'accordent plus rien au super-admin en tant que tel.
6. **Agir pour le compte d'une agence passe par l'impersonation en lecture** (ADR-0055, décision 4a). La
   branche `X-Profile-Id` réservée au super-admin disparaît avec la résolution à part : il ne peut choisir
   que ses propres profils, comme tout le monde.

## Conséquences

- Une seule règle, côté serveur : le menu ne décide plus de la donnée, et une URL tapée à la main dans `/app`
  rend ce que le profil actif lit.
- Les tests qui affirmaient « le super-admin voit tout » sur une route d'agence perdent leur objet : ils
  passent par la console, ou affirment le cloisonnement (ADR-0140 : remplacer, ne pas empiler).
- Un super-admin qui est aussi admin d'une agence travaille dans `/app` exactement comme un autre admin de
  cette agence ; il ne garde aucun pouvoir supplémentaire hors console.
- Un service appelé depuis une file pour le compte d'un super-admin perd la vue globale, sauf s'il est enrobé
  de `ConsoleCourante::pendant()` — l'enrobage dit, à l'endroit du code, que le travail vient de la console.
- Les impersonations en cours ne changent pas : le jeton est celui de la personne consultée.

## Application

- `takussan-api/app/Support/Plateforme/ConsoleCourante.php`, `User::agitEnConsole()`.
- `AppServiceProvider` (`Gate::before`), `MembershipCapabilityResolver::resolvePlatform()`,
  `ResolveActiveProfile` (plus de branche super-admin).
- Recensement : `tests/Unit/Architecture/IsSuperAdminRecensementTest.php` — les seuls fichiers qui appellent
  `isSuperAdmin()` ; tout autre appelant rougit.
- Front : `src/lib/navigation/personas.ts` (plus de `plateforme`), les pages de `/app` perdent leurs cas
  super-admin.
