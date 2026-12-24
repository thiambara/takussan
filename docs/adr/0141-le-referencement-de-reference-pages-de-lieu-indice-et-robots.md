# ADR-0141 — Le site public se référence comme une source : pages de lieu à chemin propre, guides signés, indice des prix ouvert, tous les robots admis

- **Statut** : Accepté ; **complété le 2026-11-29** par le porteur (vague de validation Q12 à Q18 : cache de la liste
  et journal déclaré par le navigateur, maquettes retenues, annonces du Radar publiées avec accord, version des documents)
- **Amendé le 2026-12-23** : l'indice : trois annonceurs par case, rattrapage de trois jours, quartier fusionné (cf. l'amendement en fin de document)
- **Amendé aussi le 2026-12-24** : un guide non relu reste en ligne, sans se dire relu (§ 5) (cf. le dernier amendement)
- **Date** : 2026-11-28
- **Décision** : interrogatoire du porteur du 2026-11-28 (`/grilling`), deux vagues, toutes les recommandations validées,
  une correction (Q2 : la chambre est un type à part)
- **Tickets** : TCK-3019 à TCK-3033
- **ADR liés** : [ADR-0026](0026-la-langue-est-un-segment-d-url-sur-la-surface-publique.md) (**amendé** : le tableau du
  § 1 gagne `/places`) ; [ADR-0052](0052-cache-public-de-la-fiche-et-ip-du-visiteur.md) (le job de revalidation porte
  IndexNow) ; [ADR-0057](0057-instantanes-quotidiens-des-metriques-plateforme.md) (le patron des instantanés, repris
  par l'indice) ; [ADR-0088](0088-le-journal-anonyme-des-recherches.md) (**amendé le 2026-11-29**, § 8 : le navigateur déclare
  la recherche au journal, ce qui rend la liste publique partageable en cache) ; [ADR-0062](0062-referentiel-geographique-region-ville-quartier.md) (les slugs du référentiel font
  les chemins) ; [ADR-0077](0077-le-radar.md) (le Radar reste hors du contenu public) ;
  [ADR-0109](0109-la-photo-d-un-quartier.md) (le texte d'un lieu s'édite à côté de sa photo) ;
  [ADR-0127](0127-les-actions-de-deploiement-un-fichier-par-action.md) (le hors-site passe par des actions)

## Contexte

