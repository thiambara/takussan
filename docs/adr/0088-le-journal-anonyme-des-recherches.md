# ADR-0088 — Le journal des recherches est anonyme et agrégé, et une recherche n'est montrée qu'après cinq visiteurs distincts

- **Statut** : Accepté le 2026-11-04 par le porteur (option a) — modalités : décisions de la session, à revoir ; **amendé le 2026-11-09** (TCK-2511, quatrième sortie) et **le 2026-11-10** (TCK-2603, cinquième sortie, § 4), cinquième sortie **validée par le porteur le 2026-11-14** ; **amendé le 2026-11-29** (TCK-3019, § 8 : le navigateur déclare la recherche ; décision du porteur, option (a) de Q12 du chantier du référencement, [ADR-0141](0141-le-referencement-de-reference-pages-de-lieu-indice-et-robots.md))
- **Date** : 2026-11-04
- **Tickets** : TCK-2472 (journal), TCK-2473 (analyse de la saisie), TCK-2474 (index et route des suggestions), TCK-2475 (barre de recherche), TCK-2476 (variantes tenues par l'IA) ; amendements : TCK-2511 (quatrième sortie), TCK-2603 (cinquième sortie)
- **Dépend de** : [ADR-0044](0044-donnees-personnelles-chiffrement-journal-d-agence-registre-des-droits.md), [ADR-0076](0076-le-socle-ia.md)

## Contexte

Mesuré le 2026-11-04 sur `dev` `74506074b` :

- **Aucune recherche tapée n'est enregistrée.** Seules les recherches sauvegardées (`saved_searches.results_count`)
  disent une demande, et seulement celle de qui s'abonne à une alerte.
- La suggestion de la barre (`SuggestService`, TCK-335, TCK-507) ne propose que des termes isolés (villes, quartiers,
  types) : une saisie composée (« appart 3 chambres Almadies ») ne rend rien de composé, le champ vide ne propose rien,
  et elle ne connaît aucune recherche fréquente.
- Le porteur veut des recherches populaires dans la suggestion, et que la demande sans résultat nourrisse le Radar
  (ADR-0087 §6).
- Une saisie libre peut contenir un numéro de téléphone, un courriel ou un nom de personne.

## Décision

1. **Une ligne par jour et par recherche, rien par personne.** `search_query_stats` : le jour, la saisie normalisée
   (minuscules, sans accents, blancs repliés), la signature des critères structurés, le nombre de recherches, le nombre
   de visiteurs distincts, le nombre de recherches sans résultat et le dernier nombre de résultats. Ni compte, ni IP, ni
   identifiant durable.
2. **Le visiteur distinct se compte par une empreinte du jour.** `HMAC(IP, clé + date)`, gardée dans une table de
   travail purgée au-delà de 48 heures : elle ne rejoint ni un autre jour, ni un compte.
   *Amendement du 2026-11-04 (revue adverse, n° 7 et 8)* : l'empreinte porte aussi la recherche
   (`HMAC(jour | recherche | IP)`), pour que les recherches d'un même visiteur ne se relient pas entre elles, et le
   **seuil** du §4 compte les réseaux distincts — /24 en IPv4, /48 en IPv6 — et non les visiteurs, un abonné ou un
   hébergeur disposant de tout un préfixe (sous-compter est le sens sûr ; le compte affiché reste celui des visiteurs).
3. **Ce qui n'est jamais journalisé** : une saisie de plus de 80 caractères, qui porte six chiffres ou plus, ou un `@`.
   *Amendement du 2026-11-04 (revue adverse, n° 1)* : ni un courriel écrit sans `@` (« awa.diop gmail.com », « at gmail
   point com », un fournisseur de messagerie nommé, « arobase », « (at) »).
   Seule la recherche validée est journalisée (page 1 de la liste publique), jamais une frappe. Un nom propre tapé au
   hasard ne franchit pas le seuil du §4 : il ne se montre jamais.
4. **Une recherche n'est montrée qu'après cinq visiteurs distincts** sur un même jour, et seulement si elle rend encore
   des résultats. La demande sans résultat ne sort que vers l'usage `radar.cibles` (ADR-0087 §6), l'usage `search.variantes`
   (§7, en saisies normalisées seulement) et la console.
   *Amendement du 2026-11-09 (TCK-2511)* : une quatrième sortie, **un agrégat et rien d'autre** — le nombre de
   recherches des 30 derniers jours dont le filtre de quartier est le quartier commun des annonces d'un lien de
   réclamation du Radar, montré au seul porteur de ce lien signé, et seulement à partir de
   `radar.claim.demand_min_searches` (50). Aucune saisie, aucune recherche, aucun compte de visiteurs ne sort ; sous le
   seuil, rien. Le seuil de cinq réseaux ne s'applique pas : il protège une recherche *montrée*, et un total par quartier
   n'en montre aucune. `privacy.ts` le dit (§6).
   *Amendement du 2026-11-10 (TCK-2603 ; audit UX famille 2, décision n° 1 (a) du porteur, publier sans compte —
   [ADR-0093](0093-publier-sans-compte-le-brouillon-vit-dans-le-navigateur.md))* : une cinquième sortie, **publique**, et
   elle aussi **un agrégat et rien d'autre**. C'est le nombre de recherches des 7 derniers jours dont le **filtre de ville**
   est une ville du référentiel, servi par `GET /api/public/publish/demand?city=` au départ de la publication (« 1 240
   recherches à Dakar cette semaine »).
   - **Granularité** : la ville seule. Ni quartier, ni type, ni prix, ni jour, ni aucune autre ventilation. Une seule
     ville par appel.
   - **Seuil** : `publish.demand_min_searches` (200, valeur décidée par le porteur le 2026-11-10). Sous le seuil, `null`, et rien ne s'affiche.
   - **Arrondi** à la dizaine inférieure, **par l'API** : le total n'est pas une mesure exacte qui se compare d'un jour à
     l'autre, et la réponse brute ne le contient jamais (1 247 sort `1240`). Un arrondi laissé au front publierait le
     total exact. Le seuil se juge sur le total exact (199 → `null`, 200 → `200`).
   - **Cache** d'une heure, et limiteur `public-read`.
   - Sans ville demandée, la réponse porte la ville qui a le plus de recherches sur la période. C'est le seul classement
     qui sorte, et il ne nomme qu'une ville.
   - Aucune saisie, aucune recherche et aucun compte de visiteurs ne sort : la réponse est `{data: {city, searches_7d}}`,
     **et aucune autre clé**.
   - Le seuil de cinq réseaux ne s'applique pas, pour la raison de la quatrième sortie : il protège une recherche
     *montrée*, et un total hebdomadaire par ville n'en montre aucune.
   - **Pourquoi elle peut être publique, quand la quatrième est réservée au porteur d'un lien signé** : un total de ville
     au-dessus de 200 ne dit rien d'une personne ni d'une recherche, là où un total de **quartier**, petit, approche la
     recherche isolée. Le seul risque est concurrentiel : un tiers apprend la demande par ville. Il est accepté, c'est un
     chiffre de vitrine.
   - `privacy.ts` le dit, et `VERSION_DOCUMENTS` avance dans la PR qui l'écrit (§ 6).
   - *Validé par le porteur le 2026-11-14 (« je valide tout »)*, tel qu'écrit ci-dessus : total d'une ville sur 7 jours,
     arrondi à la dizaine inférieure côté API, seuil `publish.demand_min_searches` = 200 sous lequel `searches_7d` est
     `null`, aucune autre clé que `city` et `searches_7d`. Les modalités de cette sortie ne sont plus « à revoir ».
5. **Rétention** : les lignes du journal vivent 13 mois.
6. **`privacy.ts` le dit**, et `VERSION_DOCUMENTS` avance, dans la PR qui l'écrit.
7. **L'IA ne travaille jamais à la frappe.** La suggestion se calcule par du code et un index dédié. L'IA tient hors ligne
   les variantes d'écriture (« wakam » → Ouakam, « appart », F4…), à partir des recherches sans résultat ; une variante
   n'est retenue que si elle désigne un lieu, un type ou un terme qui existe.
   *Amendement du 2026-11-04 (revue adverse, n° 3)* : et si elle en est une écriture PROCHE (faute, phonétique simple,
   abréviation), qui n'est ni un mot courant ni le nom d'une autre cible — une variante est créée active sans relecture.
   *Amendement du 2026-11-04 (revue adverse, 13a)* : le passage hors ligne ne part que si un réglage explicite
   (`search_alias_settings`, une ligne, créée éteinte) est allumé, au nom de celui qui l'a allumé — jamais d'un
   `super_admin` choisi d'office. Opérateur disparu : aucun passage, issue `search.aliases.operator_missing`.

8. **Le navigateur déclare la recherche ; l'API ne journalise plus au service.**
   *Amendement du 2026-11-29 (TCK-3019 ; décision du porteur, Q12 (a) du chantier du référencement, ADR-0141)* — sur le
   patron des impressions sponsorisées (TCK-2569, amendement d'ADR-0061 du 2026-11-16).
   - **Pourquoi** : la liste publique est rendue par le serveur du front, qui appelle l'API ; le client reprend la
     graine du serveur sans rappeler l'API. L'appel serveur est donc le seul qui journalise, et il ne peut pas être
     servi d'un cache partagé : partagé, il compterait une recherche par revalidation, depuis l'IP du serveur front,
     sous l'agent de Node — un robot y passerait pour un humain (relevé de TCK-3019, 2026-11-28). Déclarée par le
     navigateur, la recherche arrive avec l'IP et l'agent du vrai visiteur, et la liste peut se mettre en cache.
   - **Le jeton de journal** : quand une recherche est journalisable (la règle d'aujourd'hui ne change pas : celle du § 3, que le code précise — page 1
     de la liste publique, avec saisie ou critère, hors `placements=false`, `agency`, `agent`, `published_after`), sa réponse porte
     `meta.journal`, un jeton signé par l'API (HMAC, clé de l'application) sur la saisie normalisée, la signature des
     critères, le nombre de résultats et l'instant d'émission. **Il ne dépend que du contenu de la réponse, jamais du
     visiteur** : la réponse reste partageable.
   - **La déclaration** : le navigateur qui a affiché la page 1 envoie le jeton, une fois par document et par jeton,
     par un corps de formulaire (`keepalive`, sans identifiants, réponse ignorée) à un point d'entrée public, limité,
     qui rend **204 toujours**. L'API vérifie la signature et l'âge du jeton (borné à **un jour**, l'horizon de l'empreinte
     du visiteur du § 2 — *révisé à l'implémentation, TCK-3019, 2026-12-01* : la première rédaction disait « la durée du
     cache plus le temps d'une lecture », mais le cache de données de Next sert une entrée PÉRIMÉE au premier visiteur
     après un calme, le temps de la rafraîchir ; avec une borne de quelques minutes, une recherche rare ne compterait
     jamais), écarte les robots déclarés par l'agent de la déclaration, puis journalise comme avant
     (empreinte du jour sur l'IP de la déclaration, § 2 ; filtres du § 3). Un jeton faux, expiré ou altéré ne compte
     rien et rend le même 204.
   - **Ce que ça ne change pas** : le contenu et la rétention du journal, ses seuils et ses cinq sorties. Rien de neuf
     n'est collecté ; `privacy.ts` n'a pas à changer pour cet amendement.
   - **Ce que ça accepte** : un navigateur sans JavaScript, ou qui bloque l'envoi, ne compte pas ; un jeton rejoué depuis
     une même IP compte des recherches mais un seul visiteur et un seul réseau (§ 2) — le même risque qu'une URL
     rechargée aujourd'hui.

## Conséquences

- La suggestion apprend des recherches réelles sans conserver de donnée personnelle.
- Les recherches rares (moins de cinq visiteurs) ne servent qu'en agrégat au Radar : elles ne se montrent jamais.
- Le comptage des visiteurs distincts est exact au jour, et rien au-delà : on ne sait pas si un visiteur revient.

## Application

Tickets TCK-2472 à TCK-2476 ; § 8 : TCK-3019. Tests : « une saisie avec un numéro n'est pas journalisée », « une recherche à quatre
visiteurs n'est pas proposée », « l'empreinte du jour ne survit pas 48 h ».
