---
id: TCK-720
title: "Réglages de déploiement que les agents ne peuvent pas faire : jeton des accusés SMS, délai du worker, image de l'API et next/image"
status: todo
phase: P2
family: technique
estimate: S
wave: null
created: 2026-10-16
updated: 2026-12-27
depends_on: []
blocks: []
spec_refs:
  features:
    - docs/features.md#29-administration--configuration
    - docs/features.md#23-notifications
    - docs/features.md#27-médias--fichiers
  models: []
tags: [infra, dokploy, deploy, sms, media, porteur, pistes]
---

## Objectif utilisateur

Que le porteur trouve au même endroit les réglages de déploiement qui restent après la validation
des pistes du 2026-10-16, puis de celles du 2026-10-17. Les agents n'ont pas le droit d'y toucher (`deploy/`, Dokploy, image),
et sans ces réglages les correctifs du code ne suffisent pas.

## Contrat de données

Aucun endpoint ni modèle. Les clés d'environnement et leur emplacement sont décrits dans
[`docs/infra/hebergement.md`](../../../infra/hebergement.md), et les drivers déclarés dans
[`docs/infra/prod-drivers.json`](../../../infra/prod-drivers.json).

Sources : pistes P27.01, P27.04, P05.09, P10.10, puis P36.04 et P37.03 (2026-10-17), et P65.01 (2026-10-20), de
[`docs/plans/2026-10-15-pistes-d-amelioration.md`](../../../plans/2026-10-15-pistes-d-amelioration.md),
où chaque constat est sourcé et daté.

## Contraintes strictes (métier)

- Aucun secret dans le dépôt, ni dans un journal, ni dans une commande où le shell le développe.
  Les valeurs se posent dans Dokploy ; le dépôt ne porte que les clés.