Relevé du 2026-11-28, par lecture du code (rien n'a été exécuté) et par une recherche externe :

- **Le socle technique existe** (TCK-431 à 436, 598, 618) : langue en segment d'URL, canoniques, `hreflang` avec
  `x-default`, sitemap dynamique, `robots.txt`, `RealEstateListing` et `RealEstateAgent` en JSON-LD, seuil de trois
  biens pour indexer une ville ou un quartier, et une batterie de tests qui le garde.
- **Il n'existe aucune page de contenu.** Une « page de quartier » est `/properties?city=Dakar&location=Mermoz` :
  une liste filtrée, sans texte, dont la canonique repose sur le **nom en texte libre** du quartier
  (`lib/canonique.ts`), pas sur l'identifiant du référentiel. Ni guide, ni prix par quartier, ni description de lieu ;
  l'API n'a ni médiane de prix, ni description de quartier.
- **Les trous du socle** : la liste et l'accueil appellent l'API sans cache de données Next (`apiFetch` sans option,
  vérifié) ; un bien retiré est servi en 200 `noindex` **sans fin** ; aucune règle pour les robots d'IA, pas
  d'IndexNow ; ni `ItemList` ni fil d'Ariane hors de la fiche ; `Organization` sans logo ni `sameAs` (le dépôt ne
  connaît aucun compte) ; une image de partage unique ; la photo LCP de la fiche n'est pas préchargée au bureau ;
  **aucun outil de mesure** d'audience ni de Core Web Vitals dans le front.
- **Il n'y a pas de site public** (D-72) : `www.takussan.com` n'a pas de DNS, la phase F (TCK-517) n'est pas datée.
  Le domaine partira sans historique et sans aucune annonce réelle — un **démarrage à froid**.
- **Le marché** (estimations Ahrefs, la recherche n'a pas pu lire Google depuis le Sénégal) : trafic Google
  immobilier local modeste et dispersé (Expat-Dakar ~35 k visites/mois, CoinAfrique ~25 k, Keur Immo ~3 k) ;
  Expat-Dakar n'a **aucune page de quartier** ; **personne ne publie de prix tirés de vraies annonces** — ce sont des
  médias qui publient des « loyers par quartier ». En 2026, 37 % seulement des citations d'AI Overviews viennent du
  top 10 organique : les moteurs d'IA vont chercher les réponses aux sous-questions (prix, quartiers, démarches).
  Google n'offre plus de résultat enrichi immobilier, et a retiré celui des FAQ (mai 2026).

## Décision

**Le site public se construit pour être la source qu'on cite sur l'immobilier au Sénégal : des pages de lieu à
chemin propre, des guides signés, un indice des prix publié sous licence ouverte, et un accès ouvert à tous les
robots.** Le chantier se construit sur la préproduction et sort avec la phase F.

### 1. Les pages de lieu ont un chemin propre, fait des slugs du référentiel

| Page | URL |
|---|---|
| Ville | `/{langue}/places/{ville}` |
| Quartier | `/{langue}/places/{ville}/{quartier}` |
| Lieu × contrat | `…/{lieu}/rent` · `…/{lieu}/sale` · `…/{lieu}/short-stay` |
| Lieu × contrat × type | `…/{lieu}/{contrat}/{type}` |

- **Les segments sont en anglais dans les trois langues**, comme `/properties` et `/agencies` (ADR-0026). Des
  mots-clés traduits dans le chemin ne valent pas trois jeux de routes.
- **Le slug d'une ville est celui du référentiel, suffixé du slug de sa région quand il n'est pas unique au pays**
  (`velingara-kolda`). Mesuré le 2026-11-28 sur `database/data/geo/regions/*.json` : 3 homonymes sur 501 villes
  (Dinguiraye, Missirah, Vélingara). Le slug d'un quartier est unique dans sa ville (`geo_neighborhoods_city_slug_unique`).
- **Un segment de contrat l'emporte sur un slug de quartier** : un quartier dont le slug vaudrait `rent`, `sale` ou
  `short-stay` est servi sous ce slug suffixé de `-quartier`. Le préfixe `places` sépare les lieux des fiches
  (`/properties/{slug}`) : aucune collision possible avec un slug de bien.
- **Un quartier fusionné** (ADR-0062 §5) redirige en 301 vers sa cible ; un quartier refusé ou en attente n'a pas de page.
- **`/properties` reste la recherche libre.** Les anciennes URL de lieu (`/properties?city=…&location=…`,
  `?contract_type=…&type=…&city=…`) redirigent en **301** vers leur chemin quand elles n'ont pas d'autre filtre ;
  avec d'autres filtres, elles restent sur `/properties`, en `noindex`, canonique vers le chemin du lieu.
- **Une page de lieu réunit** : le texte relu du lieu (§ 5), sa photo (ADR-0109), les compteurs par contrat et par
  type, l'indice quand il est publié (§ 3), les annonces, les quartiers de la ville (pour une ville), les agences
  actives du lieu, et des liens vers les guides.

### 2. Ce qui s'indexe : une liste blanche et deux seuils

- **Les seules dimensions indexables** sont le lieu (ville, quartier), le contrat et le type regroupé :

  | Contrat (segment) | Biens |
  |---|---|
  | `rent` | location, période mensuelle, annuelle ou absente |
  | `short-stay` | location, période journalière ou hebdomadaire |
  | `sale` | vente |

  | Type regroupé (segment) | `PropertyType` |
  |---|---|
  | `apartment` | `apartment`, `studio` |
  | `room` | `room` |
  | `house` | `house`, `villa` |
  | `land` | `land` |
  | `commercial` | `office`, `shop` |

  Les autres types (`warehouse`, `factory`, `farm`, `hotel`, `resort`, `garage`, `parking`, `other`) se cherchent sur
  `/properties` et ne s'indexent pas. **Rien d'autre ne s'indexe** : ni prix, ni chambres, ni tri, ni équipement.
- **Une page de lieu s'indexe si elle a un texte relu publié OU au moins 3 annonces en ligne.**
- **Une page lieu × contrat (× type) s'indexe à partir de 5 annonces en ligne.**
- En dessous : `noindex, follow`, absente du sitemap. Un lieu sans annonce ni texte rend la page quand même (un
  visiteur peut y arriver par un lien) — c'est l'index, pas le visiteur, qu'on prive d'une page mince.

*Pourquoi un texte relu suffit à indexer une page de quartier sans stock* : au lancement il n'y a aucune annonce ; un
guide de quartier écrit et signé est une page utile, ce que n'est pas une liste vide. Ce qui ferait une
« doorway page » au sens de Google, c'est le gabarit sans texte multiplié par 800 quartiers — que le seuil interdit.

### 3. L'indice Takussan des prix

- **Il mesure des prix DEMANDÉS**, jamais des prix de transaction, et la page le dit.
- **La statistique est la médiane**, avec le premier et le troisième quartile ; les valeurs hors de
  `[Q1 − 1,5 × IQR ; Q3 + 1,5 × IQR]` sont écartées avant le calcul.
- **Les cases** : location (`rent` seulement — la courte durée est exclue) en **loyer mensuel** (un loyer annuel est
  divisé par 12), par type regroupé et par nombre de chambres (1, 2, 3, 4 et plus ; sans objet pour `room` et
  `commercial`) ; vente en **prix au m²** (biens dont la surface est renseignée), par type regroupé. Un bien dans une
  autre devise que le XOF est exclu.
- **La fenêtre** : les annonces en ligne à un moment quelconque des **90 jours** qui précèdent la fin du mois, à leur
  dernier prix de la fenêtre.
- **Le seuil** : **10 annonces par case**. En dessous, la case n'est pas publiée au quartier ; la ville publie la
  sienne si elle atteint le seuil.
- **Un instantané par mois**, figé dans une table (`market_index_snapshots`), sur le patron d'ADR-0057 : l'historique
  est la suite des instantanés, jamais un recalcul. Un instantané publié ne se réécrit pas ; une correction de méthode
  crée une nouvelle version de méthode, nommée sur la page.
- **La méthode est publique** (une page), et les données sont publiées sous **licence CC BY 4.0** (attribution :
  « Indice Takussan »), téléchargeables en CSV. C'est la licence qui fait citer l'indice par la presse et les IA.
- **Le Radar n'y entre pas** : ADR-0077 garde ses annonces hors du public, et les compteurs de marché tirés du Radar
  (TCK-2434) attendent un avis juridique. L'indice ne compte **que les annonces publiées sur Takussan**.
  *Précisé le 2026-11-29 (Q17 (a) du porteur)* : un bien **publié sur Takussan pour un annonceur du Radar**, avec son
  accord, compte comme toute annonce publiée ; aucune table `radar_*` n'est lue. Une révocation efface sa publication :
  il sort des mois non encore figés, jamais d'un mois figé.
- **Reconstitution de la fenêtre** (relevé de TCK-3031) : la base ne garde pas les périodes de mise en ligne. Un bien
  compte s'il a été publié avant la fin du mois et s'il est en ligne, ou sorti du public après le début de la fenêtre
  (`left_public_at`) ; son prix est celui en vigueur au plus tôt de la fin de fenêtre et de sa sortie
  (`PropertyPriceHistory`). Limites acceptées, écrites dans le service : un bien dépublié, privé ou archivé perd
  `published_at` et sort de l'indice ; seule la dernière sortie est datée.

### 4. Les robots

- **Tous les robots sont admis**, ceux de recherche (OAI-SearchBot, ChatGPT-User, Claude-SearchBot, Claude-User,
  PerplexityBot, Applebot) comme ceux d'entraînement (GPTBot, ClaudeBot, Google-Extended, Applebot-Extended, CCBot).
  Pour un nouvel entrant, être connu des modèles vaut plus que protéger des annonces déjà publiques. Le `robots.txt`
  les nomme explicitement, pour que la décision se lise.
- **Un `llms.txt`** minimal décrit le site et pointe vers les guides, la méthode de l'indice et le sitemap. Aucun moteur
  ne s'en sert de façon établie ; il coûte une page.
- **IndexNow** est notifié à chaque changement public d'un bien, par le job de revalidation signé d'ADR-0052, et à
  chaque publication d'un texte de lieu ou d'un instantané de l'indice. La clé est servie sur `/indexnow-key.txt`, désignée par
  `keyLocation` (une route dynamique à la racine entrerait en conflit avec `[locale]`) ; seule l'origine
  `https://www.takussan.com` notifie.
- **Un bien sorti du public** (loué, vendu, retiré) garde sa page « plus disponible » en `noindex, follow` pendant
  **30 jours** à compter de sa sortie, puis répond **410**, toujours avec les biens similaires dans le corps. Cela
  modifie le comportement livré par TCK-598 (200 sans fin), que Google risque de classer en « soft 404 ».
- **Une adresse qui change redirige de façon permanente** (308 par `permanentRedirect`, comme la fiche d'agent de
  TCK-2519 ; Google traite 301 et 308 de même) : ancien slug d'agence (TCK-1004 permet de l'éditer une fois ;
  `agencies.former_slugs`), de quartier fusionné. Le slug d'un bien ne change jamais (mesuré par TCK-3022).

### 5. Le contenu éditorial

- **Il est rédigé par l'IA, relu et signé par une personne**, nommée sur la page (`author`, `reviewedBy` en
  JSON-LD), avec sa date de mise à jour. Un texte non relu n'est pas publié. C'est la ligne qui sépare une page utile
  du « scaled content abuse ».
- **Les guides sont des fichiers MDX versionnés dans le dépôt** (`takussan-web/content/guides/{langue}/…`), relus par
  PR. Une douzaine de pages ne justifie pas un back-office.
- **Les textes de lieu sont en base** (`place_texts`), édités dans la console super-admin à côté de la photo du
  quartier (ADR-0109) : ils sont des centaines et suivent le référentiel et ses fusions.
- **Publier signe la version lue** (relevé de TCK-3027) : la publication nomme la version relue et est refusée si le
  texte a changé depuis ; **toute réécriture d'un texte publié** (enregistrer, rédiger un brouillon) le repasse en
  brouillon et le retire du site jusqu'à la relecture suivante — une phrase neuve n'est jamais servie sous la signature
  d'une relecture antérieure.
- **Les guides juridiques sont rédigés d'après la loi sénégalaise**, comme les pages légales, sans marqueur « à relire ».
- **Pas de version wolof des pages éditoriales neuves tant que le wolof est en pause** (décision du 2026-10-16) :
  `/wo/guides/…` redirige en 302 vers `/fr/guides/…`, et leur `hreflang` ne nomme que `fr`, `en` et `x-default`. Une
  page de lieu garde ses trois langues (son interface est traduite), et son texte s'affiche en français sous `/wo`,
  sans `hreflang="wo"` pour le seul bloc de texte. Rouvrir le wolof est un arbitrage séparé.