- Le délai du worker se règle **après** le budget de la chaîne SMS posé en code (P27.04, validé
  pour l'implémenteur) et **au-dessus** de lui : un worker plus court que la chaîne tue le job et
  le rejoue, et un fournisseur qui a déjà accepté renvoie le SMS.

## Delta à produire

- [ ] **P27.01** — poser `SMS_WEBHOOK_URL_TOKEN` (valeur aléatoire, par environnement) dans
  Dokploy, puis vérifier qu'un SMS lié à une notification part par LAfricaMobile avec son
  `ret_url`. Le code envoie déjà sans accusé quand la clé manque, une fois la piste faite par
  l'implémenteur.
- [x] **P27.04** — `deploy/takussan/compose.api.yml` : `--timeout` explicite sur `queue:work`,
  supérieur au budget de la chaîne et au `$timeout` des notifications SMS ; vérifier que
  `retry_after` de la connexion `database` reste au-dessus (voir aussi P05.06, déjà noté hors
  agents avec le `stop_grace_period`).
  *2026-12-27 : `--timeout=60` sur `worker`, entre les 50 s d'une notification SMS et les 90 s de reprise ;
  `check-queues.mjs` le garde. AC2 attend la relecture sur la préproduction, après promotion.*
- *2026-10-25 : la ligne **P05.09** (`CACHE_PREFIX` par environnement) est retirée. La piste est
  `caduc`, car depuis TCK-880 chaque environnement a son Redis (ADR-0069 § 4). Le préfixe ne
  protège donc plus rien.*
- [x] **P10.10** — image de l'API : installer `jpegoptim`, `pngquant`, `optipng`, `gifsicle`,
  `cwebp` et `avifenc` dans `takussan-api/Dockerfile`, **ou** retirer le bloc d'optimiseurs de
  `config/media-library.php` et son commentaire `--strip-all`, qui laisse croire que l'EXIF est
  retiré. Choix à faire.
  *2026-10-25 : choix du porteur, `jpegoptim` seul, installé par TCK-2355 ; le commentaire dit
  désormais ce qui tourne (les conversions seules, jamais l'original).*
- [x] **P10.10** — `takussan-web/next.config.ts` : `dangerouslyAllowSVG` et
  `dangerouslyAllowLocalIP` limités au développement (ou une `contentSecurityPolicy` si le SVG
  distant doit rester), et le commentaire de `deviceSizes` corrigé (`full` à 1600 px, pas
  `preview` à 800 px).
- *2026-10-25 : la ligne **P10.10** sur l'avatar est retirée. L'avatar est déjà servi en
  `thumbnail` 150 px (`User::avatarUrl()`, TCK-762, P10.05).*
- [x] **P65.01** — mesurer dans l'image de l'API le sens de `max_execution_time = 60` sous
  FrankenPHP (`php -d max_execution_time=1 -r 'sleep(3);'`, puis une requête de plus de 60 s derrière
  `php_server`) et l'inscrire dans `deploy/takussan/smoke-api.sh image` ; et y corriger, dans
  `docs/infra/hebergement.md`, l'équivalence avec nginx selon la mesure.
  *2026-10-25 : fait par TCK-2355. PHP est ZTS dans l'image, et `max_execution_time` y borne le
  temps d'horloge : derrière `php_server`, `sleep(5)` sous une borne de 2 s rend `500` à 2,0 s. La
  décision du porteur ne retient pas `num_threads` ni `max_wait_time`.*
- [ ] **P65.01** (reste) — relever les délais de Traefik et de Cloudflare, sur le serveur, dans
  `docs/infra/hebergement.md`.
- [ ] **P36.04** — piste faite en session par TCK-943 (un jeton d'URL par fournisseur, repli sur
  `SMS_WEBHOOK_URL_TOKEN`) : poser les trois jetons `SMS_ORANGE_WEBHOOK_URL_TOKEN`,
  `SMS_MTARGET_WEBHOOK_URL_TOKEN` et `SMS_LAM_WEBHOOK_URL_TOKEN`, un par environnement, dans Dokploy, puis reporter l'URL de chacun dans le tableau de bord de son fournisseur. Le jeton
  de LAfricaMobile ne doit plus ouvrir la route d'Orange.
  *2026-10-18 : les trois jetons posés en préproduction (`takussan-api-preview`, 40 caractères
  aléatoires chacun, relus dans Dokploy puis dans le conteneur redéployé ; copies dans le fichier
  de secrets du porteur, `PREVIEW_*`). Le code déployé (`preview` = `6bd4778db`) ne les lit pas
  encore : TCK-943 est sur `pre-dev`, ils prennent effet à la promotion suivante. Restent : la
  promotion, le report de chaque URL chez son fournisseur, AC6.*
  *2026-10-19 : promu (`preview` = `90c77243a`, déploiement vert). AC6 mesuré en préproduction,
  sur un accusé non terminal (`DeliveredToNetwork`, accepté sans rien écrire) : route d'Orange +
  jeton d'Orange → `200` ; + jeton de LAfricaMobile → `404` ; + jeton de MTarget → `404` ; + jeton
  faux → `404`. Reste : le report de l'URL chez Orange et MTarget (LAfricaMobile reçoit la sienne
  avec chaque SMS, dans `ret_url`).*
- [ ] **P36.05** — fait par TCK-944 : poser `WHATSAPP_WEBHOOK_VERIFY_TOKEN` dans Dokploy, de même
  valeur que le *Verify token* de l'application Meta, puis enregistrer le webhook chez Meta : la
  vérification `GET` doit rendre le défi.
  *2026-10-18 : `WHATSAPP_WEBHOOK_VERIFY_TOKEN` posée en préproduction, avec
  `WHATSAPP_WEBHOOK_URL_TOKEN`, absente jusque-là, sans laquelle la route rend 404 (deux valeurs de
  40 caractères, relues dans le conteneur ; copies `PREVIEW_*` dans le fichier de secrets du
  porteur). Le code déployé lit déjà le jeton d'URL ; la route `GET` de vérification rend 405 tant
  que TCK-944 n'est pas promu. Restent : la promotion, puis l'enregistrement du webhook chez Meta
  avec ces deux valeurs.*
  *2026-10-19 : promu. Mesuré en préproduction : `GET` avec le bon jeton de vérification → `200`
  et le défi rendu tel quel ; jeton de vérification faux → `403` ; jeton d'URL faux → `404`.
  Reste : l'enregistrement du webhook chez Meta.*
- [ ] **P37.03** — préproduction : poser `API_INTERNAL_URL` sur `takussan-web-preview`, après la
  mesure de D-71 (l'alias `api` doit être unique sur `dokploy-network` ; sinon le nom du
  conteneur) et le relevé d'ADR-0052 § 6 avant et après. Sans elle, les trois formulaires anonymes
  envoyés par action serveur (visite, contact d'un bien, contact d'un agent) partagent un seul seau
  de débit pour tout le site.
  *2026-10-18 : `API_INTERNAL_URL` posée par le porteur, le front redéployé en session et mesuré
  (le conteneur la lit, `/up` → `200` par `http://takussan-api-preview:8080`). Le relevé « avant »
  n'a pas été fait. Restent `VISITOR_IP_TRUSTED_HOPS=2` et le relevé « après », depuis deux
  réseaux, à faire avec la session.*
  *2026-10-18, plus tard : `VISITOR_IP_TRUSTED_HOPS=2` posée sur `takussan-web-preview` et lue par
  le conteneur redéployé, après le relevé d'ADR-0052 § 6 le 2026-10-18, depuis le poste du porteur (un réseau), 66 s entre deux expériences : avec `h = 1`, 3 rendus de `/fr/properties` → 0 pour l'IP du poste, l'IP forgée et celle du VPS (l'API comptait le nœud Cloudflare) ; avec `h = 2`, 3 rendus → 3 pour l'IP du poste, 2 rendus portant `X-Forwarded-For: 203.0.113.7` → 2 pour l'IP du poste et 0 pour l'IP forgée, 0 pour le VPS ; témoin, 2 appels directs de l'API → 2 dans les deux états. `h = 2` est confirmé. Reste : le même relevé
  depuis un second réseau (téléphone en 4G), qui ne peut pas se faire depuis le poste.*