### 6. La mesure

- **Search Console et Bing Webmaster Tools**, propriétés de domaine vérifiées par DNS (actions de déploiement).
- **Umami, auto-hébergé sur Dokploy, sans cookie**, pour l'audience du site public — jamais sur `/app` ni la console.
  La politique de confidentialité est mise à jour dans la même livraison (un texte juridique ne promet que ce que le
  code fait), **et la version des documents avance** avec elle (`VERSION_DOCUMENTS`, `TERMS_VERSION` : 2026-11-28,
  décision du porteur du 2026-11-29, Q18) — un texte changé sous une version inchangée ferait mentir la preuve de
  consentement.
- **Les Core Web Vitals des vrais visiteurs** (LCP, INP, CLS) sont envoyés à l'API par un point d'entrée public
  limité, sans identifiant de visiteur, agrégés par gabarit de page, et lisibles par la console.

### 7. Le hors-site

- La part de code (un champ « profil Google » sur la fiche d'agence, émis en `sameAs`) est dans le chantier.
- Les comptes de Takussan (TikTok, Instagram, Facebook) entrent en `sameAs` par **configuration**, jamais en dur :
  leurs adresses seront fournies avant la production (dette D-74).
- Le profil Google Business de Takussan déclare une **zone de service** (Dakar et Petite-Côte), sans adresse affichée.
- La part humaine (profil Google Business, Search Console, Bing, presse autour de l'indice, annuaires locaux) passe
  par des fichiers `docs/deploiement/actions/` (ADR-0127).

### 8. L'objectif

À **J+90 après la mise en ligne** : 90 % des URL du sitemap indexées ; le top 10 sur un panier d'une trentaine de
requêtes (§ Annexe) ; au moins une citation de l'indice par un média ou un moteur d'IA. Le panier est révisé à J+30 sur
les impressions réelles de Search Console.

## Conséquences

- **Positives** : des pages indexables dès le lancement sans aucune annonce (les guides, les textes de lieu relus) ;
  une donnée que personne d'autre ne publie (l'indice) ; une canonique de lieu stable (le slug du référentiel au lieu
  du nom libre) ; une mesure, qui manque entièrement aujourd'hui.
- **Ce que ça coûte** : un gabarit de page neuf (lieu), un dossier de contenu (guides), deux tables
  (`place_texts`, `market_index_snapshots`) et une troisième pour les Core Web Vitals, un service Umami à exploiter,
  une relecture humaine de chaque texte.
- **Ce que ça interdit** : indexer une combinaison de filtres hors de la liste blanche ; publier un texte non relu ;
  publier une case de l'indice sous 10 annonces ; mettre un compte social en dur dans le code.
- **Le risque** : l'indice ne publie rien tant que le stock ne remplit pas ses cases. Au lancement, il n'aura
  probablement **aucune case publiable** ; la page de méthode et la page de l'indice le disent (« publication à
  partir de 10 annonces par case ») plutôt que d'afficher un chiffre mince.

## Application

| Lot | Tickets | Contenu |
|---|---|---|
| 1 — Socle | TCK-3019 à TCK-3023 | cache et LCP ; JSON-LD ; sitemap, robots, `llms.txt`, IndexNow ; 410 et redirections ; images de partage |
| 2 — Mesure | TCK-3024, TCK-3025 | Umami et confidentialité ; Core Web Vitals |
| 3 — Maquettes | (session) | pages de lieu, guide, indice — statiques, gardées en local ; **retenues le 2026-11-29** : quartier A (le guide d'abord), ville A (quartiers en tuiles), guide A (colonne de lecture, encadrés « À vérifier » en cases de C), indice A (le tableau, avec « Citer ce chiffre » de D) |
| 4 — Lieux | TCK-3026 à TCK-3028 | API des lieux et textes ; console ; pages `/places` |
| 5 — Guides | TCK-3029, TCK-3030 | gabarit MDX ; les douze guides |
| 6 — Indice | TCK-3031, TCK-3032 | calcul et API ; pages de l'indice et de la méthode |
| Hors-site | TCK-3033 | profil Google d'agence ; actions de déploiement |

Les gardes existantes (`sitemap-couverture`, `canonique-de-chaque-page`, `noindex-des-passages-interdits`) s'étendent
aux nouvelles pages ; aucune page publique neuve ne se livre sans sa canonique, sa présence ou son absence motivée au
sitemap, et son JSON-LD.

## Annexe — le panier de requêtes de départ

- **Location** : appartement à louer + Dakar, Almadies, Mermoz, Ouakam, Point E, Sacré-Cœur, Ngor, Plateau ; studio
  à louer Dakar ; chambre à louer Dakar ; location meublée Dakar.
- **Vente** : maison à vendre Dakar ; villa à vendre Saly ; terrain à vendre + Dakar, Saly, Somone, Diamniadio,
  Thiès ; appartement à vendre Dakar.
- **Prix** : prix loyer Dakar par quartier ; prix du m² à Dakar ; prix terrain Saly.
- **Confiance** : vérifier titre foncier Sénégal ; acheter terrain Sénégal diaspora ; frais de notaire Sénégal ;
  arnaque location Dakar ; bail d'habitation Sénégal préavis.
- **Anglais** : apartment for rent Dakar ; buy land Senegal.

## Amendement du 2026-12-23 — l'indice : trois annonceurs par case, rattrapage de trois jours, quartier fusionné

Décision de la session, sur délégation du porteur du 2026-12-23, sur les pistes P266.01, P266.02, P266.03, P266.05 et
P266.08. Amende le § 3.

1. **Version 2 de la méthode**, pour les mois figés ensuite ; aucun mois figé n'est recalculé :
   - une case demande dix annonces **et trois annonceurs distincts** (l'agence, sinon l'auteur) ; un doublon confirmé
     compte une fois ;
   - un bien dont le contrat ou la période de loyer a changé à partir de l'instant de référence est écarté du mois.
2. **Le mois se fige du 1ᵉʳ au 3**, au premier passage qui aboutit. Au-delà, l'échantillon n'est plus celui du mois : figer
   à la main demande une option explicite.
3. **Une case publiée reste dans le CSV et l'historique après la fusion de son quartier**, sous l'ancien nom, en série à
   part, jamais additionnée à celle de la cible. Les pages, elles, ne montrent pas un quartier fusionné.
4. **Correction** : un bien passé en privé garde `published_at` et reste compté ; seuls dépublier et archiver l'effacent.

## Amendement du 2026-12-24 — un guide non relu ne se dit pas relu (§ 5)

*Décisions du porteur du 2026-12-24 (« ok »), piste P280.03.*

Le § 5 écrivait qu'un texte non relu n'est pas publié. Les douze guides restent en ligne, mais **aucune page n'affirme une relecture
qui n'a pas eu lieu** : la signature et `lastReviewed` dépendent d'une date de relecture, `reviewedOn`, vide aujourd'hui. Un texte
modifié après cette date la perd. La relecture du porteur est une
[action de déploiement](../deploiement/actions/2026-12-24-relecture-des-guides.md).