- [ ] Mettre chaque piste à `fait · TCK-720` dans le fichier de pistes une fois sa part faite.

## Critères d'acceptation

- [ ] AC1 — en préproduction, un SMS lié à une notification passe par LAfricaMobile sans
  `driver_exception_UrlGenerationException` dans `sms_attempts`.
- [ ] AC2 — la commande `queue:work` servie en préproduction porte un `--timeout` supérieur au
  budget de la chaîne SMS, relu dans la Compose déployée et pas seulement dans le dépôt.
- [x] AC3 — sans objet depuis le 2026-10-25 : chaque environnement a son Redis (TCK-880,
  ADR-0069 § 4), et P05.09 est `caduc`.
- [ ] AC4 — une image téléversée en préproduction est optimisée (binaire présent dans l'image,
  `which jpegoptim` dans le conteneur), ou le bloc d'optimiseurs n'existe plus. *2026-10-25 :
  vérifié dans l'image locale par `smoke-api.sh image` (TCK-2355) ; reste le conteneur de la
  préproduction, après promotion.*
- [x] AC5 — `next build` en mode production ne déclare plus `dangerouslyAllowSVG` ni
  `dangerouslyAllowLocalIP` sans `contentSecurityPolicy`. *2026-10-25, TCK-2355 : les deux valent
  `NODE_ENV !== 'production'`, gardé par `next-config.images-dangerously.test.ts`.*
- [x] AC6 — en préproduction, un accusé posté sur la route d'Orange avec le jeton de LAfricaMobile
  est refusé, et le jeton d'Orange l'ouvre.
- [ ] AC7 — en préproduction, `API_INTERNAL_URL` est présente dans `takussan-web-preview`
  (commande de D-71, qui n'imprime que des noms), et six demandes de contact anonymes venues de
  deux visiteurs différents en dix minutes ne se refusent pas l'une l'autre.

## Hors périmètre

- Le code des pistes P27.01 et P27.04 (envoi sans `ret_url`, budget de la chaîne, `$timeout`) :
  validé pour l'implémenteur des pistes.
- La mise en ligne de la production (phase F, TCK-517).
- Le `stop_grace_period` et `DB_QUEUE_RETRY_AFTER` (P05.06), déjà notés hors agents.

## Notes d'implémentation

_(à remplir par implementing-specs)_
