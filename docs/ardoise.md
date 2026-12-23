# L'ardoise — inventaire des manquements

> **Mesuré le 2026-08-12**, à la reprise du développement, par un audit parallèle de sept axes
> (architecture back, architecture front, véracité du backlog, décisions non écrites, environnement
> de développement, fraîcheur documentaire, tests & CI) suivi d'une passe de vérification
> adversariale sur les constats les plus structurants.
>
> **Chaque entrée porte sa preuve.** Un inventaire de dettes se re-mesure avant d'être utilisé,
> jamais lu : les chiffres ci-dessous datent du 2026-08-12 et vieillissent à partir de là.
>
> **Ce document n'est pas un backlog.** Il nomme ce qui est faux ou absent aujourd'hui. Ce qui mérite
> d'être fait devient un ticket dans `docs/backlog/`, et l'entrée d'ardoise se ferme en le citant.

## Comment lire

| Marque | Sens |
|---|---|
| 🔴 **P0** | Casse la production, ou peut la casser au prochain déploiement. |
| 🟠 **P1** | Fait perdre du temps ou induit en erreur à chaque reprise du projet. |
| 🟡 **P2** | Incohérence réelle, coût diffus, pas de sinistre immédiat. |
| ✅ | Soldé pendant le chantier de reprise du 2026-08-12. |

---

## 🔴 Production — ce qui est cassé ou dangereux maintenant

**D-01 à D-04 ne se voient pas depuis le code.** Aucun test, aucun lint, aucune lecture de `app/` ne
peut les trouver : ils vivent dans l'écart entre ce que le dépôt déclare et ce que la machine fait.

**D-49 à D-52, ajoutés le 2026-08-15, sont l'exact inverse** : ils étaient dans `app/`, lisibles,
depuis des mois — et personne ne les avait vus parce qu'aucun test ne passait par là. Ils ont tous
les quatre été trouvés **en écrivant les tests de [TCK-285](backlog/tickets/done/TCK-285-couverture-tests-services-policies.md)**,
pas en les lisant. *Un chemin que rien n'exécute n'est pas du code peu testé : c'est du code dont
personne ne sait s'il marche.*

### D-01 — `composer.lock` ininstallable sur le PHP documenté ✅ *soldé côté dépôt le 2026-08-12*

> **Soldé côté dépôt** : `composer.json` déclare `"php": "^8.4"` et fige la résolution par
> `config.platform.php = 8.4.1`, pour que `composer` refuse lui-même l'écart au lieu qu'on le
> découvre au déploiement. Le guide de déploiement passe en `php8.4-*` et porte un encadré de
> migration.
>
> **✅ LE SERVEUR EST DÉJÀ EN 8.4 — correction du 2026-08-12, après mesure.** Une première
> rédaction de cette entrée annonçait une migration serveur à faire. C'était faux, et voici la
> preuve : le déploiement de **preview du 2026-06-20 a RÉUSSI**, `deploy.sh:134` lance
> `composer install --no-dev`, et le `composer.lock` de `origin/preview` à cette date exigeait
> **déjà** `php >=8.4.1` sur 17 paquets `symfony/*`. Un `composer install` ne peut pas réussir sur
> une version que le lock exclut.
>
> Preview et production **partagent le même serveur** (`178.18.247.62` pour les deux domaines).
> Il n'y a donc rien à migrer : **seule la documentation était en retard**, et elle est corrigée.
>
> *La leçon vaut plus que le correctif : « le guide dit 8.3 » ne prouve rien de ce que la machine
> exécute. Un déploiement réussi, lui, prouve une borne inférieure.*


`composer.json` annonce `"php": "^8.3"`. Le guide de déploiement prescrit
`apt install -y php8.3-fpm php8.3-mysql …`. Mais **19 paquets verrouillés exigent PHP ≥ 8.4** :
17 `symfony/*` en `php >=8.4.1` (`console`, `http-foundation`, `http-kernel`, `routing`, `mailer`,
`translation`, `var-dumper`…), plus `lcobucci/clock` (`~8.4.0 || ~8.5.0`) et
`spatie/laravel-activitylog` (`^8.4`).

Il n'y a **aucun `config.platform`** dans `composer.json` pour figer la cible. Un
`composer install --no-dev` sur un serveur en PHP 8.3 échoue.

> **Le piège est dans l'asymétrie** : la CI tourne sur PHP **8.4** (`shivammathur/setup-php` avec
> `php-version: '8.4'`), donc rien n'a jamais signalé l'écart. La machine qui valide et la machine qui
> sert ne parlent pas la même version, et c'est la seconde qui casse.

**Preuve** : `composer.json` ligne `"php": "^8.3"` · parsing de `composer.lock` → 19 paquets dont la
contrainte exclut 8.3 · `.github/workflows/api-ci.yml` → `php-version: '8.4'` ·
`docs/infra/deploy-preview.html` → `apt install -y php8.3-fpm`.

**Trancher** : soit la production passe en 8.4 et `composer.json` + le guide le disent, soit on
rétrograde les paquets. Dans les deux cas, poser un `config.platform.php` pour que `composer` refuse
lui-même l'écart au lieu de le découvrir au déploiement.

### D-02 — Le worker de production ne consommait qu'une file sur quatre ✅ *soldé le 2026-08-12*

> **Soldé** : `scripts/server-setup.sh` pose désormais
> `--queue=notifications-urgent,default,media,reconciliation` (l'ordre est la priorité).
>
> **Et la garde existe** : `scripts/check-queues.mjs` compare les `onQueue()` du code à la
> commande de production, et tourne dans `repo-ci.yml`. Prouvée par mutation, y compris sur le
> cas réaliste — « on ajoute une file nommée et on oublie de l'inscrire dans l'unité ».
>
> **⚠️ RESTE À FAIRE SUR LE SERVEUR** : rejouer `sudo bash scripts/server-setup.sh` pour réécrire
> l'unité systemd, puis `sudo systemctl restart takussan-queue`. Les jobs déjà empilés dans la
> table `jobs` seront alors consommés — vérifier leur volume avant, ils datent de mai.


`scripts/server-setup.sh:375` :

```
ExecStart=/usr/bin/php artisan queue:work --sleep=3 --tries=3 --max-time=3600
```

**Aucun `--queue`.** Le worker ne consomme donc que la file `default`. Or le code pousse
explicitement sur trois files nommées : `onQueue('media')` (2 sites), `onQueue('reconciliation')`
(2 sites), `onQueue('notifications-urgent')` (1 site).

Ces jobs sont écrits en base et **ne sont jamais consommés**. Ils ne produisent ni erreur, ni
timeout, ni alerte : la ligne s'empile dans `jobs`, l'API a répondu 200, et l'effet attendu
n'arrive simplement jamais. *Une file sans consommateur est le défaut le plus silencieux qui soit.*

**Preuve** : `scripts/server-setup.sh:375` · `grep -rn "onQueue(" takussan-api/app/` → 5 sites sur
3 files nommées.

**Correctif** : `--queue=notifications-urgent,default,media,reconciliation` (l'ordre est la priorité).

### D-03 — La liste d'extensions PHP du guide était incomplète ✅ *soldé le 2026-08-12*

> **Soldé** : la ligne `apt install` du guide porte désormais `php8.4-intl`, `php8.4-gd`,
> `php8.4-bcmath` et `php8.4-redis`, et `docs/configuration.md` §5.1 a été réécrite — Meilisearch
> y était classé « optionnel » alors qu'il est obligatoire, et Redis obligatoire alors qu'il est
> optionnel. Les deux étaient exactement inversés.


Le guide prescrit `php8.3-fpm php8.3-mysql php8.3-mbstring php8.3-xml php8.3-curl php8.3-zip`.
Manquent : **`intl`** (requis par `filament/support`), **`gd`** (`phpspreadsheet`, et les watermarks
`intervention/image`), **`bcmath`** (`moneyphp/money`), **`redis`** (`phpredis`, si `CACHE_STORE=redis`).

Une extension manquante ne dégrade pas une fonction : elle **empêche l'application entière de
démarrer**. Sur une installation neuve suivie à la lettre, l'application ne boote pas.

**Preuve** : `docs/infra/deploy-preview.html` (ligne `apt install`) confrontée aux `require` de
`composer.lock`.

### D-04 — La production de l'API n'a jamais SERVI — et depuis le 2026-08-15 ce n'est plus faute d'avoir essayé 🔴 → [TCK-288](backlog/tickets/todo/TCK-288-chaine-de-deploiement-master-fige.md) · [TCK-332](backlog/tickets/obsolete/TCK-332-front-public-appelle-une-api-absente.md)

> ## 2026-09-13 — [ADR-0028](adr/0028-auto-hebergement-conteneurise-sur-le-vps.md) REMPLACE LA CHAÎNE QUE CETTE ENTRÉE DÉCRIT
>
> `deploy.yml`, `deploy-preview.yml`, `scripts/deploy.sh` et `scripts/server-setup.sh` sont
> retirés. Le serveur est réinstallé ; l'API tourne dans une image (`takussan-api/Dockerfile`)
> déployée par Dokploy, construite et **prouvée** par `.github/workflows/images.yml`, qui n'est
> vert que lorsque l'URL publique rend le commit poussé dans `X-Build-Sha`. Le compte MySQL
> `takussan_pro` et son `.env` disparaissent avec la machine.
>
> **Ce n'est toujours pas une résolution.** L'API de production n'a jamais servi, et ne servira
> qu'en phase F du plan d'ADR-0028 — une décision qui appartient à une personne. D-04 se ferme le
> jour où `https://api.takussan.com/up` rend 200 **et** le commit attendu dans `X-Build-Sha`,
> relevé et daté ici. Les cartouches qui suivent décrivent une machine qui n'existe plus.

> ## ⚠️ RE-MESURÉE LE 2026-08-20 — LE DIAGNOSTIC A CHANGÉ UNE SECONDE FOIS
>
> **Tout le corps de cette entrée date du 2026-08-12 et six de ses affirmations ne tiennent plus.**
> Il est conservé sous ce cartouche — pas récrit — parce que l'écart entre les deux dates *est* la
> leçon : cette entrée avait DÉJÀ été corrigée une fois pour avoir déduit l'état du serveur de la
> configuration, et sa correction a vieilli de la même manière, en devenant une liste de chiffres
> sans date qu'on a recopiés.
>
> | Écrit le 2026-08-12 | Mesuré le 2026-08-20 |
> |---|---|
> | « `deploy.yml` n'a **jamais** tourné » | **il a tourné DEUX FOIS**, le 2026-08-15, et les deux ont **échoué** |
> | « `deploy.yml` n'existe pas sur `master` » | `git cat-file -e origin/master:.github/workflows/deploy.yml` → **présent** |
> | « `master` figé au 2026-05-18 » | **`fefe2c87`, 2026-08-15 14:56:07 +0000** (*Merge pull request #151 from thiambara/dev*) |
> | « 31 commits derrière `dev` » | `git rev-list --count origin/master..origin/dev` → **273** |
> | « le blocage est circulaire : la branche par défaut est `master` » | branche par défaut = **`dev`** (`gh api repos/thiambara/takussan -q .default_branch`). Le blocage est **dénoué**, et le `workflow_dispatch` du 2026-08-15 le prouve : il a démarré |
> | « une production jamais déployée, **sans utilisateur exposé** » | **il y en a un** : `www.takussan.com` → 200, public, et son bundle appelle `https://api.takussan.com` → 404 (cf. D-10, TCK-332) |
>
> **Ce qui a réellement échoué, et c'est un fait neuf.** Les deux exécutions vont jusqu'au bout de
> `composer install` sur le serveur, puis meurent sur les **identifiants de base de production** :
>
> ```
> $ gh run list --workflow=deploy.yml --limit 10
> completed  failure  Deploy Laravel API         master  workflow_dispatch  31894037166  53s  2026-08-15T15:54:29Z
> completed  failure  Merge pull request #151 …  master  push               31891294106  48s  2026-08-15T14:56:11Z
>
> $ gh run view 31891294106 --log-failed
>   In Connector.php line 67:
>     SQLSTATE[HY000] [1045] Access denied for user 'takussan_prod'@'localhost' (using password: YES)
>   ERROR: Deployment failed (exit code: 1). Rolling back...
>   Removing failed release: /var/www/takussan/releases/20260815165630
>   Rollback complete.
> ```
>
> **Le déploiement se déroule proprement en arrière** — c'est pour cela que le serveur est resté
> dans l'état où D-04 le décrivait, et c'est aussi pour cela que rien n'a signalé la tentative.
> `api.takussan.com/up` rend toujours **404** (mesuré le 2026-08-20) quand
> `preview.api.takussan.com/up` rend **200**.
>
> **Ce que cela change pour la suite.** L'obstacle n'est plus une politique de branche ni un
> blocage GitHub : ceux-là sont levés, et le `workflow_dispatch` qui a démarré le prouve. Ce qui
> arrête le déploiement est désormais **l'authentification MySQL du compte `takussan_prod` sur le
> serveur**, à l'étape `php artisan migrate --force`.
>
> ⚠ **Ce qu'on NE SAIT PAS, et qu'il ne faut pas déduire.** Le message `Access denied … (using
> password: YES)` dit qu'un mot de passe a été présenté et refusé. Il ne dit **pas** de quel côté
> est l'écart : le secret `ENV_FILE` peut porter un mot de passe périmé, ou le compte MySQL peut ne
> pas exister / ne pas être *granté* sur `localhost`, ou la base visée peut avoir changé de nom.
> **Les trois se ressemblent dans ce journal.** Trancher exige de regarder le serveur — c'est la
> première chose que TCK-288 doit faire, et c'est précisément le geste que cette entrée a déjà
> manqué deux fois. TCK-288 repart de là, et non du texte ci-dessous.
>
> ## ⚠️ 2026-08-21 — L'OBSTACLE N'EXISTE PLUS SOUS CETTE FORME
>
> **Le blocage nommé ci-dessus est `Access denied for user 'takussan_prod'` sur MySQL. Depuis
> [ADR-0020](adr/0020-postgresql-sur-tous-les-environnements.md), le dépôt ne tourne plus sur
> MySQL.**
>
> Ce n'est pas une résolution de D-04 — l'API n'a toujours jamais servi, et `api.takussan.com/up`
> rend toujours 404. C'est un changement de la QUESTION que TCK-288 doit poser. Il ne s'agit plus
> de trancher entre « secret périmé / compte absent / *grant* manquant » sur un compte MySQL que
> personne n'a réussi à joindre : il s'agit de **provisionner un PostgreSQL 17 neuf avec un compte
> qu'on crée**. Les trois hypothèses ci-dessus deviennent sans objet en même temps.
>
> *La migration a dissous cet obstacle par effet de bord, et c'est le seul bénéfice de ce chantier
> que personne n'avait demandé.*
>
> **Trois choses restent à faire côté serveur, et aucune n'est dans le dépôt** — c'est toujours
> TCK-288 : installer `postgresql-17` **et** `postgresql-17-pgvector` (sans quoi TCK-344 se ferme
> en silence), créer le rôle applicatif **SANS `CREATEDB`** (ce droit n'existe que pour la suite de
> tests), et réécrire le bloc `DB_*` de `.env.prod`, fichier hors dépôt.
>
> ⚠ Et la leçon de cette entrée s'applique à elle-même une troisième fois : **la cible PostgreSQL
> n'est pas mesurée, elle est décidée.** `docs/infra/versions.json` porte donc `non_mesure` pour la
> ligne production, et `scripts/check-db-engine.mjs` a renommé sa constante `PROD` en `CIBLE`. Y
> écrire la valeur attendue avant de l'avoir relevée serait la quatrième occurrence du même défaut.
>
> **Ce qui n'a PAS changé, et c'est le seul point qui ait tenu** : `master` reste un ancêtre strict
> de `dev` (`git rev-list --count origin/dev..origin/master` → **0**) ; un merge serait un
> *fast-forward*. Et la décision d'un premier déploiement de production reste **une action
> sortante qui appartient à une personne**.
>
> *Une mesure sans sa date devient une croyance. Toutes celles de ce cartouche portent la leur.*

<details>
<summary><strong>Corps du 2026-08-12 — conservé pour l'historique, PÉRIMÉ sur les six points ci-dessus</strong></summary>

> **DIAGNOSTIC CORRIGÉ le 2026-08-12.** L'entrée d'origine disait *« la production ne reçoit plus
> rien depuis trois mois »*, ce qui suppose qu'elle en recevait. **Elle n'en a jamais reçu.**
> Mesuré :
>
> - `gh run list` — **`deploy.yml` n'a jamais tourné, pas une seule fois**. Le seul workflow de
>   déploiement qui se soit exécuté est *Deploy Laravel API (Preview)*, cinq fois, sur `preview`.
> - `https://api.takussan.com/up` → **404**. `https://preview.api.takussan.com/up` → **200**.
> - `deploy.yml`, `deploy-preview.yml`, `deploy.sh` et `server-setup.sh` **n'existent pas sur
>   `master`** : la branche est antérieure au commit `14246ce6` qui a créé toute la chaîne.
> - `origin/dev..origin/master` = **0** — `master` n'a aucun commit propre, c'est un ancêtre strict
>   de `dev`. Un merge serait un simple *fast-forward*.
>
> **L'infrastructure est prête et attend** : DNS résolu, serveur répondant, et **les cinq secrets**
> exigés par `deploy.yml` — dont `ENV_FILE`, le `.env` de production — posés le 2026-05-19.
>
> **Et elle est BLOQUÉE, mécaniquement.** GitHub : `HTTP 404: workflow deploy.yml not found on the
> default branch`. La branche par défaut du dépôt est `master`, `deploy.yml` n'y existe pas, et
> GitHub n'expose `workflow_dispatch` que depuis la branche par défaut. Le blocage est **circulaire**
> — y pousser `deploy.yml` déclencherait le déploiement automatique, puisque son filtre `paths:`
> inclut ce fichier même. Ce qui dénoue : faire de `dev` la branche par défaut, ce qui ne déclenche
> rien et ne fait que rattraper la réalité. Séquence exacte dans TCK-288.
>
> **Résidu trouvé au passage** : `deploy-api-preprod.yml` est enregistré **actif** chez GitHub alors
> qu'il n'existe sur **aucune** branche, et ses deux seuls runs ont échoué en mai. Un workflow
> supprimé dont l'enregistrement survit — inoffensif, mais il fait croire à un pipeline de plus.
>
> Ce n'est donc pas une chaîne cassée à réparer, c'est **une première mise en production à faire**.
> Et cela change le risque : le workflow de production n'a **jamais été exercé**. Son jumeau de
> preview, oui, cinq fois — ce qui est rassurant sans être une preuve.

> **Seule dette P0 non soldée par le chantier du 2026-08-12, et c'est délibéré.** Les deux issues
> cohérentes — amener `dev` sur `master`, ou faire suivre le déclencheur à `dev` — passent par un
> **déploiement de production**. C'est une action sortante et difficilement réversible : elle
> appartient à une personne, pas à un agent. Le ticket pose l'arbitrage, ses deux branches, et son
> prérequis (la migration PHP, D-01).

`origin/master` est figé au **2026-05-18**, **31 commits derrière `dev`**. Or `deploy.yml` ne
déclenche le déploiement de production que sur un push vers `master`.

Tout le travail depuis mai — recherche Meilisearch, canal WhatsApp, refonte RBAC, profils
polymorphes, corrections de sécurité — vit sur `dev` et **n'a jamais été déployé**. Aucun document,
aucune alerte, aucun badge ne le signale ; la configuration du dépôt continue même d'annoncer
`master` comme branche principale.

**Preuve** : `git log origin/master -1` → 2026-05-18 · `git rev-list --count origin/master..dev` → 31 ·
`.github/workflows/deploy.yml` (trigger `push: branches: [master]`).

**Trancher** : soit `master` redevient la branche de production et on l'y amène, soit le déclencheur
suit `dev`. L'état actuel — une branche de production abandonnée qui reste le déclencheur — est le
seul qui ne soit défendable d'aucune façon.

</details>

### D-05 — Aucune garde MySQL, alors que les pièges sont documentés ✅ *soldé le 2026-08-12*

`CLAUDE.md` documente quatre familles de pièges « qui passent en CI mais cassent en prod » (DEFAULT
sur JSON/TEXT, `dropUnique` sous FK, nom d'index > 64 caractères, `enum()`). **Aucun job ne les
vérifiait** : la CI n'installait que `pdo_sqlite`/`sqlite3` et tournait sur `:memory:`, puis
`scripts/deploy.sh:148` lance `php artisan migrate --force` directement sur la base de production. La première
machine à exécuter ce DDL en conditions réelles était donc le serveur.

Le dépôt avait déjà payé ce défaut **deux fois**, et les correctifs sont dans son propre historique :
`c473081b` (« JSON column without DEFAULT for MySQL compat ») et `9815694f` (« name long
auto-generated index/FK to stay under MySQL 64-char limit »).

*Une famille de pièges connue, documentée, déjà rencontrée deux fois, et que rien n'attrapait : la
documentation avait remplacé la garde.*

**Soldé** : `api-ci.yml` porte un job `migrations-mysql` qui rejoue les migrations sur un service
MySQL 8.0, puis les **roule en arrière et les rejoue**. Il ne lance pas la suite de tests — c'est
le DDL qu'on éprouve.

> ⚠ **Ce job a tourné sur le mauvais moteur du 2026-06-29 au 2026-08-13** — `mariadb:11.4`, choisi
> sur la foi d'un `apt install mariadb-server` que personne n'avait exécuté. Le serveur est en
> **MySQL 8.0.46**, `utf8mb4_0900_ai_ci` (mesuré). Corrigé, et gardé par
> `scripts/check-db-engine.mjs` (D-43 ci-dessous).

> ⚠⚠ **2026-08-21 — CE JOB A CHANGÉ DE RAISON D'ÊTRE, et cette dette avec.** Le dépôt est passé à
> PostgreSQL 17 sur tous les environnements, **suite de tests comprise**
> ([ADR-0020](adr/0020-postgresql-sur-tous-les-environnements.md)).
>
> Le motif de cette dette était : *« le job de tests tourne sur SQLite, donc rien n'éprouve le DDL
> sur le moteur de production »*. **Ce motif est mort.** L'aller des migrations est désormais
> exécuté par la suite entière, à chaque exécution, sur le moteur cible — c'est-à-dire des milliers
> de fois plus souvent que ce job ne le faisait.
>
> Ce qui reste et que rien d'autre ne couvre, c'est le RETOUR. `migrations-mysql` devient donc
> `migrations-pgsql` et ne garde plus que les `down()` : **15 sur 135** au 2026-08-21, ceux
> au-dessus de la borne TCK-278. *Ne pas lire ce job comme « les `down()` sont couverts ».*
>
> Et deux des quatre familles de pièges que cette dette invoquait **n'existent plus** : `DEFAULT`
> sur `JSON`/`TEXT` est accepté par PostgreSQL, et `dropUnique` sous FK n'a plus d'objet — parce
> que PostgreSQL n'indexe pas automatiquement les clés étrangères. Ce dernier point est une
> contrepartie, pas un gain : les 177 FK du dépôt perdent l'index qu'InnoDB leur donnait
> gratuitement. La troisième famille, elle, s'est AGGRAVÉE en silence — la limite de nom passe de
> 64 à 63, et PostgreSQL tronque au lieu de refuser.

> **Il a trouvé un défaut réel à sa PREMIÈRE exécution**, et c'était exactement le piège n°2.
> `2026_06_18_000001_add_performance_indexes_to_transactional_tables` posait un index composite
> `(agency_id, status)` sur `bookings`, `leases` et `invoices`. Comme `agency_id` est le préfixe
> gauche de ce composite, InnoDB retire l'index auto qui back la FK et **le composite devient le
> seul support de la contrainte** — si bien que le `down()` se voyait refuser sa suppression :
> `SQLSTATE[HY000] 1553 — Cannot drop index 'bookings_agency_id_status_index': needed in a foreign
> key constraint`. Sur les trois tables. Corrigé selon le patron documenté (lâcher la FK, retirer
> l'index, reposer la FK à l'identique), et vérifié sur MariaDB 11.4 — puis rejoué sur MySQL 8.0
> quand le moteur du banc d'essai a été corrigé.
>
> Ce défaut était **invisible par construction** : la CI tournait sur SQLite, qui accepte tout, et
> **la suite de tests n'exécute aucun `down()`**. Le `down()` est le code le moins exécuté du dépôt,
> et le seul dont on ait besoin le jour où un déploiement tourne mal.

### D-05bis — Aucun chemin de rollback au-delà du cutover RBAC ✅ *documenté le 2026-08-12, re-documenté le 2026-10-18*

> ⚠ **Le guide qui portait cet encadré, `docs/infra/deploy-preview.html`, a été supprimé le
> 2026-09-13** (9f6f6620a, TCK-514), sans que sa consigne passe dans `hebergement.md` : pendant
> cinq semaines, « documenté » renvoyait à un fichier absent (piste P42.01). La consigne vit
> désormais dans [`hebergement.md`](infra/hebergement.md), runbook, « Avant une migration
> irréversible » (TCK-883).
>
> **Documenté** (la contrainte, elle, ne se corrige pas) : le guide de déploiement porte un
> encadré en tête de sa section Rollback. Il dit ce que le rollback ne peut PAS annuler — il
> restaure le code, jamais le schéma — et impose le dump pré-déploiement comme seule marche
> arrière réelle, **avec la vérification que le dump est relisible**. Un dump qu'on n'a jamais
> relu n'est pas une sauvegarde.


`2026_05_18_120000_drop_spatie_permission_tables` est **délibérément irréversible** : son `down()`
lève une `RuntimeException` avec le message *« Restore from a pre-cutover SQL dump if needed »*.

La décision est défendable — reconstituer des rôles historiques depuis un seeder n'aurait restauré
qu'une approximation, ce qui est pire qu'un refus (cf. [ADR-0002](adr/0002-role-est-un-profil-polymorphe.md)).
Mais sa conséquence n'était écrite nulle part : **un déploiement qui tourne mal au-delà de cette
migration n'a pas de marche arrière**, seulement une restauration de dump.

C'est une contrainte d'exploitation, pas un défaut de code. Elle doit figurer dans le runbook de
déploiement — et la procédure de dump pré-déploiement doit exister avant qu'on en ait besoin.

**Preuve** : `database/migrations/2026_05_18_120000_drop_spatie_permission_tables.php:26-32` ·
`php artisan migrate:refresh` sur MySQL → échec à cette migration.

---

### D-49 — Deux webhooks entrants sur cinq ne vérifient AUCUNE signature 🟠 *question tranchée le 2026-08-16 — les opérateurs n'en proposent pas* → [TCK-294](backlog/tickets/done/TCK-294-mtarget-api-pulling-dlr.md) · [TCK-296](backlog/tickets/done/TCK-296-cles-env-gardes-webhook.md)

> **RÉPONSE DES OPÉRATEURS, obtenue le 2026-08-16. La question ouverte plus bas est CLOSE :**
> **ni l'API SMS globale d'Orange ni celle de Mtarget n'émettent de signature.** Le constat n'était
> donc pas un oubli d'implémentation — c'est le plafond de ce que ces fournisseurs offrent. Ce qu'ils
> proposent à la place :
>
> - **Orange** — point de terminaison **HTTPS obligatoire sur le port 443, certificat valide** (les
>   auto-signés sont rejetés), et Orange **fournit à la configuration une adresse IP officielle** à
>   mettre en liste blanche pour bloquer tout autre serveur.
> - **Mtarget** — recommande de **ne pas exposer de webhook public non signé** et de basculer sur son
>   **API Pulling DLR / MO** : c'est notre serveur qui interroge périodiquement Mtarget en
>   s'authentifiant avec nos jetons d'API. Le sens du flux s'inverse, et la question de la signature
>   disparaît avec lui. → [TCK-294](backlog/tickets/done/TCK-294-mtarget-api-pulling-dlr.md)
>
> **Ce que nous faisons déjà, et qui est correct.** `RestrictIpMiddleware` applique la liste blanche,
> **échoue fermé en production** (`abort(403)` si la liste est vide, pour qu'une variable oubliée ne
> puisse pas exposer le webhook en silence), et `TRUSTED_PROXIES=127.0.0.1,::1` est bien posé dans
> `.env.prod` et `.env.preview` — sans quoi n'importe qui pourrait usurper `X-Forwarded-For` et la
> liste blanche ne vaudrait rien. Pour Orange, nous exploitons donc déjà le maximum disponible ; il
> ne reste qu'à **renseigner l'IP qu'Orange fournit** au moment de la configuration.
>
> **⚠️ Le piège opérationnel du fail-closed, à connaître avant la mise en production.** Laisser
> `SMS_ORANGE_WEBHOOK_IPS` vide en production ne « désactive » pas le filtre : cela **refuse tous les
> accusés de livraison en 403**, sans erreur bruyante côté Takussan. Les statuts d'envoi ne
> remonteraient jamais, et le diagnostic partirait du mauvais côté — on chercherait un défaut d'envoi
> là où c'est la réception qui est fermée. ~~À porter au runbook de
> [TCK-288](backlog/tickets/todo/TCK-288-chaine-de-deploiement-master-fige.md).~~ Porté le 2026-10-20 à la
> table de la tâche F3 du plan d'auto-hébergement, avec la vérification après déploiement (P71.04) :
> TCK-288 décrivait l'ancienne chaîne de déploiement.
>
> **✅ Les 11 clés d'environnement SMS sont désormais déclarées** dans `.env.example` et
> `.env.docker` (2026-08-16), avec le motif écrit à côté. Elles ne l'étaient nulle part, et
> `check-env-parity.mjs` ne pouvait rien y faire : **il compare deux fichiers, et une clé absente des
> deux est en parité parfaite.** *Une garde qui confronte deux sources ne vérifie jamais qu'elles
> couvrent la troisième — le code.* Le même trou existe encore pour les deux clés WhatsApp.
>
> **Gravité ramenée de 🔴 à 🟠** : ce n'est plus une protection manquante par négligence, c'est le
> plafond du fournisseur, exploité jusqu'à son maximum et documenté. Le risque résiduel (statistiques
> de livraison faussées, renvois facturés) est borné et assumé.

**Orange SMS et Mtarget SMS** ne sont protégés que par un **jeton dans l'URL** (comparé par
`hash_equals`) et une **allowlist d'IP**. Les trois autres webhooks entrants exigent en plus une
empreinte cryptographique : Wave HMAC-SHA256 sur `t.body`, Orange Money HMAC-SHA256 sur le corps,
Lemon Squeezy `X-Signature`, WhatsApp `X-Hub-Signature-256`, LAfricaMobile route signée Laravel.

**Ce que ça coûte concrètement.** Le jeton d'URL n'est pas un secret qui se garde : il circule dans
le tableau de bord de l'opérateur, dans les journaux d'accès (c'est un composant d'URL, donc il est
journalisé partout où l'URL l'est), et dans les échanges d'intégration par courriel. Qui l'obtient
peut nous faire croire qu'un SMS a été livré alors qu'il ne l'a pas été, ou l'inverse — fausser nos
statistiques de livraison et déclencher des renvois facturés. **Cela ne touche ni les paiements ni
les données clients** : le périmètre est borné.

**Ce qui n'est PAS mesuré, et qui décide de la suite** : nous n'avons pas vérifié si Orange et
Mtarget **proposent** une signature. Le constat porte sur notre code, pas sur leur offre. Y répondre
exige de lire leur documentation d'API.

> **La question posée à l'équipe** — et le motif pour lequel cette entrée existe plutôt qu'un
> correctif : *accepte-t-on ce niveau pour ces deux opérateurs, ou va-t-on leur réclamer une
> signature avant la mise en production ?* **Ajouter une vérification de signature à l'aveugle
> serait le pire des deux mondes** : si l'opérateur n'en émet pas, on casse la réception des accusés
> de livraison, et le diagnostic partira du mauvais côté.

**Un docblock décrivait une garde absente — corrigé.** `OrangeSmsStatusController` annonçait une
« signed Laravel route (`signed` middleware) ». **La route Orange ne porte pas ce middleware** ;
seule la route LAfricaMobile l'a (`routes/api/sms-webhooks.php`). C'était le schéma D-21 un cran
plus bas : un commentaire qui décrit une protection qui n'existe pas est pire que pas de commentaire,
parce qu'il dispense le lecteur de vérifier.

**Et les 6 clés d'environnement de ces gardes ne sont déclarées NULLE PART** —
`SMS_WEBHOOK_URL_TOKEN`, `SMS_{ORANGE,MTARGET,LAM}_WEBHOOK_IPS`, `WHATSAPP_WEBHOOK_URL_TOKEN`,
`WHATSAPP_WEBHOOK_APP_SECRET` sont absentes de `.env.example`, `.env.docker`, `.env.preview` et
`.env.prod`. `check-env-parity.mjs` ne peut rien garder ici : il compare deux fichiers, et la clé
manque **des deux côtés**. Les gardes échouant fermé (jeton vide → 404, allowlist vide → 403), les
webhooks SMS et WhatsApp seront simplement **muets** au premier déploiement, sans erreur bruyante.
→ [TCK-296](backlog/tickets/done/TCK-296-cles-env-gardes-webhook.md), qui **bloque** désormais
[TCK-288](backlog/tickets/todo/TCK-288-chaine-de-deploiement-master-fige.md).

> **Requalifié le 2026-08-16.** Cette ligne renvoyait le sujet à la mise en production. C'était une
> erreur de rattachement : les six clés manquent **dans le dépôt**, et rien n'oblige à toucher au
> serveur pour les y déclarer. Rattacher un travail faisable maintenant à un ticket qui attend une
> décision, c'est le geler sans le dire.

**Preuve** : `app/Http/Controllers/Webhook/OrangeSmsStatusController.php:35-38` ·
`MtargetSmsStatusController.php:22-25` · `routes/api/sms-webhooks.php:20-30` ·
`grep -c '^SMS_' .env.example .env.docker .env.preview .env.prod` → 0 partout.

---

### D-50 — Le webhook de paiement accepte le secret de N'IMPORTE QUELLE agence ✅ *soldé côté dépôt le 2026-10-08* → [TCK-293](backlog/tickets/done/TCK-293-webhook-paiement-scope-agence.md)

> **Soldé côté dépôt le 2026-10-08 par TCK-293**, arbitrage du porteur : une URL de webhook par
> intégration ([ADR-0046](adr/0046-un-webhook-de-paiement-par-integration.md)). Le jeton de l'URL
> désigne l'intégration, son secret vérifie la signature, et le rapprochement ne sort pas de son
> agence. `PaymentWebhookMultiTenantTest` n'est plus une sonde, c'est la garde. **Reste hors dépôt**
> : chaque agence Wave colle sa nouvelle URL dans son portail, et l'ancienne URL rend 410 (section
> « Au porteur » du ticket). Le récit d'origine suit, inchangé.

> **ARBITRAGE DIFFÉRÉ, sciemment, le 2026-08-16.** Le constat est acté et ne bouge pas ; la
> correction attend une décision qui n'est pas technique. La route `POST webhooks/payments/{provider}`
> ne porte aucun identifiant d'agence : il faut l'intégration pour vérifier la signature, et la
> charge utile pour connaître l'agence. Les trois sorties possibles — URL de webhook par agence,
> essai successif des signatures, ou intégration unique globale par fournisseur — engagent la
> configuration chez Wave et Orange Money, l'onboarding d'une agence, ou le modèle d'affaires. Elles
> sont détaillées et chiffrées dans TCK-293.
>
> *Différer n'est pas oublier* : le défaut porte son ticket, son ADR à écrire, et un test qui sonde
> la CAUSE (`PaymentWebhookMultiTenantTest`) et se rallumera seul le jour de la correction.

**Le comportement est inversé, dans les deux sens à la fois.** `PaymentGatewayService::handleWebhook`
(lignes 132-137) résout l'`Integration` **sans aucun scope d'agence** — la première active du
fournisseur — alors que `::initiate` la scope correctement (ligne 70, via
`resolveIntegration($provider, $agencyId)`). C'est le secret de cette intégration arbitraire, et lui
seul, qui valide les signatures de **toute la plateforme**.

**Mesuré** avec deux agences ayant chacune leur intégration Wave active et leur propre
`webhook_secret` :

| Webhook visant le paiement de l'agence A | Attendu | **Mesuré** |
|---|---|---|
| signé avec le secret de l'agence **B** | 401 | **HTTP 200 — et le paiement de A passe à `paid`** |
| signé avec le secret de l'agence **A** | 200 | **HTTP 401** |

**Une agence connaît forcément son propre secret.** Elle peut donc marquer « payé » n'importe quel
encaissement de n'importe quelle autre agence — et, symétriquement, ses propres webhooks légitimes
sont rejetés dès qu'une autre intégration la précède dans l'ordre de résolution. La faille est
ouverte **et** la fonction est cassée.

**Pourquoi ce n'est pas corrigé dans TCK-285.** Le correctif n'est pas d'une ligne. Pour connaître
l'agence il faut connaître le paiement ; pour connaître le paiement il faut analyser la charge
utile ; et l'analyse est aujourd'hui faite par le driver **derrière** la vérification de signature.
Sortir de cette boucle change le contrat de `PaymentDriverContract` — **c'est une décision
d'architecture (ADR), pas une correction de test.**

Les deux tests qui l'établissent existent, dans
`tests/Feature/Api/PaymentWebhookMultiTenantTest.php`. Ils sont **suspendus par une sonde qui
interroge la cause** (la résolution est-elle scopée ?) et non le symptôme : ils se rallument seuls
le jour du correctif et en deviennent la garde. Les écrire à l'endroit du comportement mesuré aurait
figé le défaut en contrat ; les laisser rouges aurait cassé la CI de tout le monde.

**Preuve** : `app/Services/Payments/PaymentGatewayService.php:132-137` contre `:70` ·
`php artisan test --filter=PaymentWebhookMultiTenantTest` (sonde retirée) → 2 échecs, statuts
ci-dessus.

---

### D-51 — La passerelle de paiement était morte EN ENTIER, pas seulement sur les factures ✅ *soldé le 2026-08-16*

> **⛔ LE DIAGNOSTIC D'ORIGINE SOUS-ESTIMAIT SA PROPRE PORTÉE D'UN ORDRE DE GRANDEUR.** Il concluait
> « la branche `invoices` est morte », donc une fonctionnalité secondaire indisponible. Mesuré le
> 2026-08-16 : **aucun paiement, d'aucun type, ne pouvait être confirmé en production.**
>
> `PaymentGatewayService::paymentsForEvent()` boucle sur les **trois** payables et interroge chacun
> par `transaction_id` à chaque webhook entrant :
>
> ```php
> foreach ([BookingPayment::class, LeasePayment::class, Invoice::class] as $class) {
>     $rows = $class::query()->where('transaction_id', $event->transactionId)->lockForUpdate()->get();
> ```
>
> La troisième requête lève `SQLSTATE[42S22] Unknown column` sur MySQL. Or l'appelant,
> `applyEventToMatchingPayment()`, enveloppe la boucle dans `DB::transaction()` : le paiement de
> réservation ou de loyer trouvé aux **deux premiers tours** était donc annulé par le rollback, et le
> webhook rendait 500. Le fournisseur réessaie, échoue encore, indéfiniment.
>
> **Et la suite de tests ne pouvait STRUCTURELLEMENT pas le voir.** Mesuré, la même requête :
>
> | Moteur | Où | Comportement |
> |---|---|---|
> | SQLite | la suite de tests (`phpunit.xml`) | rend **0 ligne, en silence** |
> | MySQL 8.0.46 | la production (mesuré le 2026-08-13) | **lève `Unknown column`** |
>
> C'est la règle n°4 du `CLAUDE.md` — *« une migration se pense pour MySQL, jamais pour SQLite »* —
> transposée au **REQUÊTAGE**, où rien ne la gardait. Les 2 294 tests étaient verts pendant que la
> passerelle était morte, et **aucun test supplémentaire du chemin de paiement n'y aurait rien
> changé** : le défaut n'était pas dans ce que la suite teste, il était dans ce que son moteur
> *pardonne*. Le job CI `migrations-mysql` ne pouvait pas l'attraper non plus — il rejoue les
> migrations, pas les requêtes.
>
> **Un troisième point de rupture est apparu quand le test s'est rallumé**, preuve que la branche
> n'avait jamais été exécutée une seule fois : `applyStatusToPayment()` faisait
> `PaymentStatus::tryFrom((string) $payment->status)`, et `(string)` sur un enum lève
> `Object of class InvoiceStatus could not be converted to string` — 500 mesuré sur
> `GET /api/invoices/{id}/verify`. `invoices` n'a pas davantage de colonne `paid_at`.
>
> **Correctif livré** : migration `2026_08_16_090000_add_gateway_columns_to_invoices_table`
> (`transaction_id`, `payment_method`, index nommé ; aller-retour prouvé sur MySQL 8.0.46) ·
> `paymentAmount()`, une seule définition de « combien est dû » là où la règle était corrigée dans la
> garde de sous-paiement et violée dix lignes plus haut · `currentPaymentStatus()`, `writeStatus()`
> et `hasColumn()` pour que chaque payable n'écrive que ce que son enum et sa table savent porter.
> Preuve directe : `applyEventToMatchingPayment()` exécuté sur MySQL 8.0 passe désormais.
>
> **Garde** : `tests/Feature/Api/PaymentGatewaySchemaContractTest.php` vérifie que chaque payable
> porte les colonnes que la passerelle interroge — sans exiger un second moteur en CI, puisqu'il
> vérifie l'EXISTENCE des colonnes plutôt que de les requêter. Prouvé par mutation (migration
> retirée → rouge). ⚠️ Il est honnête sur sa portée : la liste des colonnes est tenue à la main, une
> requête neuve sur une colonne neuve lui échappera. C'est un cliquet, pas une preuve.
>
> **⚠️ UNE QUESTION MÉTIER RESTE OUVERTE, et elle n'a pas été tranchée à la place du produit.**
> `InvoiceStatus` (`draft`, `sent`, `paid`, `overdue`, `cancelled`, `void`) et `PaymentStatus`
> (`pending`, `paid`, `late`, `partially_paid`, `failed`, `refunded`) **ne se recouvrent que sur
> `paid`**. Que devient une facture après un paiement Wave *échoué* — elle reste `sent` ? elle passe
> `overdue` ? Après un *remboursement* — `void` ? Le code n'écrit RIEN quand il n'existe pas
> d'équivalent, et trace l'événement dans `metadata` : un statut inventé serait pire qu'aucun, parce
> qu'il aurait l'autorité d'une donnée. À trancher avant qu'une facture ne soit réglée en ligne.

*Le constat d'origine, conservé — il reste juste, il était seulement trop étroit :*

Les routes acceptent explicitement `invoices` (`routes/api/payments.php:20,24`), mais **une facture
ne peut être ni payée ni vérifiée**, pour deux raisons indépendantes :

1. **`invoices` n'a aucune colonne `transaction_id`** (colonnes réelles vérifiées par
   `Schema::getColumnListing`). Or `recordInitiation` (ligne 333) la remplit et `verify` (ligne 103)
   la lit : la lecture rend toujours vide, donc `verify` sort en `null` **avant même** d'interroger
   le fournisseur. Le webhook ne peut pas davantage rapprocher un événement d'une facture.
2. **`initiate` calcule `(float) $payment->amount`** (ligne 81), là où une `Invoice` porte son
   montant dans **`total_amount`**. Le montant vaut donc 0 et la route rend
   **422 « Cannot initiate a checkout for a non-positive amount »** — mesuré.

Le correctif demande une migration **et** une décision sur `amount` vs `total_amount` : hors
périmètre d'un ticket de tests. Le test correspondant est suspendu par une sonde sur la colonne
(`tests/Feature/Api/PaymentGatewayVerifyTest.php`) et se rallume à la migration.

**Preuve** : `php artisan tinker --execute="echo implode(', ', Schema::getColumnListing('invoices'));"`
→ pas de `transaction_id` · `POST /api/invoices/{id}/initiate` → 422.

---

### D-52 — `GET /api/share/{token}/download` rendait 404 en toutes circonstances ✅ *mesuré le 2026-08-15, soldé le 2026-08-16*

`DocumentShareLinkController` lit la collection média **`'files'`** (pluriel, lignes 77 et 91). Tout
le reste du dépôt écrit et lit **`'file'`** (singulier) — `DocumentController::store()` ligne 92,
`DocumentPdfService` ligne 108, `DocumentResource` ligne 15, `PropertyResource` ligne 263. **Rien
n'alimente jamais `'files'`** : le téléchargement d'un document partagé est cassé depuis toujours.

C'est la cause exacte du `DocumentShareLinkService::recordDownload` à **0/2 lignes** relevé par la
mesure de couverture : la ligne n'est pas peu exécutée, elle est **inatteignable**. Le plafond
`max_downloads` n'a donc jamais été franchi une seule fois en production.

Le même typo frappe `show()` ligne 77, où `'size'` est par conséquent toujours `null` dans la
réponse de `GET /api/share/{token}` — un symptôme silencieux, jamais remonté.

**Correctif d'un caractère** : il fait passer une route de « 404 systématique » à « sert un
fichier », ce qui est un changement de comportement en production et non une correction de test.
Mesuré avant application : la sonde `'files'` → `'file'` fait passer
`DocumentShareLinkDownloadTest` de 6/11 à **11/11** sans toucher aux tests. Les 5 cas de succès
étaient suspendus par une sonde sur le nom de collection et se rallumaient au correctif.

**Preuve** : `app/Http/Controllers/Api/DocumentShareLinkController.php:77,91` contre
`grep -rn "'file'" app/Http/Controllers/Api/DocumentController.php` ·
`php artisan test --filter=DocumentShareLinkDownloadTest`.

> **Appliqué le 2026-08-16.** `getFirstMedia('files')` → `getFirstMedia('file')` aux deux points
> d'appel. Mesuré après application : `php artisan test --filter=DocumentShareLinkDownloadTest` →
> **11 passés, 28 assertions**, plus aucun test suspendu. `recordDownload()` est atteignable pour
> la première fois, donc le plafond `max_downloads` est réellement exercé.
>
> **La sonde de suspension a été retirée dans le même geste, et ce n'est pas du ménage.** Tant que
> le défaut vivait, `markTestSkipped` était juste : il refusait de figer le 404 dans une assertion.
> Le correctif appliqué, la même sonde s'inverse — quelqu'un qui réécrirait `'files'` ne ferait plus
> rougir ces 5 tests, il les ferait **passer en SKIP**, et la CI resterait verte sur une route
> redevenue morte. *Une garde anti-régression qui se désarme sur la régression qu'elle garde est
> pire que son absence : elle occupe la place.*

---

## 🟠 Environnement, CI et gardes

### D-00 — 26 avis de sécurité sur 5 paquets, dont 8 de sévérité haute ✅ *découvert et soldé le 2026-08-12*

Trouvé **par accident**, en rafraîchissant l'empreinte du `composer.lock` après la correction de
D-01 : `composer` a signalé *« Found 26 security vulnerability advisories affecting 5 packages »*.
Personne ne l'avait vu, parce que **`composer audit` n'était lancé nulle part** — ni en CI, ni au
déploiement.

| Paquet | Avis | Le plus grave |
|---|---|---|
| `guzzlehttp/guzzle` | 9 (1 haute) | *Noncanonical host can bypass host-based checks* (CVE-2026-69246) |
| `league/commonmark` | 6 (4 hautes) | déni de service par XML profondément imbriqué |
| `dompdf/dompdf` | 6 | fuite d'existence de fichiers via SVG embarqué |
| `phpoffice/phpspreadsheet` | 3 (3 hautes) | épuisement mémoire sur XLS/OLE forgé |
| `guzzlehttp/psr7` | 2 | *Host Confusion via Weak URI Host Validation* |

**Soldé** : les cinq paquets mis à jour dans leurs plages de compatibilité — aucune montée de
version majeure, aucun changement de code applicatif. `guzzle` a demandé un second passage
(`7.15.2` exige `promises ^2.5.1`, épinglé en `2.5.0`), ce qui explique qu'une première mise à jour
l'ait laissé vulnérable.

**Vérifié** : `composer audit` → *« No security vulnerability advisories found »*, et **2052 tests
verts** après la mise à jour.

> **Ce qui reste ouvert, et qui compte plus que les cinq correctifs** : rien ne relancera cet audit.
> Ces avis se sont accumulés parce qu'aucune étape ne les regardait — trois des cinq paquets sont
> exposés à des données non fiables (`guzzle` sur les webhooks entrants, `commonmark` sur du texte
> utilisateur, `phpspreadsheet` sur des fichiers téléversés). Une étape `composer audit` en CI est
> la garde manquante ; elle n'a pas été ajoutée dans ce chantier parce qu'un avis publié un matin
> rendrait la CI rouge sur une PR qui n'y est pour rien. **C'est un arbitrage à poser** : audit
> bloquant sur les sévérités hautes, ou tâche planifiée qui ouvre un ticket.

### D-06 — Le frontend n'avait aucune CI ✅ *soldé le 2026-08-12*

`.github/workflows/` ne contenait qu'`api-ci.yml`, filtré sur `paths: takussan-api/**`. **Une PR ne
touchant que le frontend ne déclenchait rigoureusement rien** — ni les 802 tests vitest, ni ESLint,
ni `tsc`, ni le build.

Conséquence mesurée sur la pointe de `dev` : **trois régressions y vivaient depuis 53 à 94 jours** —
un test en échec (`FeatureFlagProvider`), une erreur ESLint bloquante
(`react-hooks/set-state-in-effect` dans `UserLocationProvider`), une erreur TypeScript
(`afterEach` non importé dans `FloatingDock.test.tsx`).

**Soldé** : les trois sont corrigées, et `.github/workflows/web-ci.yml` exécute désormais lint,
`tsc --noEmit`, tests et build. Le test réparé couvre en plus la porte `enabled: Boolean(user)` que
son commit d'origine avait introduite sans test — et la couverture est **prouvée par mutation**.

### D-07 — La CI était rouge depuis six semaines, sur une ligne vide ✅ *soldé le 2026-08-12*

`./vendor/bin/pint --test` échouait sur **un seul fichier** (`InventoryStoreRequest.php`, fixer
`class_attributes_separation` — une ligne blanche en trop). Comme Pint s'exécute **avant** `Run
tests`, **les 2052 tests de la suite n'avaient plus tourné en CI depuis le 2026-06-29**.

Le coût n'est pas le style : c'est que la garde qui compte a été éteinte par la garde qui ne compte
pas, et que personne ne l'a vu parce que le pipeline était rouge « pour du lint ».

**Soldé** : Pint appliqué, CI verte, 2052 tests verts.

**Reste ouvert** : la règle « Pint avant chaque commit » n'est imposée par **aucun mécanisme** — pas
de hook, pas de `lint-staged`. Elle repose sur la discipline, et la discipline a échoué six semaines.

### D-08 — Les tests écrivaient dans l'index Meilisearch réel du développeur ✅ *soldé le 2026-08-12*

> **Soldé** : `phpunit.xml` pose `SCOUT_PREFIX=testing_`. La suite n'écrit plus dans les index de
> travail. Le prérequis d'une instance Meilisearch reste entier — c'est ADR-0008, pas une dette —
> et `docker-compose.yml` la fournit.


`phpunit.xml` force `SCOUT_DRIVER=meilisearch` **sans repli**, et ne définit ni `MEILISEARCH_HOST`,
ni `MEILISEARCH_KEY`, ni **`SCOUT_PREFIX`**. Conséquence : `php artisan test` indexe et supprime dans
l'instance locale du développeur, sur les mêmes index que son environnement de travail. Aucune
isolation.

Corollaire : un développeur sans Meilisearch **ne peut pas lancer la suite du tout**.

**Preuve** : `takussan-api/phpunit.xml` bloc `<php>` · 10 fichiers de test en dépendent.

**Correctif** : poser `SCOUT_PREFIX=testing_` dans `phpunit.xml`.

### D-09 — Aucune version d'infrastructure n'est figée ✅ *soldé le 2026-08-16* → [TCK-298](backlog/tickets/done/TCK-298-versions-infra-production-non-epinglees.md)

> **Périmètre réduit à la production, re-mesuré le 2026-08-16.** Le développement et la CI sont
> désormais épinglés des deux côtés (`mysql:8.0`, `getmeili/meilisearch:v1.16`, `redis:8-alpine`,
> `mailpit:v1.30.3` ; php `8.4` en CI). Il reste la colonne « production », et la raison en est plus
> nette qu'écrit plus bas : `scripts/server-setup.sh` **n'installe rien** — il vérifie la présence de
> PHP-FPM et de nginx et imprime la commande à lancer à la main. Le provisionnement de production est
> entièrement manuel, et aucune version n'y est écrite.

> **La source de vérité a déménagé (TCK-298) : [`infra/versions.json`](infra/versions.json)**, gardé
> par `node scripts/check-infra-versions.mjs` et rejoué par Repo CI. Le tableau ci-dessous reste
> comme TRACE de la mesure du 2026-08-12 — **ne pas s'en servir comme référence**, et surtout pas de
> sa case « PHP · Production », qui dit `8.3` là où D-01 démontre au contraire une borne inférieure
> à **8.4.1**. Les deux ne peuvent pas être vrais ; aucun des deux n'a été relevé sur la machine, et
> c'est exactement le genre de contradiction qu'un catalogue unique existe pour rendre impossible.
> Ce qui reste ouvert après TCK-298 : **mesurer** la colonne production (TCK-288) — le catalogue
> porte, pour chaque case, la commande qui le fait.

| Service | Dev (brew) | CI | Production |
|---|---|---|---|
| Meilisearch | 1.36.0 | v1.16 | `apt install meilisearch` (latest) |
| Base | MySQL 9.3.0 | SQLite `:memory:` | **MySQL 8.0.46** *(mesuré le 2026-08-13)* |
| Redis | 8.0.2 | *(absent)* | *(absent)* |
| PHP | 8.4.6 | 8.4 | 8.3 *(cf. D-01)* |
| Node | 24.18 | *(aucune CI web avant D-06)* | Vercel (non déclaré) |

Trois environnements, trois piles différentes, aucune épinglée. `docker-compose.yml` fige désormais
la moitié dev (MySQL 8.0 aligné sur la production **mesurée**, Meilisearch v1.16 alignée sur la CI,
Redis 8) — la production, elle, reste posée par `apt` sans version épinglée dans le dépôt.

### D-10 — Le déploiement du frontend est entièrement hors dépôt ✅ *REQUALIFIÉE et partiellement soldée le 2026-08-20 — l'ignorance est levée, l'extériorité est ASSUMÉE, et deux conséquences restent ouvertes* → [TCK-299](backlog/tickets/done/TCK-299-deploiement-frontend-hors-depot.md) · [TCK-332](backlog/tickets/obsolete/TCK-332-front-public-appelle-une-api-absente.md) · [TCK-333](backlog/tickets/obsolete/TCK-333-vercel-sans-filtre-de-chemins.md)

> **2026-09-13 — [ADR-0028](adr/0028-auto-hebergement-conteneurise-sur-le-vps.md) remplace
> [ADR-0017](adr/0017-deploiement-du-front-pilote-par-vercel.md) : le déploiement du front revient
> DANS le dépôt.** Une image par environnement (`takussan-web/Dockerfile`), construite par
> `.github/workflows/images.yml`, servie par Dokploy. La préproduction bascule d'abord (TCK-515),
> Vercel quitte ensuite les préproductions (TCK-516), puis la production en phase F (TCK-517, sur
> décision du porteur). Jusque-là, `www.takussan.com` reste servi par Vercel et le relevé ci-dessous
> reste vrai pour `master`. TCK-333 devient sans objet le jour où l'intégration Vercel est coupée.

> **2026-10-18 — Vercel est supprimé, AVANT la phase F.** Dernier déploiement de `vercel[bot]` le
> 2026-10-15 à 13:32 Z ; `www.takussan.com` et `takussan.com` sans enregistrement DNS ; environnement
> GitHub `Production` supprimé. L'extériorité que cette entrée décrit n'existe plus, et TCK-333 et
> TCK-516 sont `obsolete`. **Ce n'est pas une résolution** : il n'y a plus de front public du tout.
> D-10 se ferme avec la phase F (TCK-517), quand `images.yml` déploiera et prouvera la production ;
> le relevé ci-dessous est historique.

> **Relecture du 2026-08-20 : « ✅ soldé » tout court était trop généreux, et c'est exactement le
> défaut que ce fichier existe pour empêcher.** TCK-299 n'a pas ramené le déploiement du front dans
> le dépôt — il a établi *qui* le fait, l'a **décidé** en ADR, en a écrit le relevé et l'a gardé.
> Trois choses distinctes, et le titre de cette entrée n'en couvre qu'une.
>
> | Ce que D-10 nommait | Verdict au 2026-08-20 |
> |---|---|
> | *« impossible de savoir quelle branche déploie quel environnement »* — le **coût** | ✅ **soldé** : le mapping est mesuré, écrit dans `frontend-deploiement.json` et rejoué par `front-deploy-map.yml` à chaque PR touchant le front |
> | *« entièrement hors dépôt »* — l'**état** | **inchangé, et désormais ASSUMÉ** : aucun workflow de ce dépôt ne déploie le front, et [ADR-0017](adr/0017-deploiement-du-front-pilote-par-vercel.md) décide que ce sera ainsi. Ce n'est plus une dette, c'est une décision — mais l'écrire « soldé » laissait croire que l'état avait changé |
> | ce que la mesure a **découvert au passage** | ❌ **non soldé**, et l'un des deux est P0 → TCK-332, TCK-333 (cf. ci-dessous) |
>
> *Une dette dont on lève l'ignorance sans changer l'état n'est pas soldée : elle est requalifiée.*
> La distinction n'est pas de vocabulaire — « soldé » range l'entrée hors du champ de vision, et
> les deux tickets ouverts par cette mesure seraient partis avec elle.

> **Le fait tenait, la conclusion non — mesuré le 2026-08-20.** Il restait vrai que `deploy.yml`,
> `deploy-preview.yml` et `web-ci.yml` ne déploient pas le front. Mais cette entrée en tirait
> *« impossible de savoir quelle branche déploie quel environnement »*, et cela se mesurait **sans
> compte Vercel** : Vercel publie son activité sur GitHub.
>
> ```
> $ gh api --paginate "repos/thiambara/takussan/deployments?per_page=100" \
>     -q '.[] | [.environment, .creator.login] | @tsv' | sort | uniq -c | sort -rn
>  212 Preview     vercel[bot]
>    3 Production  vercel[bot]
> ```
>
> 215 déploiements depuis le 2026-05-04, tous par `vercel[bot]`. Les 3 « Production » sont
> **exactement** les 3 derniers commits de `git log --first-parent origin/master`. Le mapping :
> **`master` → Production (`www.takussan.com`, public)**, `dev` et `preview` → Preview derrière le
> SSO Vercel.
>
> *C'est D-04 dans l'autre sens : on avait déduit l'inexistence d'un déploiement de l'ABSENCE de
> configuration. Une absence dans le dépôt ne prouve rien sur le monde.*
>
> Soldé par [ADR-0017](adr/0017-deploiement-du-front-pilote-par-vercel.md) (la décision : Vercel
> garde le déploiement, le dépôt le relève et le garde),
> le relevé `frontend-deploiement.md` + son relevé JSON, et
> `.github/workflows/front-deploy-map.yml` (qui vérifie et ne déploie rien) — tous trois retirés par TCK-860.

**❌ Ce que cette mesure a découvert au passage, et qui n'est PAS soldé — P0 → [TCK-332](backlog/tickets/obsolete/TCK-332-front-public-appelle-une-api-absente.md).**
Le front de production est en ligne, **public**, et son bundle porte
`NEXT_PUBLIC_API_URL = https://api.takussan.com` — un hôte qui rend **404**. Re-mesuré le
2026-08-20 :

```
$ curl -s -o /dev/null -w '%{http_code}' https://www.takussan.com/           → 200
$ curl -s -o /dev/null -w '%{http_code}' https://takussan.com/               → 307 (vers www)
$ curl -s -o /dev/null -w '%{http_code}' https://api.takussan.com/up         → 404
$ curl -s -o /dev/null -w '%{http_code}' https://preview.api.takussan.com/up → 200
```

D-04 décrivait une production jamais déployée **sans utilisateur exposé**. Il y en a un. Cela ne
change pas le périmètre de TCK-299, cela change la **priorité de TCK-288**.

**❌ Reste ouvert, plus petit — P3 → [TCK-333](backlog/tickets/obsolete/TCK-333-vercel-sans-filtre-de-chemins.md).**
L'intégration Vercel n'a aucun filtre de chemins : `6f38de67`, qui ne touche qu'un fichier de
`docs/backlog/`, a produit le déploiement Preview `6001431629`. Chaque commit de documentation
reconstruit donc le front entier. Correctif : un `ignoreCommand` dans `takussan-web/vercel.json`,
hors périmètre de TCK-299 — et ADR-0017 explique pourquoi ce fichier ne doit *pas* naître pour une
autre raison que celle-là.

### D-11 — Le guide de déploiement contredit les `.env` réellement livrés ✅ *soldé le 2026-08-16* → [TCK-300](backlog/tickets/done/TCK-300-guides-deploiement-contredisent-env-livres.md)

> **Re-mesuré, et le SENS de l'écart était l'inverse.** Cette entrée supposait « les guides
> prescrivent, les `.env` s'en écartent ». Mesuré : ce sont les **guides** qui décrivent un état
> révolu — le guide « de A à Z » livre un gabarit d'installation neuve et range redis/resend dans
> un tableau « à basculer quand… », alors que les deux environnements livrés ont déjà basculé.
>
> **`docs/configuration.md` se contredisait LUI-MÊME** — ligne 422 « la production tourne en
> `CACHE_STORE=database` » contre §5.7 « `CACHE_STORE=redis` ». Le défaut n'était pas qu'une des
> trois sources soit fausse, c'est qu'il y en ait trois. `docs/infra/prod-drivers.json` est
> désormais la source unique, gardée par `check-prod-drivers.mjs`.
>
> **Et cette entrée confondait deux clés qui ne coûtent pas la même chose.** `SESSION_SAME_SITE` et
> `SESSION_SECURE_COOKIE` sont bien absentes des deux `.env`, mais `config/session.php:202` lit la
> première **avec** le défaut `'lax'` — exactement la valeur prescrite, donc aucun coût. La seconde
> est lue **sans défaut** (`config/session.php:172`) : `null`, faux, **le cookie de session n'est
> pas marqué `Secure`**. *Deux clés absentes du même fichier n'ont pas le même coût : c'est le
> défaut du code qui décide, pas l'absence.* Seule la seconde reste ouverte, et elle est hors
> dépôt → TCK-288.

> ⚠️ **Les écarts ci-dessous datent du 2026-08-12 et n'ont PAS été re-mesurés ligne par ligne.**
> `docs/configuration.md` a été corrigé depuis (le 2026-08-16) sur sa contradiction Meilisearch : la
> reprise du ticket part de l'état courant des fichiers, pas de la citation qui suit.

`docs/infra/deploy-preview.html` prescrit `CACHE_STORE=database`, `SESSION_DRIVER=database`,
`MAIL_MAILER=log` — les `.env.preview` / `.env.prod` livrés utilisent `redis`, `redis`, `resend`.
`docs/configuration.md` §5.7 prescrit `QUEUE_CONNECTION=redis` alors que les deux `.env` utilisent
`database`, et exige `SESSION_SECURE_COOKIE=true` / `SESSION_SAME_SITE=lax`, **absents des deux**.

La checklist de production n'a jamais été confrontée aux fichiers qu'elle prétend décrire.

### D-12 — `.env.example` ne reproduit aucun environnement existant ✅ *atténué le 2026-08-12*

Il livrait `DB_CONNECTION=sqlite` (prod : MySQL 8), `SCOUT_DRIVER=collection` (CI et prod :
Meilisearch), et `CACHE_STORE=redis` **sans que rien ne provisionne Redis** — ni la CI, ni
`server-setup.sh`, et le guide dit explicitement « pas de Redis ». Un développeur qui suivait la
documentation obtenait une application qui ne démarre pas.

**Atténué** : `takussan-api/.env.docker` aligne chaque driver sur la production et est servi par
`docker-compose.yml` ; `scripts/check-env-parity.mjs` garde la parité des clés entre les deux
fichiers (83 clés de chaque côté), et la garde est **prouvée par mutation**.

**Reste ouvert** : `.env.example` lui-même n'a pas été corrigé — il reste le contrat des *clés*, mais
ses *valeurs* décrivent toujours un environnement fictif. Le corriger casserait la CI, qui fait
`cp .env.example .env` ; c'est un arbitrage à poser, pas un oubli.

### D-13 — Deux pièges du seeding, muets tous les deux ✅ *soldé le 2026-08-16 (TCK-301)*

> **Re-mesuré le 2026-08-16, et l'entrée était INCOMPLÈTE sur son point le plus coûteux.** Elle
> n'incriminait que `.env.example` — mais `.env.docker:81` portait le **même** `SEED_DOWNLOAD_MEDIA=true`,
> et c'est CE fichier que `./dev.sh` recopie en `takussan-api/.env` au premier démarrage. Le scénario
> décrit ici — « le premier `migrate:fresh --seed` d'un nouveau développeur » — passait donc par le
> fichier que l'entrée ne citait pas. Les deux sont désormais à `false`, le défaut du code.
>
> Sur le second piège, la mesure a corrigé l'entrée dans l'autre sens : `CloudflareDriver::__construct()`
> **lève déjà** `CouldNotGeneratePdf::missingCloudflareCredentials()` en nommant les deux clés. Le
> défaut n'était donc pas muet, seulement inutilisable. `.env.example` livre maintenant `dompdf`, seul
> driver qui ne dépende d'aucun service externe — et `phpunit.xml` le forçait déjà, ce qui rend le
> changement inerte pour la suite (vérifié : 38 tests PDF/export/seeding verts avec
> `.env` = `.env.example`).

`SEED_DOWNLOAD_MEDIA=true` dans `.env.example` **et dans `.env.docker`** alors que le défaut du code
est `false` (`config/database.php:193`, `SeedingConfig::fromEnv()`) : le premier
`migrate:fresh --seed` d'un nouveau développeur déclenchait **1000 à 2700 téléchargements HTTP** vers
picsum.photos (timeout 15 s chacun), **avec tous les échecs avalés en silence**.

Et `LARAVEL_PDF_DRIVER=cloudflare` avec les deux identifiants vides : la génération de PDF était
cassée par défaut en développement. *(`.env.docker` était déjà sur `dompdf`.)*

**Correctif** : les deux valeurs alignées sur le défaut du code · les échecs de téléchargement
comptés par raison dans `SeedingContext`, imprimés en fin de seeding par `YearOfActivitySeeder`, et
**`db:seed` sort en erreur au-delà de 10 % d'échecs** — un jeu de données partiel ne peut plus se
faire passer pour complet. Couverture : `tests/Feature/Database/Seeders/SeedingMediaFailuresTest.php`
(6 tests, vérifiés par ablation : les 6 rougissent sur le code d'origine).

### D-47 — TCK-289 a corrigé le dépôt, pas la machine : le conteneur de base tournait MariaDB 11.4 ✅ *soldé le 2026-08-16 — mesuré sur le démon*

> **État au 2026-08-16 — le conteneur a été recréé, et c'est mesuré sur la machine, pas déduit
> du compose.** L'orphelin `takussan-mariadb-1` a disparu ; `docker ps` ne rend plus qu'un
> `takussan-mysql-1` sur `mysql:8.0`, et le démon interrogé directement répond
> `mysql Ver 8.0.46 for Linux on aarch64 (MySQL Community Server - GPL)`. C'est le moteur exact
> de la production, mesuré des deux côtés. `scripts/check-db-engine.mjs` reste vert.
>
> Le **résidu** de TCK-289 signalé plus bas est corrigé lui aussi : `takussan-api/.env.docker`
> ne dit plus « la production tourne sur MariaDB » (ligne 8), et son en-tête de section base
> nomme le service `mysql` du compose et non un service `mariadb` qui n'existe plus (ligne 65).
> *C'était la dernière phrase du dépôt qui affirmait encore le mauvais moteur — et elle vivait
> dans le fichier dont tout le propos est de refléter la production mesurée.*
>
> **Preuve** : `docker ps --format '{{.Names}}\t{{.Image}}'` → `takussan-mysql-1  mysql:8.0` ·
> `docker exec … mysql --version` → `8.0.46` · `node scripts/check-db-engine.mjs` → vert.
>
> Ce qui suit est conservé tel quel : c'est le constat du 2026-08-15, et l'effacer ferait perdre
> la leçon — *un correctif de configuration n'est pas déployé tant qu'aucune machine ne
> l'exécute.*

Le commit `8bba28bc` (TCK-289, 2026-08-13) a basculé `docker-compose.yml` de `mariadb:11.4` vers
`mysql:8.0` — c'est le correctif de D-43. **Le conteneur, lui, n'a jamais été recréé.** Deux jours
plus tard :

```
$ docker ps --format '{{.Names}}\t{{.Image}}\t{{.Ports}}'
takussan-mariadb-1   mariadb:11.4   127.0.0.1:3307->3306/tcp
$ docker exec takussan-mariadb-1 mariadb --version
mariadb from 11.4.12-MariaDB, client 15.2
$ docker inspect takussan-mariadb-1 --format '{{.Created}}'
2026-08-12T16:52:02Z
```

**Et c'est pire qu'un conteneur périmé : c'est un orphelin qui squatte le port de son remplaçant.**
Le service a été *renommé* en même temps que l'image — le conteneur qui tourne porte le label
`com.docker.compose.service=mariadb`, et `docker compose config --services` rend aujourd'hui
`mailpit, meilisearch, mysql, redis`. Le service `mariadb` **n'existe plus**. Docker Compose ne
reconnaît donc pas ce conteneur comme la version périmée du service `mysql` : il le voit comme un
orphelin sans rapport, qu'il ne remplacera pas — pendant qu'il tient `127.0.0.1:3307`, le port exact
que le nouveau service `mysql` réclame.

Sans effet sur la suite de tests, qui tourne sur SQLite. Mais `./dev.sh`, `php artisan migrate` et
toute inspection manuelle de la base de développement parlent au **mauvais moteur** — celui-là même
dont D-43 a démontré qu'il accepte des DDL que la production refuse. La garde
`scripts/check-db-engine.mjs` n'attrape rien : elle compare des **fichiers du dépôt** entre eux, et
ils sont tous d'accord. *C'est la leçon de D-04 et D-43 servie une troisième fois, cette fois-ci à
un cran encore plus près : ne jamais déduire l'état d'un environnement de la configuration qui le
vise — pas même quand cette configuration vient d'être corrigée, et pas même quand une garde CI la
surveille.*

**Résidu de TCK-289 trouvé au passage** *(corrigé le 2026-08-16, cf. l'encadré en tête d'entrée)* :
`takussan-api/.env.docker:8` justifiait encore son existence par *« il pose `DB_CONNECTION=sqlite`
quand la production tourne sur MariaDB »* — dans le fichier dont tout le propos est d'aligner les
drivers sur la production **mesurée**, qui est MySQL 8.0. La ligne 65 du même fichier nommait par
ailleurs un *« service `mariadb` du compose »* qui n'existe plus depuis TCK-289.

**Preuve** : `docker ps` · `docker inspect takussan-mariadb-1` (label `com.docker.compose.service=mariadb`,
créé le 2026-08-12, soit la veille du correctif) · `docker compose config --services` → pas de
`mariadb` · `docker-compose.yml:77-81` (`mysql:` / `image: mysql:8.0`) · `takussan-api/.env.docker:8`.

**Correctif** : `docker compose down --remove-orphans && docker compose up -d` — et comme le volume
`mysql-data` a été initialisé par MariaDB, il faut **le supprimer** pour que
`docker/mysql-init.sql` rejoue et que la collation `utf8mb4_0900_ai_ci` soit réellement posée
(l'en-tête du script le dit : il n'est joué qu'à la première création du volume). Une note dans
`./dev.sh doctor`, qui compare déjà le déclaré au vivant, éviterait la prochaine occurrence : *un
correctif de configuration n'est pas déployé tant qu'aucune machine ne l'exécute.*

### D-54 — La CI utilise `.env.example` comme environnement de TEST : toute valeur qu'on y ajoute devient de la configuration de suite ✅ *mesuré et soldé le 2026-08-16*

**Le symptôme, mesuré :** la suite backend verte en local — **2311 passés, 0 échec** — et
**14 échecs en CI** sur le même commit, sur `SmsChannelTest`, `SmsRouterDriverTest`,
`OrangeOAuthLockTest` et `WhatsappChannelTest`. Tous avec le même message,
« *An expected request was not recorded* », qui accuse le code applicatif.

**La cause n'est dans aucun de ces quatre fichiers** — la branche n'en touchait aucun. Elle est
dans `api-ci.yml:58` : `cp .env.example .env`. **La CI n'a pas d'environnement de test à elle : elle
prend le fichier d'exemple.** Toute clé ajoutée à `.env.example` devient donc, sans que personne
ne le décide, de la configuration de la suite.

La branche y avait ajouté quatre clés à VIDE :

```
SMS_ORANGE_OAUTH_URL=
SMS_ORANGE_SEND_URL=
SMS_MTARGET_SEND_URL=
SMS_LAM_SEND_URL=
```

Or `config/sms.php` leur donne un défaut réel — `env('SMS_ORANGE_SEND_URL', 'https://api.orange…')`.
**Une clé déclarée à vide n'est pas une clé absente** : `env()` rend `''`, et le défaut ne
s'applique jamais. Les drivers se retrouvent sans URL, n'émettent aucune requête HTTP, et
`Http::assertSent()` échoue.

**Le poste de travail ne pouvait pas le voir**, et c'est le cœur du problème : le `.env` local ne
porte pas ces clés, donc les défauts de `config/sms.php` s'appliquent et la suite est verte. *Deux
environnements qui lisent deux fichiers différents ne mesurent pas la même chose — et c'est celui
qu'on ne regarde pas qui décide du rouge.* C'est le pendant exact de D-44 (« vert au repos »),
retourné : ici, vert en local et rouge en CI.

**Correctif** : les quatre URLs sont épinglées dans `phpunit.xml`, aux valeurs exactes des défauts
de `config/sms.php`, avec la même justification que `DB_CONNECTION`, `CACHE_STORE` ou
`SCOUT_DRIVER` — *une suite qui dépend du `.env` ne mesure pas le code, elle mesure la machine*.
Les entrées `<env>` de PHPUnit sont posées avant l'amorçage de Laravel, et Dotenv ne les écrase
pas : elles priment donc sur le fichier `.env`, quel qu'il soit.

**Vérifié dans les deux conditions**, et pas seulement dans celle qui arrangeait : `.env` local
inchangé → 36 passés ; `.env` local AUGMENTÉ des quatre clés à vide, c'est-à-dire la condition CI
exacte → **36 passés** aussi. Avant le correctif, cette seconde condition rendait 14 échecs, le
même ensemble et aux mêmes lignes qu'en CI.

> **Ce qui RESTE ouvert** : la cause racine n'est pas corrigée. `.env.example` reste l'environnement
> de test de la CI, donc le prochain qui y ajoutera une clé à vide dont la config a un défaut réel
> rouvrira la même panne, sur d'autres tests. Deux sorties possibles — un `.env.ci` dédié, ou une
> garde qui refuse dans `.env.example` toute clé vide dont `config/` porte un défaut non vide. Ni
> l'une ni l'autre n'est tranchée ici.

**Preuve** : `.github/workflows/api-ci.yml:58` · `config/sms.php:143,144,151,156` ·
`gh run list --branch dev --workflow "API CI"` → succès au 2026-08-15 (le rouge vient bien de la
branche) · exécution de la suite avec et sans les quatre clés dans `.env`.

### D-48 — Le `.env` de développement vise les services natifs, jamais les conteneurs du dépôt 🟠 *dette d'ONBOARDING, pas de dépôt — mesurée le 2026-08-15, rendue VISIBLE le 2026-08-16 (TCK-301)* → [TCK-301](backlog/tickets/done/TCK-301-pieges-muets-environnement-developpement.md)

`takussan-api/.env` est **ignoré par git**. Cette entrée ne décrit donc pas un fichier du dépôt à
corriger, mais **l'écart entre ce que le dépôt provisionne et ce que la machine de développement
utilise réellement** — un écart qu'aucune garde ne peut voir, par construction.

| Ce que le dépôt sert | Ce que le `.env` local vise |
|---|---|
| Meilisearch v1.16 en conteneur, `127.0.0.1:7701` | `MEILISEARCH_HOST=http://localhost:7700` — l'instance **brew native** |
| MySQL 8.0 en conteneur, `127.0.0.1:3307` | `DB_PORT=3306` — le **MySQL natif** |

**Conséquence mesurée sur Meilisearch, et elle est nette :**

```
$ curl -s 127.0.0.1:7701/indexes        # le conteneur du dépôt
{"results":[],"offset":0,"limit":20,"total":0}
$ curl -s 127.0.0.1:7700/health         # l'instance brew native
{"status":"available"}
```

**Zéro index dans le conteneur.** Ni la suite de tests, ni l'application de développement n'ont
jamais touché le service que `docker-compose.yml` prétend fournir. Le conteneur tourne depuis le
2026-08-12 et n'a rien fait d'autre que tourner.

Ce que cela coûte : tout ce que l'environnement conteneurisé était censé garantir
([ADR-0011](adr/0011-environnement-de-dev-conteneurise.md), D-09, D-43) — versions épinglées,
moteur aligné sur la production mesurée, isolation du poste — **ne s'applique à personne**. Les
ports décalés (3307, 7701, 6380) avaient été choisis pour rendre les deux mondes simultanés plutôt
que d'exiger qu'on démonte l'existant ; le résultat est qu'ils sont bien simultanés, et que c'est
**l'ancien** qui sert. Et la mesure de D-44 — 3308 tâches d'indexation, barrière à 10 s — a été
prise sur l'instance brew, pas sur la v1.16 épinglée : les deux ne se comportent pas nécessairement
pareil sous charge.

**Preuve** : `grep -n MEILISEARCH takussan-api/.env` → `http://localhost:7700` ·
`grep -n DB_PORT takussan-api/.env` → `3306` · `GET 127.0.0.1:7701/indexes` → `"total":0` ·
`GET 127.0.0.1:7700/health` → `available` · `.gitignore` — `.env` non suivi.

**Correctif** : `cp takussan-api/.env.docker takussan-api/.env && php artisan key:generate`, qui est
exactement ce que l'en-tête de `.env.docker` prescrit. **Et une garde qui le rende visible** :
`./dev.sh doctor` sonde déjà ce que le `.env` déclare, mais il ne dit pas que ce que le `.env`
déclare **n'est pas ce que le dépôt sert**. C'est la seule famille de dettes de ce document
qu'aucune CI ne pourra jamais attraper — elle vit dans un fichier ignoré — donc la seule réponse
possible est de l'afficher au démarrage.

> **Rendu visible le 2026-08-16 (TCK-301) — l'écart reste, il n'est plus muet.**
> `./dev.sh doctor` compare désormais, service par service, le port que le `.env` déclare au port que
> le dépôt publie, et nomme le cas exact « port CANONIQUE → instance native » pour MySQL (3306 vs
> 3307), Meilisearch (7700 vs 7701), Redis (6379 vs 6380) et Mailpit (1025 vs 1026), puis récapitule
> ce que l'écart coûte. Il ne bascule rien et ne corrige rien : `takussan-api/.env` est ignoré par
> git, aucun fichier de ce dépôt ne peut l'atteindre.
>
> Vérifié par ablation sur un `.env` visant les ports canoniques : **5 lignes de diagnostic avec le
> correctif, 0 sans**. Et sur un `.env` visant les conteneurs : **0 ligne** — la sonde ne bruite pas
> le cas nominal.
>
> Ce qui rendait ce défaut invisible tient en une phrase : **les services répondent**. `sonde_tcp`
> imprimait un ✓ vert sur chacun, et le bloc « Services » un second ✓ (« vise des services HORS de
> ce docker-compose » — vrai, et légitime pour un poste natif). Rien n'était faux ; il manquait
> seulement la phrase qui relie les deux.

---

### D-57 — Le front servi sur `127.0.0.1` ne s'hydratait pas, et rien ne le disait ✅ *mesurée le 2026-08-17 (vérification navigateur de TCK-279), soldée le 2026-08-20* → [TCK-328](backlog/tickets/done/TCK-328-front-servi-sur-127-0-0-1-ne-s-hydrate-pas.md)

Next 16 bloque par défaut ses ressources de développement (`/_next/*`, `/__nextjs*`) quand la page
est servie depuis un hôte absent d'`allowedDevOrigins`, dont la valeur par défaut ne contient que
`localhost` et `**.localhost`. `takussan-web/next.config.ts` n'en déclarait aucun. Ouvert sur
`http://127.0.0.1:<port>`, le front rendait son HTML, puis **React ne s'hydratait jamais** : les
formulaires se soumettaient en GET natif — le mot de passe de connexion partait dans l'URL.

| Ce que le dépôt dit majoritairement | Ce qui marchait réellement |
|---|---|
| `dev.sh` annonce `127.0.0.1` pour l'API, Meilisearch, MySQL, Redis ; `.env.example` livre `NEXT_PUBLIC_API_URL=http://127.0.0.1:8002` | le front n'était joignable que sur `localhost`, et **rien ne disait pourquoi** |

**Preuve, mesurée le 2026-08-20 (TCK-328)** : sortie `npm run dev` → **14** `Blocked cross-origin
request to Next.js dev resource … from "127.0.0.1"` · console → **403 × 13** + WebSocket HMR en
échec · sonde d'hydratation
`Object.keys(document.querySelector('form')).some(k => k.startsWith('__react'))` → `false` sur
`127.0.0.1`, `true` sur `localhost`, même serveur, même instant · soumission réelle du formulaire →
`Page navigated to /auth/login?email=…&password=motdepasse-sonde`.

**Correctif** : `allowedDevOrigins: ['127.0.0.1', '[::1]']` dans `takussan-web/next.config.ts` —
versionné, donc valable pour tout poste sans geste local. Après : 0 message bloqué, 36 requêtes
`/_next/*` en 200, hydratation `true`, URL propre après soumission. Le LAN (`192.168.1.181`) et un
hôte tiers restent **403** : la surface n'est pas élargie.

⚠ **`[::1]` s'écrit avec ses crochets.** Next compare `new URL(origin).hostname`, qui rend `"[::1]"`.
La première version écrivait `'::1'` et laissait l'IPv6 en 403 — trouvé par sonde `Origin`, pas par
lecture.

**Second filet** : `./dev.sh doctor` nomme l'écart si la ligne disparaît, et se tait quand elle est
là (ablation jouée). Sa première version restait verte pendant sa propre ablation — elle lisait le
bloc de commentaire qui cite `allowedDevOrigins` et `127.0.0.1`, et mesurait donc sa propre
documentation. *Une garde qu'on n'a pas vue rougir n'est pas une garde.*

**À ne pas confondre avec** l'incohérence d'hôte du § *Environnement* de `takussan-web/CLAUDE.md`,
qui porte sur l'origine de l'**API** (port 8002) et sur les cookies. Axes différents, symptômes
différents. L'hypothèse « même cause » a été posée puis **écartée** : `dev.sh` imprime bien
`localhost` pour le front, donc le chemin nominal n'était pas atteint par ce défaut-ci.

**Différence avec D-48** : cette dette-là, le dépôt **pouvait** la corriger — `next.config.ts` est
versionné. D-48 vivait dans un fichier ignoré par git et ne pouvait qu'être affichée.

> **Consignée le 2026-08-20, trois jours après sa mesure, et l'écart est lui-même la leçon.** Le
> numéro `D-57` était cité par **quatre** fichiers — `dev.sh:623`, `dev.sh:833`,
> `takussan-web/CLAUDE.md:297`, `takussan-web/next.config.ts:43` — alors que
> `grep -n '^### D-57' docs/ardoise.md` ne rendait **rien**. TCK-328 avait rédigé l'entrée dans son
> propre corps sans pouvoir l'écrire ici : `docs/ardoise.md` était tenu par un autre agent au même
> moment, et son premier numéro proposé (`D-56`) avait entre-temps été pris par TCK-322. *Un
> pointeur vers une entrée qui n'existe pas coûte plus cher qu'une absence de pointeur : il envoie
> chercher, et il donne l'autorité d'un document à ce qu'on ne trouvera pas.*
>
> **Re-vérifié avant d'écrire ces lignes** : `takussan-web/next.config.ts:44` porte bien
> `allowedDevOrigins: ['127.0.0.1', '[::1]']`, et `dev.sh:641-642` porte bien la sonde `doctor`
> avec son `grep -v '^[[:space:]]*//'`. Les mesures navigateur ci-dessus sont celles de TCK-328 et
> n'ont pas été rejouées ici — elles exigent un serveur de développement et un navigateur piloté.

---

### D-55 — Le bump TypeScript 7 reste bloqué EN AMONT par `typescript-eslint` 🟡 *mesuré le 2026-08-16, re-mesuré le 2026-08-17 (TCK-323)* → [TCK-323](backlog/tickets/done/TCK-323-typescript-7-casse-le-cliquet-i18n.md)

**Ce qui est soldé, et ce qui ne l'est pas.** TCK-323 a rendu la garde i18n indépendante de
TypeScript : `scripts/i18n-scan.mjs` n'importe plus `typescript`, ses 21 tests passent sous 5 comme
sous 7, et `npm run check:i18n` rend le même compte au fichier près. **Cela ne débloque pas le
bump** — la seconde cause est ailleurs, et elle est hors de ce dépôt.

`@typescript-eslint@8.67.0`, tiré par `eslint-config-next@16.3.1`, **refuse TS 7.0 explicitement** :

```
typescript-eslint does not support TS 7.0.
See also https://github.com/typescript-eslint/typescript-eslint/issues/10940
for tracking typescript-eslint's support for TS >=7.1
```

Sa plage déclarée est `typescript >=4.8.4 <6.1.0`, et `npm ls` marque TS 7 `invalid` dans tout
l'arbre. Le support est annoncé pour **TS ≥ 7.1, pas 7.0** : rien de ce dépôt ne peut lever ce
point, il s'attend en amont — suivi sur
[typescript-eslint#10940](https://github.com/typescript-eslint/typescript-eslint/issues/10940).

**Ce qui rend cette dette instructive tient à ce qui ne l'a PAS vue.** Sous TS 7.0.2, mesuré :

| commande | verdict |
|---|---|
| `npx tsc --noEmit` | **exit 0** — TS 7 compile ce code sans une erreur |
| `npm run build` | **réussi** — 89 pages générées |
| `npm run lint` | **meurt au chargement** (la cause ci-dessus) |
| `npm run test` | **18 rouges**, tous sur `src/i18n/__tests__/i18n-scan.test.ts` (avant TCK-323) |

Les deux commandes qu'on lance d'instinct pour juger d'une montée de TypeScript passent toutes les
deux. *La compilation d'un dépôt ne dit rien de l'outillage qui l'entoure.*

**PR #182 n'est ni recréée ni rebasée toute seule** : Dependabot est en pause depuis #194.

---

## 🟠 Documentation qui ment

C'est la famille la plus dense, et la plus coûteuse à la reprise : **lire un document faux coûte plus
cher que de ne rien lire**, parce qu'on ne s'en méfie pas.

### D-14 — `CLAUDE.md` et `AGENTS.md` décrivaient deux squelettes vides ✅ *soldé le 2026-08-12*

Le premier fichier que lit tout agent affirmait *« takussan-api : skeleton vierge. Seuls
`Controller.php` (abstract) et `User.php` existent »* et *« takussan-web : scaffold vierge
(create-next-app) »*. Faux depuis **118 jours** (écrit le 2026-04-15, reformulé le 2026-04-16,
jamais corrigé malgré deux éditions ultérieures) et **308 commits**, pour un dépôt de ~166 000 lignes
applicatives.

`AGENTS.md` en portait une **copie encore plus ancienne** (sans la section sur les pièges MySQL) et
pointait vers un dossier `.Codex/commands/` inexistant.

**Soldé** : `CLAUDE.md` réécrit sur des chiffres mesurés ; `AGENTS.md` ne duplique plus rien et y
renvoie ; `takussan-api/CLAUDE.md` et `takussan-web/CLAUDE.md` créés.

### D-15 — `docs/backlog/INDEX.md` était faux à 80 % ✅ *soldé le 2026-08-12*

**213 de ses 266 entrées** rangeaient un ticket dans une section que son frontmatter contredit. Il
affichait **40 tickets à faire et 177 en review** là où les frontmatters comptaient **3 et 2**.

Le document se condamnait lui-même : il déclarait en tête *« Vue kanban projetée depuis les
frontmatters »* puis *« le maintenir à la main »*. La colonne « Review » (177 entrées) ne
correspondait à **aucune PR ouverte** — `gh pr list --state open` rend `[]`, et les 39 numéros de PR
qu'elle citait sont **tous mergés**. Le premier ticket de la colonne « Todo » — la convention
documentée pour « implémente la tâche suivante » — était `done` depuis trois mois.

Trois encodages de statut se contredisaient dans un seul document : la section, un marqueur inline
`**[review]**`, et le frontmatter.

**Soldé** : `INDEX.md` est désormais **généré** par `docs/backlog/gen-index.mjs` depuis les
frontmatters, et `docs/backlog/check-backlog.mjs` garde sa fraîcheur. Les deux tournent en CI.

### D-16 — `docs/backend-gap-report.md` est un piège ✅ *banni le 2026-08-12*

> **Traité** : bandeau de péremption en tête du document, qui nomme trois de ses affirmations
> fausses avec le chemin qui les contredit. Conservé pour son historique et sa méthode — un audit
> périmé reste un modèle d'audit.


Il se présente comme un audit systématique code-vs-spec (338 lignes, daté du 18/04/2026) et déclare
**25 fonctionnalités « ❌ non implémenté »**. **20 d'entre elles sont implémentées aujourd'hui** —
« Aucun endpoint `unpublish` n'existe » alors que `routes/api/properties.php:42` le définit,
« Dupliquer un bien ❌ » alors que la route et `PropertyPolicy::duplicate()` existent, « Aucun job de
rappel de visite » alors que `SendPropertyVisitReminders` est planifié toutes les 5 minutes.

Un agent qui le lit pour prioriser rouvre des chantiers finis.

**Action** : archiver avec un bandeau de péremption, ou re-mesurer.

### D-17 — `docs/plans/routing-layouts-roles.md` prescrit une stack révoquée ✅ *banni le 2026-08-12, supprimé le 2026-11-03* <!-- lien-mort-assumé : `git show f0304c613:docs/plans/routing-layouts-roles.md` -->

> **Traité** : bandeau de révocation, avec le tableau « il prescrit / le projet est en ».


589 lignes qui imposent **Next.js 14**, **Tailwind v3** et la palette « Takussan Heritage »
(`#022448`, `#7d5630`, `#fff8f5`) avec des « Règles absolues » (« JAMAIS de `border-b` »,
« uniquement `shadow-[0_0_40px_…]` »). Le projet est en **Next 16, Tailwind v4, palette « Lin »**
depuis TCK-129.

Le ton impératif est ce qui rend ce document dangereux : il ne se présente pas comme une piste.

### D-18 — `docs/models-spec.md` ignore 16 modèles existants ✅ *soldé le 2026-08-16* → [TCK-310](backlog/tickets/done/TCK-310-models-spec-16-modeles-absents.md)

> **Soldé le 2026-08-16 par TCK-310, et gardé.** Les 16 modèles sont documentés d'après le code et
> les migrations, et `scripts/check-models-spec.mjs` casse désormais la Repo CI si un modèle de
> premier niveau n'est mentionné nulle part dans `models-spec.md` — **prouvé par mutation** (un
> modèle ajouté sans documentation fait sortir la garde en 1) **et par ablation** (rejouée sur le
> `models-spec.md` d'avant le correctif, elle nomme exactement les 16). La dette ne pouvait pas
> rester soldée sans garde : c'est un inventaire, et *aucun inventaire tenu à la main ne reste
> juste.*
>
> Deux constats de la re-mesure valent d'être gardés :
>
> · **Le COMPTE tenait à l'unité (16 sur 62), la LISTE avait vieilli.** `BankStatement`,
>   `BankStatementLine` et `PropertyPriceHistory` figuraient dans la liste ci-dessous et étaient
>   déjà documentés ; `RoleDelegation`, `WizardDraft`, `ThresholdAlert`, `WelcomeView`,
>   `PropertyContactLead` et `PropertyReport` manquaient sans y figurer. *Deux inventaires peuvent
>   donner le même total sans décrire le même trou.*
>
> · **Le volet spatie était déjà soldé** au moment d'ouvrir le ticket, qui annonçait « 2 mentions
>   dans chaque spec ». Les quatre occurrences littérales de `spatie/laravel-permission` étaient
>   toutes au passé depuis le 2026-08-15. En revanche, un compte fondé sur cette seule chaîne
>   ratait le vrai défaut : **quatre passages présentaient le mécanisme au présent sans nommer le
>   paquet** — « rôle spatie à assigner à l'acceptation » (Invitation §48), « attache le rôle spatie
>   scopé sur `agency_id` », « les permissions par les rôles spatie » (note `UserType`), et une
>   phase 2 planifiant la « réintroduction du trait `HasRoles` », impossible puisqu'une garde CI
>   casse sur son namespace. *Compter les occurrences d'un NOM ne mesure pas la présence d'une
>   IDÉE.*

Désigné source de vérité data, il ne mentionnait **aucune** fois : `AccountDeletionRequest`,
`AlertRule`, `DataExport`, `FeatureFlag`, `IntegrationWebhookLog`, `KpiConfig`, `MaintenanceWindow`,
`NotificationDeliveryAttempt`, `PropertyContactLead`, `PropertyReport`, `ReportExport`,
`RoleDelegation`, `ScheduledTaskRun`, `ThresholdAlert`, `WelcomeView`, `WizardDraft`.

`docs/sync-passes/INDEX.md` affichait par ailleurs un statut de convergence faux (« R1–R7 toujours
non appliquées »). **Re-mesuré le 2026-08-16 : six l'étaient déjà** ; la septième (alignement de
`ConversationType`, cas `support` manquant) a été appliquée, et R4 s'est révélée **sans objet** — elle
demandait une contrainte sur une colonne `bank_statements.reference_number` qui n'a jamais existé.

### D-19 — Cinq documents cités n'existent pas ✅ *soldé le 2026-08-16* → [TCK-311](backlog/tickets/done/TCK-311-documents-perimes-et-pointeur-mort.md)

> **Soldé, et surtout MESURÉ EN CONTINU désormais.** Le dernier pointeur mort —
> `docs/claude-code-prompt-notifications.md`, cité par `models-spec.md:673` — a été retiré. Le <!-- lien-mort-assumé -->
> document n'a pas été écrit : il n'a jamais existé, et l'inventer aurait été fabriquer une source
> de vérité. La parenthèse conserve l'information utile (« approche hybride ») sans le renvoi.
>
> Le fond du problème n'était pas les cinq pointeurs, c'est que **rien ne les comptait** : la dette
> a fondu de 5 à 1 sans que personne ne l'écrive. `scripts/check-doc-links.mjs` confronte désormais
> au disque chaque chemin markdown cité par un document **normatif** (les deux specs, les ADR,
> `docs/*.md` au premier niveau, les quatre `CLAUDE.md`/`AGENTS.md`, `takussan-web/README.md`), et
> `repo-ci.yml` casse dessus. Il a trouvé son premier défaut réel dans le commit qui l'introduit :
> le déplacement de `seeding-plan.md` cassait une citation de `configuration.md`.
>
> Périmètre assumé : les archives (`docs/backlog/_archive/**` — retiré le 2026-11-03 —, `docs/sync-passes/**`) en sont
> exclues — elles portent 269 chemins morts à elles seules, et ce sont des **faits d'histoire**
> dans des pièces gelées à dessein. Une ligne qui nomme délibérément un fichier absent se déclare
> par `<!-- lien-mort-assumé -->` ; il y en a 6, toutes dans cette ardoise.

> **Re-mesuré le 2026-08-16 : il n'en reste qu'UN.** Un balayage de tous les chemins `docs/*.md`
> cités par `features.md` et `models-spec.md` ne trouve plus qu'un seul pointeur mort —
> `docs/claude-code-prompt-notifications.md`. `docs/takussan-whatsapp-implementation.md` est <!-- lien-mort-assumé -->
> toujours absent du disque mais n'est **plus cité** par les deux specs. La dette a fondu de 5 à 1
> sans que personne ne l'écrive : c'est le pendant exact de D-31, qui a grossi sans que personne ne
> l'écrive non plus.

Dont un cité par **les deux specs sources** : `docs/takussan-whatsapp-implementation.md` <!-- lien-mort-assumé -->
(`features.md:382`, `models-spec.md`, TCK-282), `docs/claude-code-prompt-notifications.md` <!-- lien-mort-assumé -->
(`models-spec.md`), et trois autres.

Un pointeur mort dans une source de vérité est une dette que M8 de pharma-rebuild a payée en vrai —
un chemin cité pendant des semaines qui n'existait pas.

### D-20 — Deux backlogs concurrents, sans arbitrage ✅ *arbitré le 2026-08-12*

> **Arbitré** : `docs/backlog-mvp/index.md` porte un bandeau qui dit que la stratégie n'a pas été <!-- lien-mort-assumé : dossier retiré le 2026-11-03 (`git show f0304c613:docs/backlog-mvp/index.md`) -->
> suivie, et ses 12 tickets passent `obsolete`. L'agrégat des `todo` sur `docs/` rend désormais 3,
> et non 15. Le raisonnement produit — WhatsApp d'abord, entrée sans authentification — est
> explicitement conservé : ce sont des arbitrages de marché, ils n'ont pas vieilli comme les
> tickets.
>
> **Retiré le 2026-11-03** : `docs/backlog-mvp/` quitte le dépôt (les 12 tickets étaient `obsolete`
> depuis l'arbitrage). Il se relit dans l'historique git, au commit `f0304c613`.


`docs/backlog/` (265 tickets) et `docs/backlog-mvp/` (12 tickets, stratégie « vertical slice / zero
auth / WhatsApp first / 5 weekends »). **Les 12 tickets du second sont tous `status: todo` alors
qu'ils décrivent des fonctionnalités livrées depuis avril.** Un outil qui agrège les frontmatters
`todo` sur `docs/` compte **15 tickets ouverts au lieu de 3**.

### D-21 — Des docblocks décrivaient un package désinstallé ✅ *soldé le 2026-08-15*

> **Déclaré soldé le 2026-08-12 sur cinq corrections. Il en restait au moins quatorze.**
>
> C'est la partie instructive de cette dette : *une dette de documentation ne se solde pas en
> corrigeant les occurrences qu'on a sous les yeux.* Les cinq premières avaient été trouvées en
> lisant le code du cutover ; les quatorze suivantes vivaient dans des fichiers que le cutover ne
> touchait pas — services d'invitation, onboarding, notifications, bootstrap super-admin. Aucune
> n'était visible depuis le diff de TCK-278, et c'est précisément pour ça qu'elles ont survécu.
>
> **Solde réel (2026-08-15, TCK-278)** — corrigés : `HostOnboardingController`,
> `Api/Agency/TeamController`, `Api/AgencyController`, `Api/LeaseDepositRefundController`,
> `Public/InvitationAcceptController`, `Notifications/SuperAdminAcceptedBroadcast`,
> `Models/Concerns/HasProfiles` (3ᵉ occurrence), `Services/Agency/AgencyUpgradeRequestService`,
> `Services/Auth/SuperAdminBootstrapService`, `Services/Auth/SuperAdminCooptationService`,
> `Services/Invitation/{Agent,Owner,ServiceProvider}InvitationService`,
> `Services/Invitation/InvitationService`, `Services/Lease/RentReviewService`,
> `Services/Onboarding/HostIndividualOnboardingService` (2 occurrences),
> `Api/UserAdminController` (formulation ambiguë : c'était le query-builder).
>
> **Le pire était `HostOnboardingController.php:61`** : « the spatie role attachment **is still the
> source of truth** for permission checks ». Pas une tournure au passé mal relue — une affirmation
> au présent, sur le mécanisme d'autorisation, dans un contrôleur d'onboarding. Un agent qui la lit
> avant d'écrire du code raisonne sur un package désinstallé.
>
> **Un cas de forme à connaître** : `AgencyUpgradeRequestService` portait deux docblocks EMPILÉS —
> le mensonge spatie détaillé, puis le correctif TCK-278 en une ligne juste dessous. PHP n'associe
> que le dernier à la méthode ; un humain lit les deux et croit le plus détaillé. Corriger en
> ajoutant un bloc, sans retirer l'ancien, ne corrige rien.
>
> Les mentions de `laravel-query-builder`, `laravel-medialibrary`, `laravel-activitylog`,
> `Spatie\Image` et `laravel-pdf` sont restées : ces paquets-là sont bien installés. Le tri s'est
> fait à la lecture, occurrence par occurrence — le seul mot « spatie » ne distingue pas un paquet
> vivant d'un paquet mort.


`spatie/laravel-permission` a été retiré par TCK-278, mais le code continue de le décrire :
`HasProfiles` se présente comme « Sister trait of HasRoles (spatie) », `LeasePolicy` parle d'« une
permission `leases.renew` (Spatie) », et `bootstrap/app.php` présente `ResolveActiveProfile` comme
« sole owner of the spatie team context » qui « locks `setPermissionsTeamId()` ».

*Le commentaire survit au code qu'il décrit — et il survit avec la même autorité qu'un commentaire
juste.*

### D-22 — La règle du montant ×100 ne vivait que dans un commentaire ✅ *écrite ET gardée le 2026-08-12*

> **Soldé, en deux temps.**
>
> **Écrite** : [ADR-0009](adr/0009-montant-decimal-entier-a-la-frontiere.md), et principe non
> négociable n°3 de `CLAUDE.md`.
>
> **Gardée** : `tests/Feature/Api/PaymentAmountScaleTest.php` éprouve la chaîne complète — ce que
> `PaymentGatewayService` multiplie, chaque driver XOF le redivise, et le fournisseur reçoit
> exactement le montant de la base. **Prouvé par mutation** : retirer `/ 100` des deux drivers fait
> rougir les deux cas.
>
> **Le troisième cas est celui qui compte le plus.** Un correctif naïf — « on divise partout » —
> passerait les deux premiers au vert **et casserait la facturation SaaS**, qui est en USD, une
> devise à deux décimales dont le fournisseur attend de vrais centimes. Sans ce cas, on ne saurait
> pas distinguer une règle juste d'une règle appliquée partout. Vérifié aussi par mutation : il
> reste vert quand les deux autres rougissent, ce qui est le comportement attendu.
>
> **Ce que la mesure a trouvé au passage** : `PaymentDriverTest::test_orange_money_driver_initiate_calls_api`
> n'assertait que le `transactionId`. Le montant transmis à Orange Money n'était vérifié **par
> rien** — seul Wave l'était, et par accident.


**XOF n'a pas de sous-unité.** Le montant est décimal en base et devient un entier ×100 à la
frontière du driver de paiement — chaque driver local doit donc **re-diviser par 100**. Cette règle
n'est écrite dans **aucune spec** : sa seule trace est un commentaire de code.

C'est un piège actif : un nouveau driver de paiement écrit sans elle facture **cent fois trop**, ou
cent fois trop peu. Classé P0 malgré son apparence documentaire.

### D-23 — La duplication d'autorisation PHP↔TS n'était gardée par rien ✅ *gardée le 2026-08-12 — et la garde a trouvé un trou*

> **Gardée** : `scripts/check-pro-routes.mjs` vérifie que toute route de `PRO_ROUTES` est gardée
> côté serveur, et tourne dans `repo-ci.yml`. Prouvée par mutation, dans les deux sens — écart
> retiré de l'allowlist → rouge, allowlist devenue périmée → rouge aussi.
>
> **⛔ CORRECTION du 2026-08-15 — deux affirmations de cette entrée étaient fausses, et la seconde
> l'était depuis trois mois.**
>
> 1. « `DashboardController` ne porte aucun `AgencyKindGuard` » — **faux depuis le 2026-05-12**.
>    Le contrôleur qui sert `/api/dashboard/agency` s'appelle `DashboardAgencyController`
>    (`routes/api/dashboard.php`), et il abort en 403 sur `kind !== Standard`, avec un test qui le
>    prouve (`DashboardAgencyTest::test_individual_agency_admin_receives_403`). L'affirmation
>    venait d'un grep sur la chaîne `AgencyKindGuard` — **le faux négatif par recherche de jeton
>    que cette même entrée passe dix lignes à documenter, commis un étage plus bas.** Une garde
>    écrite en ligne ne porte pas le nom du helper.
> 2. « Les quatre écarts sont nommés dans `ECARTS_ASSUMES` » — la map est **vide**, et c'est
>    l'état sain revendiqué par le script lui-même.
>
> **Refermé par TCK-284, le 2026-08-15** : la décision produit a été prise (le carnet de
> propriétaires est réservé aux agences `standard` — TCK-256 confirmé, et la règle est désormais
> écrite dans `docs/features.md` §1.12, ce qu'elle n'avait jamais été) ; `GET /api/owners` porte
> `AgencyKindGuard`, prouvé par `OwnerProfileListingTest` ; les KPI et les alertes de seuil, que
> **aucune** spec ni aucun ticket ne réserve, sont sortis de `PRO_ROUTES` et de leurs pages. Il
> reste 7 routes, gardées 7/7. Le message vert du script n'énumère plus un état de l'API qu'il ne
> mesure pas : il annonce sa portée.
>
> **Ce qu'elle a trouvé à sa première exécution.** `pro-features.ts` affirmait, dans un
> commentaire, que *« the pages themselves redirect to `/app` server-side, which is the ultimate
> gate »*. Mesuré : **vrai pour 5 routes sur 9**. Les quatre routes `/app/*` —
> `/app/overview/kpis`, `/app/overview/alerts`, `/app/overview/agency`, `/app/owners` — affichaient
> un cadenas dans la barre latérale **sans aucune garde serveur**. Le cadenas n'empêchait que le
> clic ; une URL tapée à la main passait.
>
> **⛔ CORRECTION du 2026-08-12 (soir) — la mesure ci-dessous était FAUSSE.** Une revue de code a
> établi que les quatre routes `/app/*` **sont** gardées côté serveur : elles écrivent le test
> **en ligne** (`if (agency.kind !== 'standard') redirect('/app')`) au lieu d'appeler le helper.
> La garde ne cherchait que la chaîne `ensureStandardAgencyOrRedirect` : elle a rendu un faux
> négatif avec l'autorité d'une mesure, et le cadenas a été retiré devant des pages qui gardent.
> **Rétabli** — les 9 routes sont dans `PRO_ROUTES`, la garde reconnaît les deux formes et refuse
> de conclure au doute. *Une garde qui cherche un JETON ne mesure pas la PROPRIÉTÉ* : c'est
> l'anti-patron que cette ardoise documente partout, commis par l'ardoise elle-même.
>
> *Ce qui suit était le raisonnement d'origine. Conservé : il montre comment un faux négatif se
> propage en décision.*
>
> ~~**RÉSOLU le 2026-08-12 — et pas dans le sens attendu.**~~ La mesure du backend a tranché la
> question : les endpoints des quatre routes (`KpiConfigController`, `ThresholdAlertController`,
> `owners`, `DashboardController`) **ne portent aucun `AgencyKindGuard` non plus**. La restriction
> n'existait donc **nulle part** — ni page, ni API : elle n'avait jamais été un comportement,
> seulement une promesse d'interface. Arbitré (TCK-284) : **le cadenas était l'erreur**. Les quatre
> entrées sont sorties de `PRO_ROUTES`, `ECARTS_ASSUMES` est vide, la garde est stricte à 5/5.
> Aucun accès n'a été retiré à personne.
>
> *Ce qui suit est le raisonnement qui avait fait suspendre le correctif — conservé parce qu'il
> reste juste, et qu'il explique pourquoi la réponse n'était pas mécanique :*
>
> **Le correctif n'a PAS été appliqué d'emblée, et c'était délibéré.** `ensureStandardAgencyOrRedirect` vise
> *tout* porteur d'`agency_id` dans une agence `individual`, alors que `isProRouteLocked` ne
> cadenasse que les `agency_admin` : **les deux règles n'ont pas le même périmètre**. Poser la
> garde telle quelle redirigerait aussi les agents et les propriétaires, à qui rien n'a jamais été
> refusé — une régression fonctionnelle déguisée en correctif de sécurité. L'arbitrage est un
> **choix produit**, et il est écrit dans **TCK-284**.
>
> ~~Les quatre écarts sont nommés dans `ECARTS_ASSUMES`.~~ — **faux, cf. la correction du
> 2026-08-15 en tête d'entrée : la map est vide.** Une allowlist est une **dette datée**, pas
> une exemption : la garde échoue aussi le jour où une entrée y devient périmée.


`src/lib/access/server-guards.ts` porte un jumeau PHP, assumé dans un commentaire (« Backend twin of
`lib/access/server-guards.ts` »). **Aucun test, aucune garde CI ne vérifie que les deux
implémentations restent d'accord.** Une règle d'autorisation rendue à deux endroits et tenue à un
seul est le motif le plus tenace de ce genre de duplication.

### D-24 — La règle « le front possède le texte affiché » est une intention 🟢 *quasi soldée le 2026-08-22 — 0 occurrence non justifiée ; restent une décision produit et une relecture wolof* → [TCK-286](backlog/tickets/done/TCK-286-i18n-textes-en-dur.md) · [TCK-292](backlog/tickets/done/TCK-292-i18n-reste-du-parc.md) · [TCK-347](backlog/tickets/done/TCK-347-formatage-nombres-et-dates-suit-la-locale.md)

> ## État au 2026-08-22 — la règle est devenue un état, à deux réserves près
>
> | | 2026-08-15 | 2026-08-17 | 2026-08-20 | **2026-08-22** |
> |---|---:|---:|---:|---:|
> | fichiers portant du texte en dur | 431 | 291 | 40 | **0 non justifié** |
> | occurrences | 3 735 | 2 761 | 91 | **0 tolérée · 78 excusées** |
> | clés `wo` manquantes | 88 | 70 | 0 | **0** (sur 5 013 clés `fr`) |
> | tests front | ~810 | ~810 | 1 160 | **1 328** |
>
> **Ce qui a débloqué la dernière marche n'était pas de traduire davantage.** Les 91 occurrences
> restantes du 2026-08-20 étaient tenues par un **cliquet par fichier**, qui TOLÈRE sans jamais
> JUSTIFIER. *Un cliquet dit « pas plus qu'hier ». Il ne dit jamais « et voici pourquoi ces
> onze-là sont légitimes ».* La garde a reçu un mécanisme d'exceptions ÉCRITES — 41 entrées,
> chacune avec sa famille et sa raison, chacune vérifiée contre un site réel, et la garde rougit
> quand une exception cesse d'y correspondre. Sa sortie distingue désormais **excusé** de
> **toléré**.
>
> ⚠️ **Et le triage a trouvé 5 occurrences qui n'étaient PAS des faux positifs** — dont
> `'Users fetch failed'`, que le super-admin lisait littéralement à l'écran dans les trois langues.
> C'était exactement le piège que TCK-292 avait déjà payé une fois (`new ApiError(401, {message:
> 'no token'})`), une couche plus haut. *« Ça ressemble à du technique donc ça ne s'affiche pas »
> est une hypothèse à vérifier, pas un classement.*
>
> **Ce qui reste ne se code pas** : une décision produit sur deux mots (`shop` → « Commerce »,
> `resort` → « Complexe »), et une relecture du wolof par un locuteur — la parité est exacte et
> **muette sur la justesse**. Le formatage des nombres et des dates, figé en `fr-SN` quelle que
> soit la locale, est sorti dans **TCK-347** : traduire les libellés ne le corrige pas, et un
> anglophone lit des libellés anglais avec des nombres au format français.
>
> **Mise à jour du 2026-11-16 — le formatage est levé par
> [TCK-347](backlog/tickets/done/TCK-347-formatage-nombres-et-dates-suit-la-locale.md).** Les montants (cartes, puces
> de prix, carte, comparateur, réservation, historique de prix, baux) et le calendrier des sélecteurs de date
> suivent la langue active (`fr` → `fr-SN`, `en` → `en-GB`, `wo` → `fr-SN`). Deux sites hors de la liste du ticket
> formatent encore un montant sans la langue : `PropertyShareDialog.tsx` et `PropertyContactActions.tsx`. Restent
> aussi la décision produit et la relecture du wolof, en pause.

**Mesuré par AST le 2026-08-15 : 431 fichiers portaient 3 735 occurrences de texte affiché en dur.**

> Les chiffres qu'affichait cette dette — « 1376 clés `fr`/`en`, 1265 `wo` », « 82 fichiers sur
> 875 » — étaient **faux, et recopiés de TCK-286 sans être vérifiés**. Le premier comptait les
> NŒUDS de l'arbre JSON (feuilles + objets intermédiaires) et non les clés traduisibles : il y en
> avait 1 072 en `fr`/`en` et 976 en `wo`. Le second mêlait les fichiers de test. Surtout,
> « les trois dictionnaires sont complets » était faux : **`wo` accusait 96 clés de retard**,
> masquées par le deep-merge de `src/i18n/request.ts:95-101`, et personne ne l'avait jamais vu.

**Ce qui est fait (TCK-286).** Une garde mesure désormais l'écart : `takussan-web/scripts/check-i18n.mjs`,
branchée dans `web-ci.yml` — parité EXACTE des clés entre les trois locales (`en` tenu à 0 clé
manquante, `wo` sous cliquet décroissant) et cliquet PAR FICHIER sur le texte en dur. Un premier lot
a vidé les 22 fichiers les plus vus : coquille de navigation, états d'erreur, tunnel
d'authentification — 193 occurrences déplacées, en `fr`, `en` ET `wo`.

**Ce qui reste (TCK-292).** 409 fichiers, 3 542 occurrences, découpées en douze lots chiffrés, plus
88 clés wolof manquantes. Le compte se prend à la source, jamais ici :
`cd takussan-web && node scripts/check-i18n.mjs --report`.

**Ce que la garde ne voit pas**, et qu'elle écrit dans sa propre sortie : les gabarits interpolés
(`` `Bonjour ${nom}` ``) et les props de composants maison hors whitelist. Son total est un
**plancher**, jamais un inventaire.

### D-25 — Divers documents périmés ✅ *soldé le 2026-08-16* → [TCK-311](backlog/tickets/done/TCK-311-documents-perimes-et-pointeur-mort.md)

> **Soldé — et deux lignes de l'inventaire ci-dessous étaient fausses**, ce qui est le vrai
> enseignement : *un inventaire se re-mesure avant d'être utilisé, jamais lu.*
>
> - `features-by-actor.md` → **dérivé**, plus maintenu à la main. `docs/gen-features-by-actor.mjs`
>   le régénère depuis `features.md` (231 lignes → 279 placements), et `--check` casse la CI s'il
>   dérive. Le supprimer était exclu : **quatre tickets `done` le citent en `spec_refs`**, et
>   `check-backlog.mjs` aurait rougi.
> - `seeding-plan.md` → déplacé en `docs/plans/2026-04-18-seeding-annee-activite.md`, avec un
>   bandeau « plan exécuté ». Il porte des volumétries et une stratégie de backfill de
>   l'`activity_log` **écrites nulle part ailleurs** : le supprimer aurait perdu le raisonnement.
>   *Son bandeau annonçait « 38 seeders » — faux : il y en a **42** (`extends Seeder`, mesuré).
>   Un compte recopié à la main, faux comme tous les comptes recopiés à la main.*
> - `admin-qa.md` → **la portée était plus large que « 2 occurrences de `/admin/roles` »** (il y en
>   avait 3). Le document faisait tester **quatre surfaces supprimées par TCK-278** : la page
>   `/admin/roles`, `POST /api/roles`, `POST /api/roles/{role}/permissions` et
>   `POST /api/users/{user}/roles`. Il annonçait aussi une sidebar admin qui n'existe pas
>   (« Utilisateurs », « Rôles & Permissions »). Un testeur aurait remonté six ❌ dont aucun n'était
>   un défaut. §5 réécrite sur le mécanisme réel (profils polymorphes, `PUT users/{user}/role`).
> - `2026-05-10-onboarding-discovery-design.md` → `status: implemented`, ses dix tickets vérifiés
>   un par un.
> - `takussan-web/README.md` → vrai README. Le template promettait la police **Geist** et un
>   déploiement **Vercel** : ce projet utilise Bricolage/DM Sans et se déploie sur un VPS.
> - Images → **retirées du HEAD, historique NON réécrit** (décision écrite dans
>   `design-audit-2026-05-09.md`, avec la commande `git show` qui les restitue). *« Commitées par
>   accident » était faux : `docs/image.png` était **cité** par `design-audit-2026-05-09.md` et par
>   TCK-242.* Le vrai défaut n'était pas le poids — retirer du HEAD n'allège aucun `git clone` —
>   mais que ces captures montrent la **palette bleue révoquée** avant TCK-129 et se lisaient, dans
>   `docs/`, comme l'état courant de l'interface.

> **Re-mesuré le 2026-08-16 : 7 → 5.** `docs/configuration.md` a été **corrigé** sur sa
> contradiction Meilisearch (§1 dit désormais « driver `meilisearch` sur TOUS les environnements,
> CI comprise ») — le retirer de la liste. Les autres tiennent : `admin-qa.md` fait toujours tester
> `/admin/roles` (2 occurrences), `takussan-web/README.md` est toujours le template
> `create-next-app`, et les deux images pèsent toujours **4,0 Mo**.
>
> ⚠️ **Attention à `features-by-actor.md` et `seeding-plan.md` : ils portent désormais un bandeau
> d'avertissement, et ce n'est PAS une correction.** Le bandeau a rendu le mensonge honnête, il ne
> l'a pas retiré — un lecteur pressé qui voit « ⚠️ MIROIR DÉSYNCHRONISÉ » en tête de fichier peut
> tout aussi bien lire la suite et l'appliquer.

- `docs/features-by-actor.md` se déclare « vue miroir de `features.md` » mais est gelé au
  2026-04-14, alors que `features.md` a évolué six fois depuis.
- `docs/seeding-plan.md` décrit l'état **antérieur** à l'implémentation (« le seeding actuel est <!-- lien-mort-assumé : déplacé en docs/plans/, cf. le bandeau de solde ci-dessus -->
  minimal… 3 seeders ») alors que 38 seeders sont en place.
- `docs/configuration.md` **se contredit lui-même** sur Meilisearch : §1 « driver `collection` par
  défaut », §3.6 « Meilisearch sur TOUS les environnements », §5.1 « (Optionnel) ».
- `docs/qa/admin-qa.md` fait tester une page `/admin/roles` qui n'existe pas.
- `docs/plans/2026-05-10-onboarding-discovery-design.md` (ex-`docs/superpowers/specs/`, déplacé le 2026-11-03) porte `status: draft` alors que
  les 10 tickets qu'il pilote sont tous `done`.
- `takussan-web/README.md` est resté le **template create-next-app par défaut**.
- `docs/image.png` (2,99 Mo) et `docs/image copy.png` (1,19 Mo) sont versionnés — **53 % du poids de
  `docs/`** — pour des captures commitées accidentellement.

### D-45 — La compétence d'implémentation décrivait **un autre projet** ✅ *soldé le 2026-08-15*

`.agent/skills/implementing-specs/SKILL.md` est le fichier que tout agent lit **avant d'écrire la
première ligne de code d'un ticket** — c'est lui qu'invoquent `/implement-spec` côté `.claude/commands/`
comme côté `.windsurf/workflows/`. Sa Phase 4, « Respect the architecture », prescrivait ceci
(version `HEAD` avant correctif, lignes 112-114) :

```
- **Backend**: … Permissions use `spatie/laravel-permission`. …
- **Frontend**: Standalone components (no NgModules). Services in `core/services/http/`.
  PrimeNG 21 + Tailwind 4. Template control flow uses `@if` / `@for` / `@switch`.
  Auth token in `AuthService.authToken` (static).
- **API base URL (dev)**: `http://127.0.0.1:8002`. Frontend runs on port 4201.
```

**Ce n'est pas une documentation périmée, c'est la documentation d'un projet différent.** Composants
standalone, `NgModules`, contrôle de flux `@if`/`@for`/`@switch`, PrimeNG, un service HTTP dans
`core/services/http/`, un `AuthService.authToken` statique, le port 4201 : c'est **Angular**. Le
frontend de ce dépôt est **Next.js 16 / React 19**, App Router, primitives shadcn `base-nova` sur
`@base-ui/react`, sur le port 3000. Il n'existe dans ce dépôt ni Angular, ni PrimeNG, ni Radix. Et
`spatie/laravel-permission` est **désinstallé** depuis TCK-278, avec une garde CI qui casse sur ses
imports — le fichier prescrivait donc d'écrire du code que la CI refuse.

**Et il portait la deuxième faute par-dessus la première** : ses étapes 7 et 19 (lignes 92 et 165)
disaient *« Move the ticket bullet from the `📋 Todo` section to `🚧 Doing` »* et *« Move the ticket
from `🚧 Doing` to `👀 Review` »* — **le déplacement à la main de puces dans `INDEX.md`, qui est
généré**. C'est mot pour mot la pratique qui a rendu l'index faux sur 213 de ses 266 entrées (D-15),
prescrite par le document qu'on lit pour bien faire.

*Une documentation périmée fait perdre du temps. Une documentation d'un autre projet fait écrire du
code faux avec confiance* — et celle-ci se lisait au moment exact où l'agent cherche quoi respecter.
On ne peut pas la dater comme D-14 : elle n'a jamais été juste pour ce dépôt.

**Preuve** : `git show HEAD:.agent/skills/implementing-specs/SKILL.md` lignes 92, 112-114, 165 ·
`.claude/commands/implement-spec.md:5` et `.windsurf/workflows/implement-spec.md:5` désignent tous
deux ce fichier · absence de toute dépendance Angular/PrimeNG dans `takussan-web/package.json`.

**Soldé** : la Phase 4 est réécrite sur le backend et le frontend **réels** (profils polymorphes et
`MembershipCapabilityResolver`, App Router, `base-nova`, le piège du préfixe `/api`, ports 8002/3000),
les étapes 7 et 19 prescrivent `node docs/backlog/gen-index.mjs`, et le fichier porte désormais un
encadré qui **date sa propre erreur** et tranche le conflit à l'avance : *« si cette section
contredit le code, le code gagne et ce fichier est le bug ».*

### D-46 — Deux répertoires de compétences concurrents, `.agent/` et `.agents/` ✅ *soldé le 2026-08-16* → [TCK-303](backlog/tickets/done/TCK-303-arbitrer-agent-vs-agents.md)

> **Cette entrée a été RE-MESURÉE le 2026-08-16 avant d'être soldée, et elle se contredisait
> elle-même.** Son tableau ci-dessous décrivait une divergence « en croix » — chacun juste là où
> l'autre est faux — pendant que son propre dernier paragraphe écrivait *« la ligne RBAC l'est
> depuis le 2026-08-15 (cf. D-45) »*. Les deux ne pouvaient pas être vrais ensemble. Le tableau
> avait cessé d'être exact **la veille**, et personne ne l'avait remonté jusqu'à lui.
>
> Le coût ne s'est pas arrêté là : TCK-303 a été rédigé le 2026-08-16 en recopiant le tableau, et
> **en laissant tomber la phrase qui le corrigeait**. Le ticket a donc prescrit de « corriger
> l'affirmation `spatie/laravel-permission` dans la compétence qui fait foi » — une correction déjà
> faite — et surtout d'aller **récupérer dans `.agents/` une ligne qui n'y était plus la meilleure**.
> *Une entrée d'ardoise qui se contredit ne se lit pas en entier : on en recopie la moitié la plus
> frappante, et la moitié qui rectifie meurt là.* Le tableau d'origine est conservé plus bas, daté,
> parce que c'est lui l'objet de la leçon.

Les deux étaient suivis par git — **646 fichiers** dans `.agent/`, **602** dans `.agents/` — et
personne n'avait jamais arbitré lequel fait foi.

**Ce que la re-mesure du 2026-08-16 a établi** (`diff -rq .agent/skills .agents/skills`) : **deux
fichiers seulement différaient, et `.agent/` gagnait sur les deux, sur tous les points.**

| Fichier | `.agent/` (chargé) | `.agents/` (mort) |
|---|---|---|
| `.agent/skills/implementing-specs/SKILL.md` | ✅ RBAC juste (`MembershipCapabilityResolver`, garde CI, dette D-21) · ✅ INDEX généré · ✅ pile front juste (Next 16, `base-nova`) | ✅ RBAC juste · ❌ INDEX *« Move the ticket bullet »* · ❌ **front d'un autre projet** : *« Standalone components (no NgModules) »*, *« PrimeNG 21 »*, port 4201 |
| `.agent/skills/writing-specs/SKILL.md` | ✅ *« `INDEX.md` is **GENERATED** »* + champ `wave` requis | ❌ *« Add a new bullet line to the correct section »* |

**La divergence en croix a bien existé — elle a duré trois mois, et elle était soldée depuis la
veille.** L'histoire se lit dans `git log` :

```
33ce4f69  2026-05-18  la correction RBAC est écrite dans .agents/  ← la copie que personne ne charge
a9524604  2026-08-15  .agent/ est réécrit : RBAC, INDEX et pile front  ← la croix disparaît (D-45)
e53ce847  2026-08-16  TCK-303 est rédigé en décrivant l'état d'avant a9524604
```

C'est le cœur de la dette, et il reste entier : **quelqu'un a su, a écrit juste, et l'a écrit dans
le répertoire mort.** Pendant trois mois, tout agent qui implémentait un ticket a lu qu'il fallait
employer `spatie/laravel-permission` — un paquet désinstallé sur lequel `api-ci` casse à l'import.
Aucune erreur, aucun lint, aucune CI ne l'a signalé. *Un répertoire mort n'est pas inerte : il
absorbe les corrections.*

<details>
<summary>Le tableau d'origine, écrit le 2026-08-15 et faux à partir du même jour</summary>

| Fichier | `.agent/` (celui que le dépôt utilise) | `.agents/` (celui que personne ne lit) |
|---|---|---|
| `skills/implementing-specs/SKILL.md` | ❌ *« Permissions use `spatie/laravel-permission` »* | ✅ *« Permissions sont résolues par `MembershipCapabilityResolver` à partir des profils polymorphes (TCK-278, Règle 5) »* | <!-- lien-mort-assumé : suffixe commun aux deux racines de l'en-tête, pas un chemin -->
| `skills/writing-specs/SKILL.md` | ✅ *« `INDEX.md` is **GENERATED** — never edit it by hand »* + champ `wave` requis | ❌ *« Add a new bullet line to the correct section »*, *« `INDEX.md` is part of the deliverable »* | <!-- lien-mort-assumé : suffixe commun aux deux racines de l'en-tête, pas un chemin -->

La chaîne *« Permissions use `spatie/laravel-permission` »* a réellement existé, à
`.agent/skills/implementing-specs/SKILL.md:112`, jusqu'à `a9524604` inclus —
`git show a9524604^:.agent/skills/implementing-specs/SKILL.md | grep -n permission` la rend encore.
Elle n'existe plus nulle part dans le dépôt depuis le 2026-08-15.

</details>

**Et rien ne désigne `.agents/`.** Les quatre points d'entrée pointent tous vers `.agent/` :

```
.claude/commands/implement-spec.md   → .agent/skills/implementing-specs
.claude/commands/write-spec.md       → .agent/skills/writing-specs
.windsurf/workflows/implement-spec.md → .agent/skills/implementing-specs
.windsurf/workflows/write-spec.md    → .agent/skills/writing-specs
```

Un `grep -rn '\.agents/'` sur tout le dépôt, `.agents/` exclu, ne rend que **deux** occurrences, et
ce sont des **faux positifs** : une phrase générique sur la découverte de compétences, dans un
document de référence livré par le greffon `bmad-distillator`, présente à l'identique sous
`.claude/skills/` et `.windsurf/skills/`. **Aucun fichier de ce dépôt ne référence `.agents/`.**

**L'inventaire des présences, recompté le 2026-08-16** — l'entrée annonçait « 15 compétences », le
ticket « sept » ; le compte est **13**. `.agent/skills/` en porte 27, `.agents/skills/` 15, dont 14
communes :

| Lot | Compte | Sort |
|---|---|---|
| Uniquement dans `.agent/` | **13** (`test-driven-development`, `systematic-debugging`, `verification-before-completion`, `using-git-worktrees`, `brainstorming`, `writing-plans`…) | conservées |
| Communes, `wds-*` | 12 | identiques ; posées par l'installateur du greffon |
| Communes, écrites ici | 2 (`implementing-specs`, `writing-specs`) | version `.agent/`, strictement meilleure |
| Uniquement dans `.agents/` | **1** (`source-command-sync-specs`) | **rien à sauver** — voir ci-dessous |

`source-command-sync-specs` avait l'air d'être le seul contenu propre au répertoire mort. C'est une
**copie mécanique de `.claude/commands/sync-specs.md`**, corps identique à deux détails près : un
préambule de conversion (*« Use this skill when the user asks to run the migrated source command »*)
et un `Co-Authored-By: Codex` là où la source vivante écrit `Claude`. La source est chargée, et hors
périmètre du ticket. *Le seul fichier qu'une suppression en bloc aurait pu faire perdre était lui
aussi une copie périmée d'un fichier vivant.*

`.agent/` porte en outre `AGENTS.md`, `INSTALL.md`, `agents/`, `tests/` et `workflows/`, absents de
`.agents/`.

**Le coût n'est pas les 602 fichiers dupliqués, c'est le doute.** Un contributeur qui corrige une
compétence a une chance sur deux de la corriger dans le répertoire que personne ne charge — et
aucune erreur, aucun lint, aucune CI ne le lui dira. C'est déjà arrivé, une fois au moins, sur la
ligne d'autorisation : la meilleure preuve qu'un répertoire mort n'est pas inerte.

**Preuve** : `git ls-files .agent | wc -l` → 646 · `git ls-files .agents | wc -l` → 602 ·
`diff -rq .agent/skills .agents/skills` → 2 fichiers différant, le reste en écarts de présence ·
`git grep '\.agents/' -- . ':!.agents'` → 2 hits, tous deux dans
`skills/bmad-distillator/resources/distillate-format-reference.md:188`.

**Soldé le 2026-08-16 (TCK-303)**, en trois temps délibérément séparés dans l'historique :

1. **La garde d'abord, rouge.** `scripts/check-skills-dir.mjs`, branché dans `repo-ci.yml`, a été
   commité *pendant que `.agents/` existait encore* — il sortait en 1 sur ses trois compétences.
   L'historique montre donc le rouge, puis le vert, et non une garde née verte dont personne ne
   sait ce qu'elle attrape.
2. **La suppression ensuite**, en un commit lisible : 602 fichiers, aucun contenu à fusionner —
   établi fichier par fichier avant d'y toucher, pas déduit du fait que `.agents/` était mort.
3. **`CLAUDE.md` dit désormais lequel fait foi.** Aucun document d'entrée ne le disait : les quatre
   points d'entrée le montraient par leurs liens, ce qui n'est lisible qu'après enquête.

La garde ne cherche pas « est-ce que `.agents/` est revenu » — ce serait mesurer une ressemblance
avec le dernier bug, et le prochain arbre s'appellera `.codex/` ou `.cursor/`. Elle vérifie deux
propriétés : **unicité** (aucune compétence écrite ici hors de `.agent/skills/`) et **non-vacuité**
(le canonique porte bien les deux compétences que les points d'entrée citent nommément) — parce
qu'« aucune copie parasite » n'est pas « la bonne copie ». « Écrite ici » se mesure par l'absence de
préfixe de fournisseur (`bmad-`, `wds-`), et non par une liste de noms qui serait fausse au prochain
ajout. **Prouvée par mutation**, quatre fois : réintroduction de `.agents/` → rouge ; création d'un
`.codex/skills/` que la garde n'avait jamais vu → rouge ; amputation du canonique → rouge ; ajout
d'un arbre de fournisseur hors canonique → **vert**, le contrôle négatif qui montre qu'elle ne
rougit pas sur du légitime. Le déclencheur de `repo-ci.yml` n'énumère aucun nom non plus
(`**/skills/**`, `**/SKILL.md`) : une PR qui n'ajouterait qu'un répertoire inédit ne déclenchait
aucune des lignes existantes, et la garde serait restée muette sur le seul défaut qu'elle existe
pour voir.

Deux répertoires de compétences à la racine, c'était le même défaut que deux fichiers d'instructions
divergents (D-14) : *un mensonge qui attend son lecteur.*

---

## 🟡 Couverture de tests

> **Les quatre entrées de cette section sont couvertes par [TCK-285](backlog/tickets/done/TCK-285-couverture-tests-services-policies.md)**, qui les ordonne par coût d'un défaut plutôt que par volume : policies d'abord (isolation multi-agence), puis webhooks (surfaces non authentifiées), puis commandes destructrices, puis services.

> ### ⚠ D-26 à D-29 étaient FAUX — mesurés le 2026-08-15, corrigés ci-dessous
>
> Les quatre entrées annonçaient des trous comptés par **grep de nom de classe dans `tests/`**. Ce
> n'est pas une mesure de couverture, et ce n'en est même pas une approximation : *une policy
> s'exerce par `$this->authorize()` dans un test HTTP, jamais par son nom ; un contrôleur s'exerce
> par son URI.* La métrique choisie ne pouvait pas voir ce qu'elle prétendait compter.
>
> **La mesure réelle**, suite entière relancée sous xdebug le 2026-08-15 :
>
> ```bash
> XDEBUG_MODE=coverage php -d xdebug.mode=coverage vendor/bin/phpunit --coverage-text
> ```
>
> **2056 tests, 6497 assertions, OK en 9 min 09 s — et 83,16 % des lignes de `app/` sont
> exécutées** (20384/24512 ; méthodes 64,45 %, classes 41,05 %).
>
> L'erreur allait **dans les deux sens**, ce qui est le pire cas : elle annonçait absents des tests
> dédiés qui existaient depuis avril, et comptait pour couverts des chemins jamais exécutés. Le
> détail par entrée est dans chacune ci-dessous.
>
> **Ce que la couverture de lignes ne dit toujours pas** : qu'une assertion existe. Une méthode à
> 100 % de lignes peut n'être exercée que comme effet de bord d'un autre test. Les conclusions du
> type « X est couvert » signifient « X est **exécuté** ». C'est pourquoi TCK-285 exige que chaque
> test livré soit **prouvé par ablation** — casser le code sous test et vérifier que le test rougit.
> Cette exigence a trouvé, le jour même, deux gardes redondantes dont aucune ablation simple ne
> faisait rougir quoi que ce soit : *un test vert ne prouve rien tant qu'on n'a pas vu ce qui le
> rend rouge.*

2052 tests backend et 802 frontend, tous verts **au repos** (cf. D-44 et D-30bis : les deux suites
rougissent sous charge, et « au repos » n'était écrit nulle part) — mais la couverture est très
inégale, et les trous sont concentrés là où ça compte.

### D-26 — La couche services est le trou principal ✅ ❌ *chiffre faux, corrigé le 2026-08-15 — le trou réel livré par [TCK-285](backlog/tickets/done/TCK-285-couverture-tests-services-policies.md), le code mort par [TCK-307](backlog/tickets/done/TCK-307-supprimer-dsl-scopefilter-mort.md)*

> **Le trou annoncé n'existe pas là où il était annoncé.** La couche services est à **~83 % de
> lignes exécutées**. Le « 81 des 148 services jamais nommés » venait d'un grep de nom de classe :
> un service s'exécute par injection dans un contrôleur, pas en étant cité.
>
> **`PropertyService`, cité ici comme cœur métier à tester, est du CODE MORT** : zéro appelant dans
> `app/`, 0/19 lignes. Il fallait le supprimer, pas le tester.
>
> **Et il ne l'a pas été.** Re-vérifié le 2026-08-16 : `app/Services/Model/PropertyService.php`
> existe toujours, toujours sans appelant. Le constat était juste, la conclusion aussi, et rien ne
> s'est produit — *une dette nommée dans un document n'est pas une dette prise en charge.*
>
> ✅ **Supprimé le 2026-08-17** par [TCK-307](backlog/tickets/done/TCK-307-supprimer-dsl-scopefilter-mort.md).
> L'inventaire a couvert le dépôt entier — pas seulement `app/` — et les résolutions par conteneur,
> injections par type et références en chaîne : **la classe n'était nommée nulle part sauf dans sa
> propre déclaration.** Elle n'apparaît même pas dans `tests/impact-map.json`, ce qui confirme le
> « 0/19 lignes » par un second chemin : aucun test ne l'a jamais traversée.
>
> **Ce qui était réellement muet, et que TCK-285 a livré** : le pipeline de rapprochement bancaire
> (`ParseBankStatementJob::handle` 0/52, `MatchBankStatementJob::handle` 0/18,
> `ReconciliationMatcher` 0/85 — **155 lignes de logique d'argent** neutralisées par un
> `Queue::fake()`), `PaymentSearchService` (0/62), `ReconciliationManager::unmatch` (0/26),
> `ExportDataService::scopeToActor` (14/31) et `RoleDelegationService::activate`/`::expire` (0/12
> chacun).

**81 des 148 services ne sont jamais nommés dans `tests/`** ; seuls 28 ont un test dédié. Cela inclut
le cœur métier : `BookingService`, `PropertyService`, `LeasePaymentService`, `InvoiceService`,
`PayoutService`, `InventoryService`.

### D-27 — L'autorisation est très peu testée directement ✅ ❌ *chiffre faux, corrigé le 2026-08-15 — chemins de refus livrés par [TCK-285](backlog/tickets/done/TCK-285-couverture-tests-services-policies.md), `WizardDraftPolicy` morte traitée par [TCK-307](backlog/tickets/done/TCK-307-supprimer-dsl-scopefilter-mort.md)*

> **Les 16 policies sont exécutées, sauf une.** Mesuré : seule `WizardDraftPolicy` est à 0 — et
> parce que `WizardDraftController` ne l'appelle **jamais** (il filtre par
> `where('user_id', …)`). C'est une policy morte enregistrée par auto-discovery, pas une policy non
> testée : lui écrire un test serait écrire un test qui ne garde rien.
>
> ✅ **Supprimée le 2026-08-17** par [TCK-307](backlog/tickets/done/TCK-307-supprimer-dsl-scopefilter-mort.md).
> L'inventaire a cherché les `Gate::allows()`/`Gate::authorize()`/`can()` qui l'auraient atteinte
> **sans la nommer** — l'auto-discovery rend ce cas possible : zéro. Le choix « supprimer ou
> câbler » a été tranché en faveur de la suppression, et le motif décisif n'est pas la redondance
> mais le sens : `Gate::before(… isSuperAdmin())` est un bypass global, donc **câbler la policy
> aurait ouvert au super-admin la lecture du brouillon d'un autre utilisateur**, que la clause
> `where('user_id', …)` refuse aujourd'hui. Une « mise en conformité » aurait été un changement de
> comportement. Le raisonnement est écrit dans le docblock de `WizardDraftController`, là où le
> prochain lecteur cherchera la policy absente.
>
> **Ce qui manquait vraiment, ce sont les CHEMINS DE REFUS**, et ils sont invisibles à un grep de
> nom : une douzaine de méthodes — `InvitationPolicy::viewAny`/`::view`,
> `OwnerProfilePolicy::viewAny`/`::view`, `ServiceProviderProfilePolicy::view`,
> `RoleDelegationPolicy::view`, `AgencyUpgradeRequestPolicy::view`/`::approve`/`::reject`,
> `ConversationPolicy::toggleMute`/`::modifyMessage`, `BankStatementLinePolicy::unmatch` — n'étaient
> jamais atteintes. Livré par TCK-285 avec, pour chacune, un cas passant **et** un cas refusé.

**12 des 16 policies ne sont jamais nommées dans `tests/`** — dont `LeasePolicy`,
`ConversationPolicy`, `InvitationPolicy`, `BankStatementPolicy`, `RoleDelegationPolicy`,
`PropertyModerationPolicy`. Sur un produit multi-tenant où l'agence est la frontière d'isolation,
c'est la couche dont un défaut est le plus coûteux et le moins visible.

### D-28 — Les effets asynchrones et planifiés sont quasi non testés ✅ ❌ *chiffre faux, corrigé le 2026-08-15 — le vrai trou (`ProcessRoleDelegationsJob`) livré par [TCK-285](backlog/tickets/done/TCK-285-couverture-tests-services-policies.md)*

> **Les 12 observers sur 12 sont exécutés**, et les **trois commandes citées comme irréversibles
> non testées le sont toutes les trois** : `MediaCleanupTest` existe depuis le 2026-04-21,
> `PurgeOldWizardDraftsTest` depuis le 2026-05-10 (avec `--dry-run` et `--days` invalide), et
> `account:execute-deletions` est invoquée dans 4 cas pour **100 % de ses lignes**. L'entrée
> déclarait absent ce qui existait depuis quatre mois.
>
> **Le vrai trou asynchrone était ailleurs** : `ProcessRoleDelegationsJob` — qui **accorde et retire
> des privilèges toutes les 5 minutes** (`routes/console.php:62`) — était à 0 %, avec ses deux
> services. Livré par TCK-285.

**10/12 observers, 9/30 jobs et 13/14 commandes artisan** ne sont jamais nommés dans `tests/`. Parmi
les commandes non testées : des opérations **destructrices ou irréversibles**
(`ExecuteScheduledAccountDeletions`, `PurgeOldWizardDrafts`, `MediaCleanup`).

### D-29 — 78 routes sur 517 n'ont aucun littéral d'URI dans les tests ✅ ❌ *chiffre faux (~20, pas 78), corrigé le 2026-08-15 — routes coûteuses livrées par [TCK-285](backlog/tickets/done/TCK-285-couverture-tests-services-policies.md)*

> **Le trou est de ~20 routes applicatives, pas de 78.** Recompté en croisant
> `php artisan route:list --json` avec l'ensemble des sources de `tests/` : sur 517 routes, 36
> n'ont ni littéral d'URI ni nom de route, dont 15 sont des routes de framework et au moins une est
> un faux négatif (URI construite par concaténation). Ce chiffre reste un **plafond**, pas un compte.
>
> **Et la phrase sur les webhooks est fausse : les 5 webhooks entrants ont chacun un test HTTP**,
> depuis le 2026-04-26 (Orange/Mtarget/LAM) et le 2026-06-17 (WhatsApp, paiements) — donc **avant**
> l'audit qui les a déclarés absents. `AC2` du ticket était déjà tenu à son écriture.
>
> Les routes réellement dépourvues de test et coûteuses ont été livrées par TCK-285 :
> `GET /api/kyc/documents/{media}` (pièces d'identité), `GET /api/share/{token}/download`,
> `GET /api/agencies/{agency}/bank-statements/payment-search`,
> `DELETE /api/bank-statement-lines/{line}/match`, `GET /api/{paymentType}/{paymentId}/verify`.

Concentrées sur la console super-admin (20 routes `/api/admin`) et **les webhooks entrants**
(5 routes `/api/webhooks` : paiements, statuts SMS Orange/Mtarget/LAfricaMobile, statut WhatsApp).
Un webhook est une surface d'entrée non authentifiée pilotée par un tiers : c'est le pire endroit où
ne pas avoir de test.

### D-30bis — Quatre tests front rougissent sous charge ✅ *découvert le 2026-08-12, mesuré et soldé le 2026-08-16* → [TCK-312](backlog/tickets/done/TCK-312-tests-front-rougissent-sous-charge.md)

Mesuré en lançant les suites back et front **simultanément** : quatre tests de la console
super-admin (`InviteSuperAdminModal`, `AgencyOnboardingDialog`, `FeatureFlags`, `TemplateEditor`)
sortent en `Test timed out in 5000ms`. Au repos, les **802 tests passent**.

Ces tests ne mesurent donc pas seulement ce qu'ils visent : ils mesurent aussi la machine. Sur un
runner GitHub partagé, ils rougiront un jour sur une PR qui n'y est pour rien — et *une garde qui
rougit sous charge accuse le code*. Le correctif n'est pas d'augmenter le délai en aveugle mais de
mesurer leur marge réelle : un test à 12 % de son plafond n'a pas le même problème qu'un test
à 90 %.

> **Marge mesurée : ils étaient bien dans le cas « 12 % ». Et ce n'est PAS le jumeau de D-44.**
>
> Au repos, sur les **882 tests** que compte réellement la suite aujourd'hui (le « 802 » ci-dessus
> a vieilli) : `AgencyOnboardingDialog` 822 ms (16 % du plafond), `TemplateEditor` 512 ms (10 %),
> `FeatureFlags` 489 ms (10 %), `InviteSuperAdminModal` 391 ms (8 %). **Aucun test de la suite ne
> dépasse 1000 ms au repos**, cinq dépassent 500 ms. Ces quatre-là ne sont pas malades, ce sont
> simplement les plus longs.
>
> **La barrière silencieuse cherchée n'existe pas ici.** Découpage instrumenté : le `waitFor` final
> d'`AgencyOnboardingDialog` se résout en **1,9 ms**. Pas d'attente sans assertion, pas de promesse
> qui n'aboutit pas, aucun `setTimeout` ni `debounce` dans les quatre composants. ~60 % du temps est
> dans `user.type`, à **~4,5 ms par frappe** (une macrotâche + un flush `act()` par caractère). Le
> coût est en O(frappes) et proportionnel à la contention CPU — les **51 fichiers** qui utilisent
> `userEvent` sont sur la même pente. `Test timed out in 5000ms` était l'épuisement du budget
> *agrégé* du test, pas l'expiration d'une attente.
>
> **La vraie faute était ailleurs : le plafond n'avait jamais été choisi.** `vitest.config.ts` ne
> déclarait aucun `testTimeout` — les 5000 ms étaient le **défaut de vitest**, à ~6× du test le plus
> lent, alors que ces tests ralentissent d'un facteur **11,6× à 16,7×** sous contention (mesuré :
> 11 773 / 6 739 / 6 518 / 5 928 ms sous 64 brûleurs CPU sur 8 cœurs, charge 1-min à 105).
> *Un défaut de framework n'est pas une mesure.* Plafond porté à **20 s**, avec le calcul en
> commentaire dans le fichier.
>
> Vérifié par ablation dans les deux sens : sans le relèvement, deux des quatre rougissent sous la
> même charge ; et avec lui, une vraie régression (mock rendu muet) échoue toujours en **1310 ms**
> par le délai propre de `waitFor` — non touché — au lieu d'attendre le plafond.

### D-30ter — Le délai propre de `waitFor`/`findBy` est le même défaut, un étage plus bas 🟡 *découvert le 2026-08-16* → [TCK-313](backlog/tickets/done/TCK-313-delai-waitfor-rtl-tendu-sous-charge.md)

Trouvé **en vérifiant D-30bis**, et laissé hors de son périmètre à dessein.

TCK-312 a réglé le plafond **par test**. Il en reste un second de la même nature, sur un autre
bouton : **`asyncUtilTimeout` de Testing Library, 1000 ms**, qui gouverne tous les `waitFor` et
`findBy*` — *lui aussi un défaut de framework jamais mesuré pour cette suite*.

Il tient sous la charge que décrit D-30bis (back + front simultanés, charge ~65 sur 8 cœurs) :
**0 échec**. Mais à ~4× cette charge (charge 1-min **222 à 243**), un cinquième test rougit
**2 tours sur 3** — `Integrations.test.tsx`, sur `findByPlaceholderText('••••1234')`, avec
`Unable to find an element with the placeholder text of: ••••1234`.

Le composant n'a rien : le dialogue s'affiche, il met simplement plus de 1000 ms sous saturation.
*Et le message accuse le code* — il dit « l'élément n'existe pas », pas « je n'ai pas attendu
assez ». C'est exactement le coût que D-30bis et D-44 décrivent : l'heure passée à chercher un bug
qui n'existe pas.

Non corrigé ici délibérément : relever ce délai-là n'est **pas** le même arbitrage que relever
`testTimeout`. Le second ne se déclenche que sur un blocage ; le premier est ce qui fait échouer
vite une vraie régression (1310 ms, mesuré). Le relever se paie sur les 882 tests, à chaque
exécution rouge. Cet arbitrage mérite sa propre mesure, et c'est l'objet de TCK-313.

### D-44 — La suite backend est instable sous charge, et rouge sur un ensemble différent à chaque fois ✅ *mesuré le 2026-08-15, soldé le 2026-08-16*

C'est le jumeau backend de D-30bis, en beaucoup plus grave — et il invalide le mot « verts » partout
où il est écrit dans ce dépôt sans le qualificatif « au repos ».

**Trois exécutions, aucun fichier changé entre elles :**

| Exécution | Conditions | Résultat |
|---|---|---|
| 1 | suite **seule**, machine au repos | **2056 passés, 0 échec**, sortie 0, **313 s** |
| 2 | pendant qu'une autre exécution tournait | **12 échecs** |
| 3 | idem, juste après | **4 échecs — sur un ensemble DIFFÉRENT** |

Union des exécutions 2 et 3 : **14 tests distincts**, **tous** des tests de recherche Meilisearch.
Relancés seuls, ces mêmes tests passent **22/22**.

**Ce profil de panne est le pire qui soit.** Un test qui rougit toujours est un défaut ; un test qui
rougit une fois sur deux **sur une cible qui change** n'accuse personne en particulier, donc il
accuse tout le monde. Il n'existe aucun moyen, depuis le rapport d'échec, de distinguer « ma PR a
cassé la recherche » de « le runner était chargé ». La réponse humaine à ce signal est connue et
elle est toujours la même : on relance jusqu'au vert, et à partir de ce moment la suite ne garde
plus rien.

**Deux causes, et la première est de loin la plus coûteuse :**

1. **`waitForMeilisearch()` abandonnait EN SILENCE.**
   `takussan-api/tests/Concerns/InteractsWithMeilisearch.php:68-84` — une boucle qui sonde la file de
   tâches Meilisearch pendant 10 s, puis **sort par le bas et `return`** : pas d'exception, pas
   d'assertion, pas une ligne de log. Le test enchaînait donc sur un index **à moitié construit** et
   rougissait deux lignes plus loin, sur une assertion métier parfaitement juste, en désignant le
   code applicatif. *Une barrière de synchronisation qui renonce sans le dire ne retarde pas
   l'échec : elle le déguise en un autre échec, à un autre endroit.*

2. **La suite s'infligeait elle-même le backlog qui faisait expirer cette barrière.** `phpunit.xml`
   force `SCOUT_DRIVER=meilisearch` avec `SCOUT_QUEUE=false` : **chaque `save()`** d'un modèle
   indexable, dans **n'importe** quel test — y compris les ~2030 qui n'ont rien à voir avec la
   recherche — poussait un document synchrone dans Meilisearch. Mesuré sur une exécution :
   **3308 tâches d'indexation**, dont 2628 sur le seul index des biens, pour **une vingtaine** de
   tests qui en avaient réellement besoin. Et le préfixe d'index était le littéral `testing_`
   (posé par D-08) : il isolait la suite **du développeur**, mais pas **d'elle-même** — deux
   exécutions simultanées écrivaient dans les mêmes index et se détruisaient mutuellement.

**La CI est verte par chance de tempo.** Elle lance la même commande, avec le même plafond de 10 s,
sur un runner simplement assez rapide pour rester sous la barre. Ce n'est pas une garantie, c'est une
**marge que personne n'a jamais mesurée** — exactement la situation que D-30bis décrit côté front,
et exactement le raisonnement que D-43 condamne : *une hypothèse signalée reste une hypothèse
exécutée.* Le jour où la marge bascule — un runner plus lent, dix tests de recherche de plus — la CI
deviendra rouge par intermittence sur des PR qui n'y sont pour rien.

**Preuve** : trois exécutions horodatées le 2026-08-15 (2056/0/313 s au repos ; 12 puis 4 échecs sous
charge, intersection non vide mais ensembles distincts) · `tests/Concerns/InteractsWithMeilisearch.php:68-84`
(boucle sans levée) · `phpunit.xml` bloc `<php>` (`SCOUT_DRIVER=meilisearch`, `SCOUT_QUEUE=false`,
`SCOUT_PREFIX=testing_`) · comptage de la file Meilisearch en fin d'exécution → 3308 tâches.

> **État au 2026-08-15, 20 h — un correctif est dans l'ARBRE DE TRAVAIL et n'est PAS mergé.**
> Il pose un préfixe d'index **par processus** (`tests/bootstrap.php` + `Tests\Support\TestSearchIndex`,
> avec suppression des index en fin d'exécution), une barrière qui **lève** au lieu de renoncer
> (`Tests\Support\MeilisearchBarrier` / `MeilisearchNotIdleException`), filtrée sur les index du
> processus, et coupe la synchronisation Scout **par défaut pour toute la suite**
> (`Tests\TestCase::setUp()`), le concern la rallumant pour les seuls tests de recherche. La liste
> des modèles indexables devient **dérivée** (`Tests\Support\SearchableModels`) au lieu d'être
> recopiée — la version manuelle avait oublié `Message`.
>
> **Mesuré à cet instant**, et c'est tout ce qui est mesuré : `php artisan test --filter='Testing'`
> → **25 passés, 80 assertions, 2,48 s**. Le harnais a des tests ; la propriété qu'il vise —
> « deux exécutions simultanées ne se détruisent plus » — n'a **pas** été re-mesurée en conditions
> réelles au moment où ces lignes s'écrivent.
>
> **Cette entrée reste donc OUVERTE.** Règle maison : *le statut vaut pour ce qui est mergé sur
> `dev`*. Un correctif dans un arbre de travail n'a jamais tenu personne au chaud, et c'est
> précisément le genre de promesse que ce document existe pour ne pas prendre pour un fait.

> **✅ SOLDÉ — le correctif est mergé sur `dev` depuis `a9524604`** *(« fix: rendre la suite de tests
> déterministe, et solder trois régressions d'autorisation silencieuses »)*, vérifié le 2026-08-16 :
> `waitForMeilisearch()` **lève** désormais quand le plafond est atteint, et son docblock nomme la
> ligne qui a coûté les 14 rouges ; l'attente est filtrée sur les index du processus, chaque
> processus ayant son préfixe.
>
> **Et l'entrée avait vieilli d'un commit.** Elle a continué d'affirmer « le correctif n'est PAS
> mergé » **après** son merge — sur la seule foi du paragraphe ci-dessus, que personne n'avait
> re-mesuré. C'est le défaut que ce document existe pour ne plus commettre, appliqué à lui-même :
> *un inventaire de dettes se re-mesure avant d'être utilisé, jamais lu.* La règle « le statut vaut
> pour ce qui est mergé sur `dev` » est juste ; elle n'a de valeur que si l'on va **regarder** ce
> qui est mergé sur `dev`.

### D-30 — Aucune mesure de couverture, aucune parallélisation ✅ *couverture SOLDÉE le 2026-08-16 ; parallélisation MESURÉE SUR LE RUNNER le 2026-08-18 (TCK-324) — gain réel ×2,48, décision de NE PAS activer, motivée ; `--parallel` ACTIVÉ en CI le 2026-11-16, la couverture dans un job à part, en `--parallel` elle aussi (TCK-2951)* → [TCK-302](backlog/tickets/done/TCK-302-couverture-non-mesuree-suite-non-parallelisee.md) · [TCK-324](backlog/tickets/done/TCK-324-mesurer-parallel-sur-le-runner-ci.md) · [TCK-637](backlog/tickets/done/TCK-637-ci-parallele-couverture-decouplee.md)

> **Confirmé le 2026-08-16** : `coverage: none` apparaît **deux fois** dans `api-ci.yml` (lignes 42
> et 192), et `--parallel` n'est configuré nulle part. Le temps de référence à retenir est
> **313 s machine au repos** (2026-08-15) — les 616 s ci-dessous ont été mesurées sous contention,
> c'est-à-dire dans les conditions qui produisaient D-44.

La CI passe explicitement `coverage: none` et le bloc `<source>` de `phpunit.xml` n'alimente aucun
rapport : ni seuil, ni tendance, ni garde-fou contre l'érosion. Et la suite n'est pas parallélisée
(`--parallel` n'est configuré nulle part) — 616 s en local sous contention.

**Volet couverture — soldé le 2026-08-16.** La couverture d'`app/` a été mesurée pour la première
fois, sur la suite complète (2313 tests, 7136 assertions, 0 échec), PCOV 1.0.12, périmètre `app/`
(768 fichiers) :

| | Couvert / total | % |
|---|---|---|
| **Lignes** | 21 148 / 24 544 | **86,16 %** ← ce que `--min` compare |
| Méthodes | 1 821 / 2 723 | 66,87 % |
| Classes | 301 / 687 | 43,81 % |

Les chiffres du clover et ceux du rapport texte de PHPUnit concordent — vérifié, ce n'est pas une
seule source lue deux fois. **L'écart entre 86 % de lignes et 44 % de classes n'est pas une
contradiction** : une classe ne compte « couverte » que si *toutes* ses lignes le sont. C'est
l'indicateur le plus sévère des trois, et le seul des trois qui dise quelque chose sur les branches
d'erreur rarement traversées.

La mesure est **reproductible** : rejouée une seconde fois, elle rend 21 147 lignes couvertes au lieu
de 21 148 — un écart d'**une** ligne, soit 0,004 point.

Le seuil `--min=86` est posé **au niveau mesuré des lignes, arrondi vers le bas** — resserré de 85 à
86 le 2026-08-16 après confirmation en CI à **86,3 %** (PR #176). Il reste ~0,3 point de
marge (un fichier de ~100 lignes ajouté sans test coûte ~0,35 point ; la marge en absorbe trois). Un
cliquet contre l'érosion, pas un objectif.

> **Le seuil n'a pas bougé ; l'endroit où il est évalué, si — 2026-08-20 (TCK-331).** Il ne l'est
> plus par `--min` de Collision, mais par `bin/coverage-gate.php`, qui lit le **clover**. Raison
> mesurée : `--min` n'est évalué que si Collision a pu relire son propre rapport `--coverage-php`,
> option qu'il passe à PHPUnit dans le dos de l'appelant. Le jour où le workflow l'a passée une
> seconde fois, PHPUnit l'a écartée et le step est sorti en **1 sans imprimer un chiffre**, sur une
> suite verte à 86,33 % — deux exécutions, deux échecs, zéro succès.
>
> Le nombre est le même **à la décimale**, vérifié par mesure appariée sur un seul et même clover
> (`Total: 7.9 %` des deux côtés, 1975 / 24966 lignes). Ce qui change en plus du mécanisme :
> **un rapport qui n'a mesuré AUCUNE ligne exécutable est désormais un ÉCHEC**, là où `0/0` se lit
> « 100 % » dans la plupart des conventions. Le jour où PCOV disparaît du runner, la CI rougit au
> lieu de laisser passer en silence.
>
> Au passage, un second défaut du même geste, qui n'était écrit nulle part : `artisan test` ignore
> ses erreurs de validation, donc **la première option que Symfony ne connaît pas interrompt
> l'analyse et fait perdre toutes les suivantes**. `--testsuite=Unit --coverage --min=86` sortait
> en 0 sans avoir mesuré quoi que ce soit. *Le cliquet dépendait de l'ordre des arguments.*

**Surcoût mesuré : +36 %** (83 s → 113 s, comparaison appariée sur la suite entière, machine quasi au
repos, Xdebug coupé des deux côtés pour ne pas mesurer Xdebug à la place de PCOV). Sous la limite de
50 % que le ticket s'était fixée. Le step de CI **affiche sa durée** à chaque exécution : une mesure
prise une fois vieillit, l'historique du job dira si ce chiffre dérive.

Le rapport est publié en **deux** artefacts, parce qu'ils n'ont ni le même usage ni le même prix :
`clover.xml` (1,9 Mo) à **chaque** exécution — une tendance a besoin de tous ses points, y compris
ceux des builds rouges — et le HTML (**150 Mo décompressés, mesuré**) **seulement `if: failure()`**,
puisque c'est le jour où le cliquet saute qu'on veut le détail à la ligne. Le publier partout, ce
serait payer 150 Mo par build pour un rapport ouvert quelques fois par an.

Le second `coverage: none`, celui du job `migrations-mysql`, a été **conservé** : ce job n'exécute
aucun test, un pilote de couverture y coûterait son installation pour ne rien mesurer. Les deux
occurrences n'étaient pas le même défaut.

> ⚠️ **Ce que le seuil ne garde pas.** Une méthode traversée sans assertion compte pour couverte.
> [TCK-285](backlog/tickets/done/TCK-285-couverture-tests-services-policies.md) a trouvé quatre défauts en
> **écrivant** les tests, aucun en mesurant leur couverture. Le cliquet empêche la descente ; il ne
> monte rien et ne prouve rien.

**Volet parallélisation — MESURÉ, et REFUSÉ pour l'instant. Le gain est réel ; le prix n'est pas payé.**

Les six exécutions ci-dessous se sont enchaînées le 2026-08-16 entre 15 h 36 et 15 h 45, `load
average` relevé au départ de chacune (8 cœurs, contention résiduelle d'agents voisins — ce qui
**sous-estime** le gain de `--parallel`, puisque les cœurs qu'il veut utiliser étaient en partie
déjà pris) :

| Exécution | Durée | Sortie | Échecs |
|---|---|---|---|
| séquentielle | **204 s** | 0 | **0** sur 2313 |
| `--parallel` n°1 | 77 s | 1 | 3 |
| `--parallel` n°2 | 83 s | 1 | 2 |
| `--parallel` n°3 | 73 s | 1 | 3 |
| `--parallel` n°4 | 71 s | 1 | 2 |
| `--parallel` n°5 | **66 s** | 1 | 3 |

**Le gain est net — ~2,6× (204 s → 66-83 s).** Ce n'est pas la raison du refus.

La raison est la colonne de droite : **5 exécutions sur 5 rouges**, et les rouges se répartissent en
deux familles qui n'appellent pas le même travail.

1. **Deux échecs déterministes, par construction** — `Tests\Unit\Testing\FakeDiskIsolationTest`
   échoue aux 5 exécutions sur ses deux tests. Ce sont des **gardes** posées par le correctif D-44,
   et elles affirment exactement ce que `--parallel` rend faux : que la racine des disques
   `Storage::fake()` porte le jeton de `TestProcessToken`, et que `LARAVEL_PARALLEL_TESTING` est
   **absent** de `$_SERVER`. En mode parallèle, Laravel pose son propre jeton
   (`public_test_5`, `public_test_3`… au lieu de `public_test_<pid+aléa>`) et **supplante** le
   mécanisme du dépôt. L'isolation reste assurée — par Laravel, plus par nous — mais le quatrième
   mécanisme de D-44 est alors court-circuité en silence. Ce n'est donc pas un basculement de
   drapeau : il faut d'abord **composer** les deux jetons — celui de Laravel isole les workers
   entre eux, celui du dépôt isole les exécutions simultanées entre elles — et réécrire les deux
   gardes en conséquence. *(Formulation corrigée le 2026-08-17 : cette phrase disait « décider
   lequel des deux gouverne », ce qui réintroduisait la panne de D-44 — cf. le bloc ci-dessous.)*
2. **Un échec INTERMITTENT, 3 fois sur 5** — `PropertyIsTestExclusionTest::test_public_search_excludes_is_test_properties`.
   Relancé **seul**, comme l'exige la règle du dépôt, il échoue **de façon déterministe**… alors
   qu'il **passe** dans la suite complète séquentielle (deux exécutions indépendantes). Ce test ne
   passe donc que grâce à l'**ordre** de la suite, et ParaTest, en redistribuant les tests entre
   workers, casse cet ordre accidentel. Le trou est réel et préexiste :
   [TCK-314](backlog/tickets/done/TCK-314-test-recherche-dependant-de-l-ordre.md).

> *Le rouge n'a rien coûté : il a payé.* Éprouver `--parallel` a mis au jour un test vert qui ne
> prouvait rien, sur une règle métier — « un bien `is_test` n'atteint jamais la surface publique » —
> que personne ne vérifiait plus. C'est le second cas, après D-44, où **la course révèle un défaut
> que le déterminisme masquait**.

> **La seconde condition était MAL FORMULÉE, et la corriger change le travail à faire.** « Décider
> lequel des deux jetons gouverne » suppose qu'ils répondent à la même question. Ils n'y répondent
> pas : `ParallelTesting::token()` (`1`, `2`… `N`) isole les **workers entre eux** ;
> `Tests\Support\TestProcessToken` (pid + aléa) isole les **exécutions simultanées entre elles** —
> le cas de deux agents. Choisir le premier réintroduit exactement la panne que D-44 a soldée :
> deux agents en `--parallel` obtiennent tous deux `public_test_1`. Il faut les **composer**,
> pas en élire un.

**Décision du 2026-08-16 : `--parallel` n'est PAS activé**, et ~~`brianium/paratest` n'est **pas**
ajouté à `composer.json`~~ — **installé le 2026-08-17** (`^7.20`, TCK-321) une fois les deux
conditions de réouverture remplies (détail dans la mise à jour ci-dessous) : une dépendance
installée pour une option non retenue aurait été une décision prise en silence, ce n'est plus le
cas une fois l'option rouverte. Condition de réouverture : ~~TCK-314 soldé~~ — **fait le
2026-08-16** (PR #192, `4929df7f`) — puis ~~la question des deux gardes de `FakeDiskIsolationTest`
tranchée~~ — **faite le 2026-08-17** (les deux jetons composés au lieu qu'un des deux élise l'autre,
`dd311877`). Le gain de 2,6× justifiait largement d'y revenir ; l'épreuve rejouée ci-dessous le
confirme, à ×3,2 sur sa meilleure mesure.

Rejeu, une fois ces deux points traités — **exécuté le 2026-08-17**, résultat détaillé dans la mise
à jour ci-dessous :

```bash
composer require --dev brianium/paratest
for i in 1 2 3 4 5; do /usr/bin/time -p php artisan test --parallel; done
uptime; sysctl -n hw.ncpu     # à relever À CÔTÉ du chiffre, sinon il ne dit rien
```

**Critère, les deux conditions ensemble** : gain de temps net, **et** cinq exécutions à **0 échec**.
Une seule rouge sur cinq refuse — c'est le profil de panne de D-44, où l'ensemble des rouges changeait
d'une exécution à l'autre. Un rouge Meilisearch se relance **seul** avant d'être compté.

> **Le risque qui n'est PAS survenu, et qu'il faudra revérifier** : N workers indexant dans **une
> seule** instance Meilisearch, qui traite ses tâches en série, face à une barrière
> `MeilisearchBarrier::await()` plafonnée à **10 s d'horloge**. Éprouvé à part — les 15 classes
> portant `InteractsWithMeilisearch`, jouées sur **4 processus, 5 fois de suite** : **106 tests,
> 319 assertions, 0 échec à chaque fois** (28-36 s par exécution). La barrière tient. Le blocage est
> ailleurs, et c'est utile de savoir où il n'est pas.

**Mise à jour du 2026-08-17 — les deux conditions de réouverture sont remplies, le critère D-30 est
atteint en local, l'activation en CI reste une question à part.**

Les deux points laissés ouverts par le rejeu ci-dessus ont été traités dans la branche
`perf/tck-320-321-temps-des-tests` : `Tests\Support\TestProcessToken` compose désormais le jeton de
Laravel (`ParallelTesting::token()`, qui isole les workers entre eux) et celui du dépôt (pid + aléa,
qui isole les exécutions simultanées entre elles) au lieu qu'un élise l'autre (`dd311877`), et les
deux gardes de `FakeDiskIsolationTest` affirment le jeton composé plutôt que l'ancien jeton seul.
L'épreuve a été rejouée le 2026-08-17, sur la même machine, **8 cœurs** (`sysctl -n hw.ncpu`),
`load average` relevé au début de chaque run :

| Exécution | `load average` au départ | Durée | Résultat |
|---|---|---|---|
| séquentielle (référence du jour) | 3,74 → 4,61 | **208,80 s** | 2430 passés + 2 ignorés, **0 échec** |
| `--parallel` n°1 | 6,11 | **64,90 s** | 2433 tests, 7523 assertions, 2 ignorés, **0 échec** |
| `--parallel` n°2 | 12,64 | 113,86 s | **0 échec** |
| `--parallel` n°3 | 33,59 | 102,94 s | **0 échec** |
| `--parallel` n°4 | 30,41 | 108,76 s | **0 échec** |
| `--parallel` n°5 | 43,26 | 116,18 s | **0 échec** |

**Le critère posé ci-dessus — les deux conditions ensemble, gain net et cinq exécutions à 0 échec —
est rempli : cinq sur cinq.**

**La comparaison honnête est le run 1 contre la séquentielle : 64,90 s à load 6,11 contre 208,80 s à
load 3,74, soit ×3,2** — pas le rapport à un run 4 ou 5 pris isolément. Les runs 2 à 5 se sont
enchaînés sous la charge que les runs précédents infligeaient eux-mêmes à la machine (`load` monté à
43,26 au run 5, sur 8 cœurs) : leurs durées mesurent la machine, pas le dépôt. C'est très exactement
l'erreur que ce document ouvre en la nommant — un temps de suite rapporté sans son `load average` —
et ce même paragraphe D-30 la commettait déjà à moitié le 2026-08-16 en additionnant des exécutions
enchaînées sans le dire aussi explicitement. Le facteur ×11 mesuré ailleurs dans ce document (idle →
saturé, D-44) rend deux runs `--parallel` consécutifs incomparables entre eux tant que le premier
n'a pas fini de relâcher ses cœurs.

**L'épreuve a de nouveau payé son rouge : elle a trouvé un troisième défaut.**
`ScoutTestHarnessTest::test_the_index_prefix_is_unique_per_test_process` figeait la forme de
l'ancien jeton dans une regex (`/^testing_[0-9a-z]+_$/`) — vraie hors `--parallel`, fausse dès que le
jeton porte son second étage (`<pid+aléa>_<worker>`). Invisible en séquentiel, puisque hors
`--parallel` le jeton n'a qu'un seul étage. Corrigé dans `a7ee728d` : le test affirme désormais
l'égalité avec `TestProcessToken::value()` lui-même plutôt qu'une forme figée, ce qui tient dans les
deux modes par construction et suit tout étage futur sans qu'il faille retoucher le test. C'est la
**troisième** fois dans ce dépôt que la course révèle un défaut que le déterminisme masquait, après
D-44 et TCK-314.

> **Levé le 2026-11-16 par [TCK-637](backlog/tickets/done/TCK-637-ci-parallele-couverture-decouplee.md)**
> ([ADR-0063](adr/0063-attestation-de-ci-par-arbre.md) § 4 amendé). Les décisions de ne pas l'activer, ci-dessous,
> sont caduques : `lint-and-test` joue la suite en `--parallel` sans couverture et juge les tests ;
> le job `couverture` la rejoue en un seul processus sous PCOV, à côté, et tient le cliquet `--min=92`.
> Relevé sur la PR #1688 (runner à 4 processus) : `lint-and-test` 18 à 20 min au lieu de 54 à 90,
> `couverture` 77 min, `Total: 96.9 %` ([J-12](journal-des-corrections.md#j-12)).
>
> **Et le même jour, la raison qui gardait la couverture séquentielle tombe** (TCK-2951) : « PCOV agrège
> mal entre processus », écrit ci-dessous à deux reprises, **n'avait jamais été mesuré**. Même arbre
> (`5b5e5c98f`), PCOV, `nproc` 4 : séquentiel 77 min, `Total: 96.9 % (74260 / 76633)` (run 43942819541) ;
> `--parallel` 42,5 min, `Total: 96.9 % (74265 / 76633)` (run 43956403876) — le parallèle couvre toutes
> les lignes du séquentiel, plus 5 qui dépendent d'un Meilisearch partagé. `couverture` tourne en
> `--parallel` depuis ; les deux mentions ci-dessous sont gardées comme l'histoire de la décision, pas
> comme un fait.

**Décision du 2026-08-17 : `--parallel` reste NON activé en CI — mais pour une raison différente de
celle du 2026-08-16.** Le critère de fond (gain net, cinq exécutions à 0 échec) est désormais rempli
**en local**. Ce qui manque n'est plus un défaut à corriger : c'est une **mesure sur le runner**, qui
n'a pas été prise. Le gain de ×3,2 (comme le ×2,6 du 2026-08-16) a été mesuré sur une machine à
8 cœurs au repos ; un runner GitHub Actions standard en a 2 à 4, et rien ne garantit que ce gain s'y
transporte — le brief de TCK-321 le disait déjà avant l'épreuve. La prendre suppose d'ouvrir une PR
ajoutant un step temporaire au workflow (`nproc` + un run chronométré, comparé au step de couverture
existant), ce que cette tâche n'a **pas** été autorisée à faire : `.github/workflows/api-ci.yml`
**n'est pas modifié par ce commit** — TCK-321 ne le touche pas ; TCK-320, sur la même branche, lui
ajoute par ailleurs `permissions: contents: write` et un step qui pousse la carte d'impact sur `dev`,
sans rapport avec `--parallel`. Le cliquet de couverture `--min=86` n'est pas touché non plus,
et pour une raison qui ne dépend pas de la mesure runner : PCOV agrège mal entre processus, et
casser une garde existante (la couverture) pour en gagner une autre (la vitesse) n'est pas un gain.

`--parallel` est donc documenté dans `CLAUDE.md` comme la commande du **rituel de fin de branche**,
en local, machine au repos — pas comme une commande du quotidien, que `php bin/impacted-tests.php
--run` couvre mieux (4 classes, 16,7 s). Ce qui réglerait la question de la CI : ouvrir la PR de
mesure décrite ci-dessus, relever `nproc` et la durée du step, la comparer au step de couverture, et
choisir entre les deux issues déjà prévues au plan de TCK-321 — un job `tests-paralleles` distinct si
le gain net survit au runner, ou l'absence d'activation documentée si non. Tant que cette mesure
n'est pas prise, l'activation en CI reste une option ouverte, pas une décision prise.

---

> **Mesure sur le runner — 2026-08-18, TCK-324.** L'AC6 de TCK-321 est enfin tenu : la décision
> n'est plus un défaut, c'est un résultat.
>
> | | runner GitHub `ubuntu-latest` |
> |---|---|
> | `nproc` | **4** · AMD EPYC 7763 · 15 993 Mo · `load` 1,05 au départ |
> | suite **séquentielle** | **206 s** · sortie 0 · 2552 passés, 2 ignorés |
> | suite **`--parallel`** | **83 s** · sortie 0 · 2554 tests, 8069 assertions, 2 ignorés |
> | **gain** | **×2,48** |
>
> Les deux exécutions tournent sur le **même commit**, dans le **même job**, donc sur le même
> runner et le même `vendor` — la seule paire comparable possible. Le décompte 2552/2554 n'est pas
> un écart : ParaTest imprime le TOTAL (2554 = 2552 passés + 2 ignorés) là où l'affichage
> séquentiel sépare les deux.
>
> **DÉCISION : NE PAS ACTIVER — et le gain n'y est pour rien.** ×2,48 est bien au-dessus de la
> barre de ~1,5× que le ticket posait. L'obstacle est ailleurs, et la mesure seule ne le montrait
> pas : **une seule exécution de la suite porte à la fois les tests ET le cliquet `--min=86`**.
> PCOV agrège mal entre processus *(jamais mesuré, et démenti le 2026-11-16 — TCK-2951, cf. le
> bloc « Levé » plus haut)*, donc paralléliser cette exécution-là revient à abandonner le
> cliquet. Et l'ajouter en second passage coûterait 83 s de plus, pas 123 s de moins : la
> couverture reste le chemin critique du job.
>
> *Le gain est réel et inutilisable dans la forme actuelle de la CI.* Ce n'est pas la même chose
> que « ça ne vaut pas le coup », et c'est ce qu'il fallait écrire.
>
> **Ce qui changerait la réponse**, et qui n'est pas fait : sortir le cliquet de couverture du job
> de PR — vers un job planifié, ou un job distinct qui ne bloque pas le retour. Le job de tests
> pourrait alors paralléliser et rendre son verdict en 83 s au lieu de 206. C'est un ticket à
> ouvrir le jour où le temps de retour de PR devient le sujet ; il ne l'est pas aujourd'hui.

### D-56 — Deux exécutions `--parallel` simultanées se cassent l'une l'autre ✅ *SOLDÉE le 2026-08-22 — trois causes successives, cinq paires vertes sur la suite entière* → [TCK-322](backlog/tickets/done/TCK-322-paratest-deux-executions-simultanees.md) · [TCK-334](backlog/tickets/done/TCK-334-meilisearch-file-partagee-par-machine.md)

> ## ✅ Soldée le 2026-08-22 — et c'est l'entrée la plus instructive de cette ardoise
>
> **Trois causes se sont succédé sous un seul symptôme, et chacune a masqué la suivante.** Chaque
> correctif était juste, et chaque fois la suivante réapparaissait sous la même forme : « deux
> `--parallel` simultanés ne marchent pas ».
>
> | # | Cause | Trouvée | Symptôme |
> |---|---|---|---|
> | 1 | les **vues compilées** créées dans le processus parent de ParaTest | 2026-08-17 (TCK-322) | l'une des deux meurt au démarrage sur `mkdir(): File exists` |
> | 2 | la **file de tâches Meilisearch**, globale par machine | 2026-08-20 (TCK-334) | 38 et 37 `MeilisearchNotIdleException`, quand une seule exécution rend 0 échec |
> | 3 | **trois mécanismes nommaient la base de test**, depuis ADR-0020 | 2026-08-22 (TCK-334) | 2553 erreurs de chaque côté — et `--parallel` cassé même SEUL |
>
> **La troisième n'a été trouvée qu'en rejouant la mesure**, et elle datait de la veille de la
> deuxième : ADR-0020 avait fait basculer la suite sur PostgreSQL le 2026-08-21, cassant
> `--parallel` entièrement, sans que personne le mesure. *Une commande documentée avec un gain
> chiffré de ×3,2 ne fonctionnait plus du tout, et rien dans le dépôt ne pouvait le dire — la CI
> ne l'emploie pas (TCK-324), et un agent seul ne s'en sert pas tous les jours.*
>
> ### Ce que la troisième cause a révélé, et qui dépasse `--parallel`
>
> `TestDatabase::ensureCreated()` — le mécanisme écrit par ADR-0020 pour fermer la cinquième
> ressource partagée par machine — était accrochée à `Tests\CreatesApplication`, **un trait que
> `Tests\TestCase` n'emploie pas** : les tests héritent du `createApplication()` du framework.
> Elle **n'a donc jamais tourné dans un test**. Ni l'horodatage `COMMENT ON DATABASE`, ni la
> suppression en fin d'exécution, ni le balayage des orphelines ne s'appliquaient. Ce qui créait
> réellement les bases était `MigrateCommand::createMissingMySqlOrPgsqlDatabase()`, en silence.
>
> **Mesuré le 2026-08-22 : 130 bases `takussan_test_%` orphelines, dont 0 horodatée, 1 926 Mo** —
> et `sweepOrphans()` ne pourra JAMAIS les réclamer, puisqu'il s'abstient délibérément devant une
> base sans horodatage, pour ne pas arracher une base sous une exécution vivante.
>
> > *Un mécanisme d'isolation qui n'est jamais appelé n'échoue pas : un autre le couvre, plus mal,
> > et le vert reste vert.* C'est le même enseignement que les trois ablations de
> > `BaseFormRequest` (D-32) — et c'est pour cela qu'une **ablation** vaut mieux qu'une relecture :
> > seule elle distingue « ce mécanisme sert » de « ce mécanisme est couvert par un autre ».
>
> ### La mesure qui solde
>
> Cinq paires de `php artisan test --parallel` **simultanées sur la suite ENTIÈRE**, 8 cœurs,
> chacune partie machine au repos (`load average` 2,60 · 5,73 · 5,78 · 5,85 · 5,45) :
> **`Tests: 2736, Assertions: 8791, Skipped: 2`, sortie 0 des DEUX côtés, cinq fois sur cinq**,
> **zéro `MeilisearchNotIdleException` sur dix exécutions**, et zéro base orpheline créée.
>
> La restriction « un seul agent à la fois » disparaît des deux `CLAUDE.md` et d'ici — non parce
> qu'on a cessé d'y croire, mais parce qu'elle a cessé d'être vraie. C'était l'AC5 de TCK-322 pris
> à la lettre.
>
> ### Ce qui reste ouvert, et n'est pas dans le dépôt
>
> **Les 130 bases orphelines de cette machine.** Le correctif arrête l'hémorragie ; il ne nettoie
> pas le passé, et un balayage sans horodatage serait exactement le comportement dangereux que
> `sweepOrphans()` refuse. La requête qui les liste est dans TCK-334, à jouer à la main, machine
> sans exécution en cours.


> **Mise à jour du 2026-08-17 — le répertoire fautif est nommé, et ce n'était pas ParaTest.**
>
> ```
> TestViews.php:24-28    File::ensureDirectoryExists($this->parallelSafeCompiledViewPath())
> TestViews.php:47-58    <view.compiled>/test_<ParallelTesting::token()>
> Filesystem.php:643     ensureDirectoryExists() — is_dir() PUIS makeDirectory()
> Filesystem.php:662     return mkdir($path, $mode, $recursive);   ← sans @, sans force
> ```
>
> Concrètement : **`storage/framework/views/test_1` … `test_8`** — le seul index du worker.
> `Illuminate\Testing\Concerns\TestViews::bootTestViews()` enregistre ce rappel `setUpProcess`, et
> `RunsInParallel::forEachProcess()` l'exécute dans le processus **PARENT** de ParaTest en posant
> lui-même le jeton `1, 2… N` (`ParallelTesting::resolveTokenUsing()`). Deux exécutions demandent
> donc exactement les mêmes huit chemins, et `ensureDirectoryExists()` est un `is_dir()` **suivi**
> d'un `mkdir()` : non atomique, et sans `force`, donc il LÈVE au lieu de rendre `false`.
>
> **C'est pourquoi le jeton composé de TCK-321 n'y pouvait rien** : il est posé dans
> `tests/bootstrap.php`, le bootstrap PHPUnit — que le processus parent n'exécute jamais. Et c'est
> pourquoi `--tmp-dir` ne corrigeait rien : le répertoire fautif est celui de l'application, pas
> celui de ParaTest. *La règle de TCK-314 — nommer avant de corriger — a payé une deuxième fois : on
> aurait déplacé la collision.*
>
> Le même chemin portait un **second danger, silencieux** : le rappel `tearDownProcess` fait
> `File::deleteDirectory($path)`. L'exécution qui finissait la première effaçait les vues compilées
> de l'autre, en pleine course — un rouge qui n'aurait ressemblé à rien de connu.
>
> **Correctif** : les vues compilées sont enracinées dans `<views>/run_<discriminant d'exécution>`
> (`Tests\Support\TestCompiledViews`), posé dans le parent via `Tests\CreatesApplication` — un trait
> que **rien dans ce dépôt n'importe**, et que `RunsInParallel::createApplication()` trouve par
> `trait_exists()`. Le supprimer ne casserait aucun `use` et rouvrirait la panne en silence, d'où
> `tests/Unit/Testing/CompiledViewIsolationTest.php`, qui garde les trois maillons — le trait, son
> appel, et **le fait que le framework le consulte encore**.
>
> **Mesuré, 8 cœurs, le 2026-08-17** : cinq paires d'exécutions `--parallel` simultanées, **0 échec
> des deux côtés à chaque fois** (`load average` relevé au départ : 21,96 · 23,18 · 22,77 · 21,26 ·
> 93,80), plus une paire sur des tests qui compilent réellement du Blade, verte à `load average`
> 215,72. **Ablation** : le correctif retiré, l'une des deux remeurt aussitôt sur `mkdir(): File
> exists`, sortie 1, sans résumé.
>
> ⚠ **Ce que ces chiffres ne disent pas.** Toutes ces paires portent sur des SOUS-ENSEMBLES. La
> panne étant un démarrage impossible — elle survient avant le premier test, quels que soient les
> tests — le correctif est éprouvé là où elle vit ; mais l'AC2 du ticket demande « 0 échec des deux
> côtés » sur la suite **entière**, et cette paire-là n'a pas été jouée : elle dépasse ce qu'un agent
> délégué peut lancer. Tant qu'elle ne l'est pas, `CLAUDE.md` garde « un seul agent à la fois » pour
> la suite entière en `--parallel`.
>
> **Le sous-texte de D-49 reste vrai et vaut plus que sa correction** : *chaque outil ajouté au
> harnais ajoute la question de ce qu'il partage par machine* — et cette quatrième ressource-là ne
> vivait même pas dans l'outil qu'on soupçonnait.

<details>
<summary>Le constat d'origine, tel qu'il a été écrit le 2026-08-17</summary>

Trouvé **en éprouvant l'AC5 de TCK-321**, et laissé hors de son périmètre à dessein.

TCK-321 a composé les deux jetons d'isolation et fait passer les **cinq** exécutions d'épreuve à
0 échec. Reste la propriété que cette composition existait précisément pour tenir : **deux agents
lançant `--parallel` en même temps.** Elle ne tient pas.

Mesuré le 2026-08-17, 8 cœurs, `load average` 4,22 au départ, ParaTest 7.20.0 / PHPUnit 12.5.30 :

| Exécution | Résultat |
|---|---|
| A | **verte** — 2433 tests, 7523 assertions, 2 ignorés, 0 échec |
| B | **morte au démarrage**, sortie 1, avant le moindre test |

```
In Filesystem.php line 662:
  mkdir(): File exists
```

`Illuminate\Filesystem\Filesystem::makeDirectory()`, pendant l'amorçage de ParaTest. B n'imprime
aucun résumé : ce n'est pas un test rouge, c'est un démarrage impossible.

**Ce n'est PAS la composition des jetons** — A passe, et le jeton composé fonctionne. C'est une
**quatrième ressource partagée par machine**, après les index Meilisearch, la racine des disques
`Storage::fake()` et le préfixe Scout que D-44 avait isolés. Elle ne pouvait pas être vue alors :
**ParaTest n'était pas installé.** *Chaque outil ajouté au harnais ajoute la question de ce qu'il
partage par machine.*

**`--tmp-dir` ne la corrige pas** — éprouvé, deux exécutions avec des répertoires temporaires
distincts échouent sur le **même** message. Le répertoire fautif reste à nommer, et c'est la
première chose à faire : le nommer avant de corriger, sinon on déplace la collision (règle de
TCK-314).

**Conséquence, écrite dans `CLAUDE.md`** : un seul agent à la fois peut lancer `--parallel`. Le mode
séquentiel supporte la simultanéité depuis D-44, et `bin/impacted-tests.php` (TCK-320) aussi — la
boucle quotidienne n'est donc pas bloquée, c'est le rituel de fin de branche qui doit rester sériel.

### Épilogue, 2026-08-20 — la paire sur la suite ENTIÈRE a été jouée, et elle rougit AILLEURS

Machine au repos, 8 cœurs, load 3,39 au départ : `A = 38 erreurs`, `B = 37`, sur **2589 tests joués
des deux côtés**. Contrôle immédiat, même arbre, même repos, une seule exécution : **0 échec, 108 s**.

Trois constats, à ne pas confondre :

1. **Le correctif de TCK-322 tient.** Les deux exécutions ont DÉMARRÉ ; `mkdir(): File exists` ne
   s'est pas produit sur la suite entière. Ce que cette dette demandait est établi.
2. **L'isolation de TCK-321 tient.** Jetons d'index distincts des deux côtés — pas une collision de
   noms.
3. **Une CINQUIÈME ressource partagée par machine apparaît** : la **file de tâches globale du
   serveur Meilisearch**. Les 75 erreurs sont toutes des `MeilisearchNotIdleException`. L'isolation
   du dépôt porte sur les *noms d'index* ; elle ne peut rien contre le *débit d'indexation* d'une
   instance unique. → **TCK-334**.

**Et c'est D-44 qui a rendu ce diagnostic possible** : l'ancienne barrière abandonnait en silence au
bout de 10 s, laissait le test lire un index à moitié construit, et rougissait sur une assertion
métier juste — en accusant le code applicatif. Ici elle lève, compte les tâches en attente index par
index, et nomme la cause probable dans son propre message. *Une garde qui échoue bruyamment vaut son
coût le jour où elle décrit la panne à ta place.*

La restriction « un seul agent à la fois » reste donc écrite — avec, désormais, **la bonne raison**.

</details>

---

## 🟡 Dette de code — conventions concurrentes

Aucune n'est un bug. Toutes coûtent une décision à chaque fois qu'on écrit du code neuf, et cette
décision est reprise à zéro par chaque contributeur. **`takussan-api/CLAUDE.md` tranche désormais
pour le code neuf** ; l'existant reste à converger.

> **Colonne « Mesure » RE-MESURÉE le 2026-08-16**, et deux entrées sur neuf n'ont pas survécu à la
> vérification. Les chiffres du 2026-08-12 sont conservés entre parenthèses quand ils diffèrent :
> ce tableau doit rester lisible comme un historique de mesures, pas comme une vérité intemporelle.
> **D-34 et D-35 sont requalifiées** — ce n'était pas ce qu'on croyait, et dans les deux cas la
> nouvelle formulation change ce qu'il faut faire.

| # | Dette | Mesure — **2026-08-16** | Tranché pour le neuf | Ticket |
|---|---|---|---|---|
| **D-31** | Enveloppe de pagination dupliquée à la main | ✅ **soldé le 2026-08-17** (TCK-304) — **57 contrôleurs + 1 service** convergés vers le point canonique unique ; gardé par `scripts/check-pagination-envelope.mjs`, **4 mutations rouges**. `takussan-web/src/types/api.ts` corrigé (`links` rendu optionnel) : suite front 888 tests, 0 échec. | les 4 clés canoniques | [TCK-304](backlog/tickets/done/TCK-304-enveloppe-pagination-dupliquee.md) |
| **D-32** | Validation inline vs FormRequest | ✅ **soldé le 2026-08-17** (TCK-305) — **121 sites** convergés vers `BaseFormRequest` ; gardé par `scripts/check-inline-validation.mjs` (165 contrôleurs balayés, **0 validation en ligne**, 199 FormRequest), **5 mutations rouges**. ⚠ La convergence inversait **403 → 422 sur 67 instructions / 65 méthodes** — corrigé en portant l'autorisation dans `authorize()`, et **épinglé par 18 tests** dont l'ablation rend bien 422. | `BaseFormRequest` | [TCK-305](backlog/tickets/done/TCK-305-validation-inline-vers-formrequest.md) |
| **D-33** | Policy vs helpers de contrôleur | ✅ **soldé le 2026-08-17** (TCK-306) — **25 contrôleurs / 88 appels** rattachés à leurs policies ; gardé par `scripts/check-controller-authorization.mjs`, **6 mutations rouges**. ⚠ **19 helpers restent hors périmètre**, comptés et bloqués contre toute addition — ticket de suite. | policy | [TCK-306](backlog/tickets/done/TCK-306-autorisation-controleurs-vers-policies.md) |
| **D-34** | ~~Deux mécanismes de filtrage concurrents~~ → **code mort toujours branché** | ✅ **soldé le 2026-08-17** — `scopeFilter` supprimé de `BaseModelTrait`, avec `PropertyService` et `WizardDraftPolicy` (même famille). L'inventaire a couvert le dépôt entier et les invocations dynamiques : **0 appelant** hors du test qui le testait. `scripts/check-filtering-single-mechanism.mjs` (Repo CI) garde la suppression **y compris sous un autre nom**. Le jumeau `scopeWithSearch()` a suivi le 2026-08-20 (TCK-326, cf. D-34bis), et `BaseModelTrait` a disparu avec lui | `buildQuery()` pour toute API | [TCK-307](backlog/tickets/done/TCK-307-supprimer-dsl-scopefilter-mort.md) |
| **D-34bis** | ~~`scopeWithSearch()` — le jumeau non traité de D-34~~ | ✅ **soldé le 2026-08-20** (TCK-326) — `scopeWithSearch` ET son helper `isSearchable` supprimés ; `BaseModelTrait`, devenu vide, supprimé avec son fichier ; `AbstractModel` = `Model` + `HasQueryBuilder`. **Ré-inventaire du dépôt entier avant suppression, invocations dynamiques comprises** (`->scopes([…])`, `call_user_func`, `->{$méthode}`, chaînes) : **0 appelant** en `app/`/`routes/`/`database/`/`bin/`/`config/`, **0** dans `takussan-web/src/`, les **5** seuls appels vivant dans `tests/Feature/Search/ScoutSearchTest.php` — le test qui le testait. `isSearchable` tranché **par sa propre mesure** et non par association : son unique appelant était le scope lui-même ; `HasQueryBuilder` ne l'emprunte pas, il refait le `in_array(Searchable::class, …)` en ligne, délibérément, parce qu'il sert aussi des modèles sans le trait (`User`). **−4 tests** dans `ScoutSearchTest` (9 → 5, 26 → 20 assertions), exactement les 4 méthodes `test_with_search_scope_*` — aucune assertion assouplie. La garde `scripts/check-filtering-single-mechanism.mjs` a gagné un **contrôle D** que le contrôle C ne pouvait pas rendre : C cherche un scope à paramètre `array` qui déroule des `where()`, or ce scope-ci prend une chaîne et ne boucle rien. D refuse un chemin de recherche hors `HasQueryBuilder` **par NOM et par FORME** (entrée Scout `::search(` + recomposition `whereIn`/`whereRaw`/`keys`), donc **il survit au renommage** — prouvé par mutation, sortie exacte dans le ticket. La non-vacuité a été étendue au nouveau contrôle : si `HasQueryBuilder` perd `AllowedFilter::callback('search', …)` ou son routage `Searchable`, la garde ROUGIT au lieu de passer au vert en ne gardant plus rien. ⚠ **Ce qui reste hors périmètre et n'a pas bougé** : le cap `SEARCH_ID_CAP` (5000) qui échoue en silence, et les consoles super-admin qui écrivent leur propre `LIKE` par choix assumé. | `filter[search]` via `buildQuery()`, pertinence restituée (TCK-281) | [TCK-326](backlog/tickets/done/TCK-326-supprimer-scopewithsearch-doublon-inferieur.md) |
| **D-35** | ~~`BasePolicy` morte par construction~~ → **piège latent, et le mélange est pire** | `properties.create`/`.delete` **existent**, `.view` non ; `leases.view`/`.update`/`.delete` non ; `media.` n'est pas même un préfixe de `Capability`. Les 15 sites d'appel ont été inventoriés : **aucun n'atteint une ability cassée aujourd'hui** — mais le premier `authorize('view', $lease)` refusera tout le monde sauf super-admin, en silence | — *(à corriger + garde)* | [TCK-297](backlog/tickets/done/TCK-297-basepolicy-capacites-inexistantes.md) |
| **D-36** | `BaseResource` peu adoptée | ✅ **soldé le 2026-08-17** — les **44 ressources** l'étendent, gardé par `scripts/check-resources-extend-base.mjs` (Repo CI). Elles étaient 7, 7 puis **8** aux mesures des 12, 16 et 17/08 : le ticket annonçait « 7 sur 44 », il y en avait 8 — `AgencyRoleResource` est née entre-temps, et c'est exactement le profil d'une convention que rien ne mesure. Migration = **échange de parent, rien d'autre** (72 insertions / 72 suppressions, deux lignes par fichier), donc **aucun montant n'a changé de représentation, par construction** : `BaseResource` n'offre aucun helper de montant. Les **dates**, restées ouvertes ici, sont soldées par D-36bis. Restent non gardés : `enumValue`, `enumLabel`, `mediaUrl` | `BaseResource` | [TCK-308](backlog/tickets/done/TCK-308-baseresource-adoptee-par-7-sur-44.md) |
| **D-36bis** | Trois formats de date sur la même API | ✅ **soldé le 2026-08-20** (TCK-327, ADR-0018). **Re-mesuré ce jour-là par inventaire dérivé** — les casts lus dans le conteneur Laravel, pas déduits d'un grep : **138 lignes**, quatre appels pour trois chaînes — 55 `toISOString()` (`…T12:34:56.000000Z`), 37 `toIso8601String()`, 28 `$this->iso(…)` et 18 `toDateString()`. Les comptes du 2026-08-17 tenaient à l'unité. **L'inventaire a trouvé ce que le comptage ne montrait pas** : `PlatformPayout::period_start` est casté `date` — une période comptable, sans heure — et sortait en `2026-08-17T00:00:00+00:00`, quand `PayoutResource` et `BankStatementResource` émettaient le **même champ, sur le même cast**, en `2026-08-17`. Le même concept, deux contrats, invisible de tout test. **Décision** : la forme se déduit du CAST — `datetime` → `iso()` (`…T12:34:56+00:00`, désormais normalisé UTC **en code** et non par `config/app.php`), `date` → `calendarDate()` (`YYYY-MM-DD`). Les 18 dates calendaires ne sont **pas** converties, et c'est écrit : deux appelants du front les comparent littéralement (`schemas/payment.ts:71`, `LeaseRenewalDialog.tsx:97-98`). 57 champs changent de valeur sur le fil. Gardé par `scripts/check-resource-date-format.mjs` (prouvée par 6 mutations, dont deux de non-vacuité), figé par `tests/Unit/Http/Resources/DateRepresentationTest.php` (23 tests) et `takussan-web/src/lib/__tests__/api-date-forms.test.ts` (7 tests). ⚠ **Portée** : `app/Http/Resources/` seulement — les dates composées à la main dans un contrôleur (`AgencyStatsController:72`, `CalendarController:143`) restent hors garde | [ADR-0018](adr/0018-format-des-dates-sur-le-fil.md) | [TCK-327](backlog/tickets/done/TCK-327-trois-formats-de-date-sur-la-meme-api.md) |
| **D-37** | Trois classes de base de test | ✅ **soldé le 2026-08-17** (TCK-309) — `BaseTestCase` **fondue dans `Tests\TestCase`** et supprimée, 49 classes migrées. **Trois** bases demeurent, et c'est délibéré : `PHPUnit\Framework\TestCase` (10 tests unitaires purs qui ne démarrent pas l'application), `Tests\TestCase` (304), `Tests\ApiTestCase` (38) — trois USAGES distincts. Règle écrite dans `takussan-api/CLAUDE.md`, gardée par `scripts/check-test-base-classes.mjs`. | `ApiTestCase` pour l'API | [TCK-309](backlog/tickets/done/TCK-309-conventions-mineures-dedoublees.md) |
| **D-38** | Deux préfixes de commandes plateforme | ✅ **soldé le 2026-08-17** (TCK-309) — `platform:create-super-admin`, avec **alias déprécié conservé** parce que `docs/features.md` §2.1 prescrit encore l'ancien nom : le renommer sec aurait laissé la spec pointer une commande inexistante, le jour de l'installation d'un environnement. ⚠ **Correction du diagnostic** : les deux commandes ne font PAS le même travail — `create` provisionne l'opérateur (user + 2FA + 8 codes de secours), `grant` promeut un compte existant. Seul le **préfixe** était dédoublé. | `platform:` | [TCK-309](backlog/tickets/done/TCK-309-conventions-mineures-dedoublees.md) |
| **D-39** | ~~`NotificationPreference` n'étend pas `AbstractModel`~~ | ✅ **soldé le 2026-08-12** — il l'étend désormais ; 106 tests notifications verts | ✅ | — |
| **D-40** | Namespaces de contrôleurs dédoublés | ✅ **soldé le 2026-08-17** (TCK-309) — les 8 contrôleurs de `Controllers/Auth/` déplacés sous `Controllers/Api/Auth/` par `git mv`. **`diff route:list` VIDE** : 516 routes avant, 516 après, sur (méthode, URI, nom, middlewares) — re-comparé après les mutations de garde. Seules les 24 lignes d'*action* ont bougé. | — | [TCK-309](backlog/tickets/done/TCK-309-conventions-mineures-dedoublees.md) |

### D-41 — Filament v4 : scaffold oublié ou décision non assumée ✅ *soldé le 2026-08-15 — supprimé* → [TCK-287](backlog/tickets/done/TCK-287-filament-supprimer-ou-securiser.md)

> **Soldé le 2026-08-15 : le panel a été SUPPRIMÉ**, sur décision explicite, après que le diagnostic
> corrigé ci-dessous eut établi qu'il ne s'agissait pas d'un trou de sécurité mais d'un coût porté
> sans contrepartie. Ce qui est parti : les 7 fichiers de code (`app/Filament/` + le
> `AdminPanelProvider`), les 2 racines composer et leurs **29 paquets exclusifs**, les **37 fichiers
> d'assets** (4,12 Mo) suivis par git, l'entrée de `bootstrap/providers.php`, et
> `@php artisan filament:upgrade` du `post-autoload-dump` de `composer.json`.
>
> **Cette dernière ligne était le vrai piège de la suppression** : elle s'exécute à *chaque*
> `composer install`, donc en CI et pendant le déploiement. Retirer le paquet sans la retirer aurait
> fait échouer toute installation ultérieure sur une commande introuvable — une panne qui ne se
> serait pas vue en local, où `vendor/` était déjà peuplé.
>
> Vérifié avant de supprimer, parce que trois des 29 paquets transitifs *ressemblaient* à des
> dépendances de fonctionnalités vivantes : le **2FA** passe par `pragmarx/google2fa` et
> `bacon/bacon-qr-code`, tous deux déclarés *directement* en `require` — le paquet emporté est
> `pragmarx/google2fa-qrcode`, un homonyme jamais importé ; les **exports** passent par
> `maatwebsite/excel`, et `openspout` avait 0 usage. Les 28 autres : 0 import dans `app/`, `config/`,
> `database/`, `tests/`, `routes/`. La chaîne npm/Vite de l'API ne servait pas Filament — elle
> construit `resources/css/app.css` pour `welcome.blade.php` — et reste en place.

> **⛔ DIAGNOSTIC CORRIGÉ le 2026-08-15 — l'entrée d'origine se trompait de dette, et dans le sens
> le plus coûteux : elle annonçait un trou de sécurité qui n'existe pas.** Elle concluait « surface
> d'administration exposée » **à partir de l'absence** d'un middleware et de l'absence de
> l'interface `FilamentUser`. Les deux absences sont réelles ; la conclusion tirée d'elles est
> fausse, parce qu'elle n'était pas mesurée — personne n'avait lu ce que Filament fait quand
> `FilamentUser` manque.
>
> **Ce que Filament fait quand `FilamentUser` n'est pas implémenté : il refuse l'accès partout sauf
> en local.** `vendor/filament/filament/src/Http/Middleware/Authenticate.php:32-39` :
>
> ```php
> // Security: If the user model does not implement `FilamentUser`,
> // access is only allowed in local environments.
> abort_if(
>     $user instanceof FilamentUser
>         ? (! $user->canAccessPanel($panel))
>         : (config('app.env') !== 'local'),
>     403,
> );
> ```
>
> `App\Models\User` n'implémente **pas** `FilamentUser` (`class User extends Authenticatable
> implements HasLocalePreference, HasMedia, MustVerifyEmail` — `app/Models/User.php:36`, et
> `grep -rn 'FilamentUser' app/` ne rend rien). Le panel est donc **fail-closed** : 403 pour tout
> utilisateur authentifié dès que `APP_ENV` vaut autre chose que `local`, `staging` et `production`
> comprises. Le middleware manquant n'ouvrait rien — c'est l'interface manquante qui ferme.
>
> **La leçon est celle que cette ardoise documente déjà en D-23 : une garde qui cherche un JETON ne
> mesure pas la PROPRIÉTÉ.** Ici le jeton cherché était `->middleware(...)` dans le provider du
> panel, et la propriété voulue « un inconnu peut-il administrer ». La dépendance répondait déjà
> non. *Une dette dont le diagnostic est faux est pire qu'une dette non écrite : elle fait
> travailler quelqu'un sur un danger imaginaire, et elle use la crédibilité de toutes les autres
> entrées du document.*
>
> **Gravité ramenée de 🟠 à 🟡** : ce n'est plus une question de sécurité, c'est une question de
> coût porté sans contrepartie. ⚠️ **[TCK-287](backlog/tickets/done/TCK-287-filament-supprimer-ou-securiser.md)
> porte encore la prémisse fausse dans son intitulé même (« supprimer ou sécuriser ») ; il reste à
> recadrer — l'arbitrage réel est « supprimer ou assumer », pas « supprimer ou sécuriser ».**

Deux dépendances composer (`filament/filament`, `filament/spatie-laravel-media-library-plugin`), un
panel monté sur `/admin` avec `->login()`, pour **une seule Resource** (Property, 6 fichiers) — alors
que le back-office réel est en Next.js.

**Le coût, lui, est réel, et il n'avait jamais été chiffré** — mesuré le 2026-08-15 :

- **29 paquets exclusifs** en `require`, c'est-à-dire atteignables depuis `filament/*` et depuis
  **aucune** autre racine du `composer.json` : tout `livewire/livewire`, `blade-ui-kit/blade-icons`,
  `nette/php-generator`, `openspout/openspout`, `ueberdosis/tiptap-php`, `scrivo/highlight.php`,
  `chillerlan/php-qrcode`, `kirschbaum-development/eloquent-power-joins`… Le sous-arbre complet en
  compte 66, mais 37 seraient là de toute façon ; ce sont les 29 qui partiraient avec Filament.
- **4,12 Mo d'assets compilés suivis par git**, sur 37 fichiers (`public/js/filament/`,
  `public/css/filament/`, et les 8 fontes Inter en `.woff2`) — pour un panel que personne n'ouvre.

Chacun de ces 29 paquets est une surface de mise à jour, une ligne dans `composer audit` (cf. D-00,
où cinq paquets ont accumulé 26 avis sans que personne ne regarde), et une contrainte de version sur
les montées de PHP.

**Preuve** : `vendor/filament/filament/src/Http/Middleware/Authenticate.php:32-39` ·
`app/Models/User.php:36` · résolution du graphe de `composer.lock` depuis les racines `filament/*`
moins les autres racines → 29 · `git ls-files 'takussan-api/public/*filament*'` → 37 fichiers,
4 319 468 octets.

**Trancher** : soit on supprime (une Resource de 6 fichiers, 29 paquets, 4,12 Mo), soit on assume en
ADR — et « assumer » veut alors dire implémenter `FilamentUser::canAccessPanel()`, **ce qui ouvrirait
le panel hors local**, aujourd'hui fermé. C'est le seul chemin par lequel ce panel peut devenir une
surface exposée : le sécuriser à moitié serait strictement pire que de ne rien faire.

### D-42 — Code mort et stubs menteurs côté frontend ✅ *soldé le 2026-08-12*

> **Soldé** : six fichiers supprimés — `NotificationContext.tsx` (provider monté nulle part), les
> quatre hooks stubs (tous **vides** : `export {}` sous un TODO qui promettait une API « pas encore
> prête », alors que les modules correspondants existent depuis des mois dans `lib/queries/`), et
> `useNotifications.ts` qui réexportait le contexte mort. **Zéro import exact** vérifié avant
> suppression ; `tsc` propre après.
>
> `mockData.ts` a été **scindé** plutôt que supprimé : il portait deux choses très différentes. Ses
> ~300 lignes d'annonces factices n'avaient aucun usage et sont parties ; ses constantes de
> navigation, elles, sont consommées **en production** par `Navbar` et `Footer` — elles vivent
> désormais dans `src/data/navigation.ts`. *Des données de navigation servies depuis un fichier
> nommé « mock » finissent par être supprimées par quelqu'un qui fait le ménage — ou pire, jamais
> relues parce que le nom promet qu'elles ne comptent pas.*
>
> **Reste ouvert** : `src/lib/api.ts` n'exporte toujours ni `API_URL` ni `API_BASE`, et 23 fichiers
> redéclarent chacun `.replace(/\/api$/, '')`.

- `src/context/NotificationContext.tsx` : provider monté nulle part, `useNotifications()` lève hors
  provider, **0 site d'appel** dans tout le dépôt.
- 4 hooks annoncent « TODO: implement when X API is ready » alors que les modules correspondants sont
  implémentés : `useLeases.ts`, `useMessages.ts`, `usePayments.ts`, `useMaintenance.ts`.
- `src/data/mockData.ts` (nom explicite) est importé par **deux composants de production** :
  `Navbar` (navLinks, categories) et `Footer` (footerLinks).
- `src/lib/api.ts` n'exporte ni `API_URL` ni `API_BASE` : **23 fichiers** relisent
  `process.env.NEXT_PUBLIC_API_URL` et redéclarent chacun `.replace(/\/api$/, '')`.

### D-43 — Le banc d'essai des migrations tournait sur le mauvais moteur ✅ *soldé le 2026-08-13*

Le job `migrations-mysql` (posé par D-05) et `docker-compose.yml` tournaient tous deux sur
`mariadb:11.4`, avec `utf8mb4_unicode_ci`. Le commentaire du job justifiait ce choix ainsi : *« il
tourne sur MariaDB parce que c'est ce que `apt install mariadb-server` pose sur le serveur »*.

**Personne n'avait exécuté cette commande.** Mesuré sur le serveur le 2026-08-13, en préparant le
premier déploiement :

```
$ dpkg -l | grep -Ei 'mysql-server|mariadb-server'
ii  mysql-server  8.0.46-0ubuntu0.24.04.3
$ sudo mysql -e "SELECT VERSION(), @@collation_server, @@character_set_server;"
8.0.46-0ubuntu0.24.04.3 | utf8mb4_0900_ai_ci | utf8mb4
```

Ce n'était donc pas un écart de version : **c'était le mauvais moteur**. MariaDB 11 et MySQL 8 ont
divergé pour de bon — collation par défaut, contraintes `CHECK`, colonnes `JSON` (natives chez
MySQL, alias de `LONGTEXT` chez MariaDB), noms d'index générés. Un DDL accepté par MariaDB 11.4 et
refusé par MySQL 8 passait le job et aurait cassé `migrate --force` au déploiement : **l'échec exact
que ce job existe pour empêcher**. Et `utf8mb4_unicode_ci` ne compare pas les chaînes comme
`utf8mb4_0900_ai_ci` — unicité des e-mails, `LIKE` de recherche.

La production n'ayant jamais été déployée, rien n'a cassé. Mais pendant six semaines le job a
affirmé une garantie qu'il ne tenait pas, à chaque exécution.

> C'est la sœur exacte de la leçon de D-04 : *ne jamais déduire l'état d'un environnement de la
> configuration qui le vise* — ici, d'une **commande d'installation supposée**. Le fichier
> `api-ci.yml` portait pourtant déjà un avertissement disant que 11.4 était « une hypothèse, pas
> une mesure » (TCK-289). L'avertissement était juste et il n'a rien empêché : *une hypothèse
> signalée reste une hypothèse exécutée.*

**Soldé** : `docker-compose.yml`, le job `migrations-mysql` et `docker/mysql-init.sql` portent
`mysql:8.0` et `utf8mb4_0900_ai_ci`. `scripts/check-db-engine.mjs` (Repo CI) garde leur accord :
toute image de base et toute collation écrites dans le dépôt doivent valoir celles de la production
mesurée, **et les déclarations exigées doivent être présentes** — la première version restait verte
quand on supprimait purement et simplement la ligne `--collation-server`. Le job de CI mesure en
outre `@@collation_server` du conteneur de service, qui n'accepte pas d'arguments de commande.
Fermé par TCK-289.

---

---

## 🟠 Parcours d'entrée — rôles jamais émis, portes manquantes

> **Mesuré le 2026-08-30**, huitième axe d'audit, déclenché par un signalement utilisateur : une
> bascule de profil qui rendait 422 sur `preview.takussan.com`. Les cinq entrées ci-dessous ont été
> trouvées en remontant ce seul symptôme.
>
> **Cet axe n'avait jamais été audité.** Les sept axes du 2026-08-12 portaient sur l'architecture, le
> backlog, les décisions, l'environnement, la documentation, les tests et la CI — tous mesurables
> depuis le dépôt sans jouer un parcours. *Un défaut qui n'apparaît qu'en traversant le produit ne se
> trouve pas en le lisant.*

### D-58 — `customer` et `tenant` ne sont jamais émis : quatre surfaces front sont mortes, dont un livrable P0 marqué `done` ✅ *corrigée le 2026-08-31* → [TCK-492](backlog/tickets/done/TCK-492-customer-et-tenant-jamais-emis-dans-roles.md)

> **Corrigée, non mergée.** `profileTypes()` dérive désormais `customer` (plancher) et `tenant`
> (bail en cours), sans nouvelle table. Coût mesuré : 6 → 7 requêtes.
>
> ⚠ **Le ticket avait sous-estimé une conséquence** : `customer` devenant le plancher, `isCustomer()`
> a cessé de discriminer, et **huit** sites front l'employaient comme tel — dont la chaîne
> `if (isCustomer) … else if (isOwner)` de `buildNavItems`, qui aurait donné le menu d'un acheteur à
> tous les professionnels. `isCustomerOnly()` porte désormais la discrimination.

`UserResource:52` émet `'roles' => $this->profileTypes()->all()`. `HasProfiles::profileTypes()` ne
peut rendre que six valeurs — `super_admin`, `agency_admin`, `agent`, `owner`, `broker`,
`service_provider`. **Ni `customer`, ni `tenant`, jamais.** Le front, lui, décide de tout le menu
là-dessus : `isCustomer()` et `isTenant()` (`lib/roles.ts:21` et `:45`) rendent donc constamment
`false`.

**Preuve** : `grep -n "'roles'" app/Http/Resources/UserResource.php` → une seule ligne, la 52 ·
`HasProfiles::profileTypes()` (lignes 187-210) — six `push()`, aucun `customer`, aucun `tenant` ·
`php artisan route:list` ne rend aucun autre émetteur de `roles`.

**Quatre surfaces en dépendent, et aucune ne s'allume :**

| Site | Ce qui ne se produit jamais |
|---|---|
| `AppSidebar.tsx:143` | `occupeUnLogement()` est `false` pour un acheteur pur → « Mes réservations », « Mes visites », « Mes baux » ne sont jamais rendues |
| `(accueil)/page.tsx:59` | le widget de check-list locataire livré par [TCK-266](backlog/tickets/done/TCK-266-tenant-onboarding-checklist.md) ne se monte pas |
| `overview/page.tsx:59` | `redirect('/app/overview/tenant')` est une branche morte |
| `AppShell.tsx:38` | `customerOnboardingActive` est `false` → le livrable **P0** de [TCK-253](backlog/tickets/done/TCK-253-onboarding-wizard-customer.md) ne se déclenche pas |

**L'origine est écrite, datée, et c'est ce qui rend l'entrée instructive.**
[TCK-278](backlog/tickets/done/TCK-278-rbac-profile-based-phase-1.md) (`created: 2026-05-17`) a remplacé
les rôles spatie par `profileTypes()` et a renvoyé la suite à plus tard, en toutes lettres dans son
§ *Hors périmètre* : *« Profile-isation de `customer` et `tenant` (création de `CustomerProfile` /
`TenantProfile`) → ticket séparé si besoin émerge. »* **Ce ticket séparé n'a jamais été créé** — et
TCK-253, `created: 2026-05-10`, `status: done`, lui est antérieur de sept jours.

> *Un renvoi à « un ticket séparé si le besoin émerge » n'est pas une décision, c'est une décision
> ajournée — et rien dans le dépôt ne surveille les ajournements.* Le besoin avait déjà émergé : il
> était livré, marqué `done`, et il a cessé de fonctionner le jour du cutover sans qu'un seul test
> rougisse.

**Et la spec n'a pas bougé** : `features.md#22-rôles--permissions` liste toujours en P0 les rôles
« `agency_admin`, `agent`, `owner`, `tenant`, `customer`, `service_provider` », et `models-spec.md`
note *« customer/tenant dérivés »*. C'est le code qui a divergé de la spec.

**Portée** : c'est le public le plus nombreux d'une plateforme immobilière — celui qui cherche à
louer ou à acheter — qui n'a ni rôle, ni onboarding, ni menu.

### D-59 — Le courtier est un profil commutable sans aucune surface ✅ *corrigée le 2026-08-31* → [TCK-495](backlog/tickets/done/TCK-495-le-courtier-est-un-profil-sans-surface.md)

`broker` est dans `ActiveProfileResolver::TYPE_MAP` — donc dans le sélecteur d'espaces et dans
`GET /api/me/profiles` — et il est émis dans `roles`. En face, rien.

**Preuve**, mesurée le 2026-08-30 :

```bash
php artisan route:list --json | jq '[.[] | select((.uri + .action + (.name//"")) | test("broker";"i"))] | length'
# → 0
find takussan-web/src/app -ipath '*broker*'        # → aucun résultat
grep broker takussan-web/src/types/user.ts         # → aucun résultat
```

Zéro route API, zéro page, absent de l'union `UserRole` côté front, aucun assistant, et aucun chemin
— invitation comprise — qui crée un `BrokerProfile`. Si un compte en obtenait un, tous les prédicats
`isX()` rendraient `false` et son menu serait vide : D-58, en pire, puisque là le compte a
explicitement choisi cet espace.

`features.md#22` et `models-spec.md#36-brokerprofile-` le décrivent pourtant au présent, et
`features.md#21` cite « un courtier indépendant collaborant avec C et D » comme cas d'usage du
multi-profil.

> ✅ **Corrigée, non mergée** — TCK-495, branche `feat/lot-vague-56`. Issue retenue : **le courtier
> SORT de la surface commutable, sans quitter la base**
> ([ADR-0027](adr/0027-le-courtier-sort-de-la-surface-commutable.md)). L'alias quitte `TYPE_MAP`,
> `profileTypes()` et `HasProfiles::profiles()` ; modèles, tables, migrations, factories et seeders
> restent ; les lectures de modèle aussi (console super-admin, export RGPD, `PropertyResource`). Les
> deux specs suivent.
>
> ⚠ **Le ticket n'avait pas vu le point qui casse** : `ProfileResource` demande son alias à
> `aliasFor()`, **qui lève** pour une classe absente de `TYPE_MAP`. Retirer l'alias sans retirer le
> profil de `User::profiles()` rendait **500** sur `GET /api/me/profiles` à tout compte portant un
> `BrokerProfile` — et les seeders en fabriquent un. Ablation faite : l'exception se reproduit au
> mot près.
>
> ⚠ **Et la garde d'AC2 a d'abord été un faux vert.** Écrite en un temps — « cet alias ouvre plus
> que le socle » —, elle restait VERTE en remettant `broker` dans `TYPE_MAP` : un alias absent de
> `UserRole` n'est reconnu par aucun prédicat, `isCustomerOnly()` le rend `true`, et le menu client
> COMPLET lui est servi. *Un rôle inconnu qui reçoit le menu le plus fourni est le pire des faux
> verts.* Le premier temps — « cet alias est un rôle que le front connaît » — a été ajouté après
> l'ablation qui n'a pas rougi.

### D-64 — La liste des rôles ciblables par une annonce est recopiée, et il lui manque deux rôles

`ROLE_SLUGS` (`src/components/admin/super/announcements.tsx`) est une recopie à la main de la liste
des rôles. `AnnouncementResolver::…` croise `segment.roles` avec `HasProfiles::profileTypes()` : un
slug absent de `profileTypes()` cible **zéro compte**, en silence, sans rien dire à qui rédige
l'annonce.

**Preuve**, mesurée le 2026-08-31 : `profileTypes()` émet `customer` et `tenant` depuis TCK-492 ;
`ROLE_SLUGS` ne les porte pas. Un super-admin ne peut donc **pas** adresser une annonce à l'ensemble
des comptes authentifiés, ni aux locataires — les deux publics les plus nombreux.

TCK-495 a retiré `broker` de cette liste (il ne ciblait plus personne), mais **n'a pas ajouté** les
deux manquants : ce serait ouvrir un ciblage neuf, ce qui est une décision de produit et non un
effet de bord du retrait du courtier.

*Pas de ticket : décider si « tous les comptes » et « les locataires » doivent être des cibles
d'annonce relève du produit. La correction technique, elle, est connue — dériver la liste au lieu de
la recopier, comme `SelectActiveProfileRequest` le fait déjà côté back.*

### D-60 — Trois profils sur six ne s'obtiennent que sur invitation, et rien ne le dit

`app/onboarding/{owner,agent,service-provider}/page.tsx` redirigent toutes trois vers `/app` si le
profil correspondant **n'existe pas déjà**. Ce ne sont donc pas des portes d'entrée : ce sont des
écrans de finalisation d'invitation.

**Preuve** : les trois pages portent la même forme — `getMyProfilesAction()` puis
`profilesRes.data.data.find(p => p.type === '<type>')`, et `redirect('/app')` si absent (lignes 40-42,
40-42 et 47-51 respectivement).

La seule porte en libre-service est `/onboarding/host`, atteignable par le seul `usePublishIntent`
(« Publier un bien »). Un prestataire — plombier, électricien, société de nettoyage — qui arrive sur
le site n'a aucun moyen de se déclarer, et **aucune page ne lui explique qu'il doit se faire
inviter**. Le pattern d'invitation unifié est bien la décision produit (`features.md#21`, §
*Onboarding parcours*, P0) ; ce qui manque, c'est de le **dire** à qui frappe à la porte.

*Pas de ticket : la décision produit — faut-il une porte en libre-service, ou une page qui explique
l'invitation ? — n'est pas instruite.*

### D-61 — L'assistant hôte fabrique deux espaces indiscernables ✅ *corrigée le 2026-08-31* → [TCK-497](backlog/tickets/done/TCK-497-deux-espaces-indiscernables-pour-un-particulier.md)

> **Corrigée, non mergée.** Issue retenue : fusionner. `ProfileResource` expose `agency.kind`, et le
> sélecteur ne propose qu'une entrée pour une agence `individual` — le slug, qui portait un rang de
> collision globale, n'est plus affiché sous un nom de particulier. Aucun profil supprimé, aucune
> capacité perdue (le résolveur fait un OR entre profils d'une même agence).

`HostIndividualOnboardingService::onboard()` crée dans une seule transaction une `Agency`, un
`AgencyAdminProfile` et un `OwnerProfile` — les trois pour une seule personne, dans la même agence.
`ProfileSwitcher` libelle chaque entrée par `profile.agency.name`, et les deux profils pointent la
même agence : les deux lignes **ne peuvent pas** différer.

```
Administrateur   Espace de Mouhamadoul Amine THIAM
                 espace-de-mouhamadoul-amine-thiam-3
Propriétaire     Espace de Mouhamadoul Amine THIAM
                 espace-de-mouhamadoul-amine-thiam-3   ← identique
```

Le choix n'est pas cosmétique : les capacités sont additives par profil (ADR-0003) et le menu en
dépend. On demande donc d'arbitrer entre deux options que rien ne distingue à l'écran.

**Second défaut, indépendant** : `uniqueSlug()` incrémente sur collision **globale**, et le nom
d'agence est dérivé du nom de la personne. Deux homonymes se marchent dessus, et un identifiant
destiné à l'URL publique finit par porter un rang qui ne signifie rien.

### D-62 — Après une inscription Google, le compte atterrit sur un tableau de bord vide sans qu'on lui ait rien demandé ✅ *corrigée le 2026-08-31* → [TCK-493](backlog/tickets/done/TCK-493-question-d-intention-apres-inscription.md)

> **Corrigée, non mergée.** Les quatre chemins d'inscription mènent à `/onboarding/intention`, qui
> décide seule s'il y a lieu de demander quoi que ce soit.
>
> ⚠ **La prémisse « rien à créer côté API » était fausse** : `PATCH /api/me` n'accepte pas des
> `preferences` libres, il a une liste blanche — recopiée en DEUX exemplaires, dans la validation et
> dans le contrôleur. Les deux sont désormais `UpdateMeRequest::PREFERENCE_FIELDS`.

`OAuthProvisioningService::provision()` crée un `User` **sans aucun profil et sans téléphone** ;
`auth/oauth/[provider]/callback/page.tsx:40` redirige en dur vers `/app`. Combiné à D-58, le compte
arrive donc sur un tableau de bord dont trois entrées de menu subsistent et qui affiche « Aucune
activité pour le moment ».

Aucun des deux chemins d'inscription ne pose la question qui oriente tout le reste — *chercher un
logement, ou en proposer un ?* L'asymétrie est le point : le chemin e-mail passe au moins par
`/auth/verify-email`, le chemin Google va directement au vide.

**Preuve** : `provision()` (lignes 78-99) — `type: 'individual'`, aucun profil créé ·
`callback/page.tsx:20` — `params.get('redirect') ?? '/app'` · `auth/register/page.tsx:26-33` —
`defaultValues` sans champ d'intention.

### D-63 — L'alias `agency_admin` était refusé par la validation de la bascule de profil ✅ *mesurée et corrigée le 2026-08-30* → [TCK-498](backlog/tickets/done/TCK-498-alias-agency-admin-refuse-par-la-validation.md)

> **Corrigé, non mergé.** `SelectActiveProfileRequest` dérive désormais son motif de
> `ActiveProfileResolver::TYPE_MAP` au lieu de le recopier, et un test parcourt chaque alias de la
> carte en exigeant 403 et jamais 422.

`TYPE_MAP` porte cinq alias ; la regex de validation en listait quatre, sans `agency_admin` — c'est-à-dire
sans celui que `HostIndividualOnboardingService` épingle lui-même comme profil actif (TCK-271). Un
hôte pouvait donc quitter son espace Administrateur pour son espace Propriétaire, et jamais y
revenir : **422 sur son propre profil, que `GET /api/me/profiles` venait de lui proposer.**

Le même oubli vivait dans le garde de `/onboarding/host`, qui testait `owner` et `agent` sans
`agency_admin`.

**Preuve** : reproduit par test avant correction, au message près du signalement — *« The profile id
field format is invalid »*. `SelectActiveProfileTest` comptait six cas, tous sur `owner:` et `agent:`.

> **C'est la deuxième occurrence du même motif, et c'est ce qui compte.**
> [TCK-329](backlog/tickets/done/TCK-329-profiletype-front-ignore-agency-admin.md) avait déjà payé une
> liste d'alias écrite à la main qui avait dérivé — `PROFILE_TYPES`, où `agency_admin` manquait
> aussi. La garde posée alors **ne couvre que le front**, et le back portait une seconde copie, dans
> une regex, que rien ne regardait. *Une garde posée à l'endroit où le défaut a fait mal ne couvre
> pas le défaut : elle couvre l'endroit.* La parité sur l'axe des rôles reste à poser
> ([TCK-494](backlog/tickets/done/TCK-494-garde-de-parite-sur-l-axe-des-roles.md)).

---

## 🟡 Consignées en dette par décision du porteur — analyse par acteur (2026-10-06)

L'analyse par acteur du 2026-10-06 (vague 73, TCK-586 → TCK-602) a relevé 160 améliorations. Cinq
points ont été **consignés ici plutôt que ticketés**, sur décision du porteur : ils sont réels, mais
leur moment n'est pas venu. *Une dette consignée n'est pas une dette oubliée : elle porte sa preuve et
la condition qui la rouvrira.*

### D-65 — La messagerie et les notifications « en temps réel » interrogent l'API en boucle

`docs/features.md` §1.7 promet en **P1** une « Notification en temps réel (in-app + email) ». Le code
interroge :

- le fil ouvert toutes les **3 s** (`takussan-web/src/lib/queries/conversations.ts:279`) ;
- la liste des conversations toutes les **10 s** (`:135`) ;
- la cloche toutes les **30 s** (`takussan-web/src/components/layout/NotificationBell.tsx:75`).

Aucun transport de diffusion n'est provisionné : `BROADCAST_CONNECTION=log` dans `.env.example:108`
**et** dans `.env.docker:163`, aucune dépendance `reverb`/`pusher`/`laravel-echo` dans
`takussan-web/package.json` ni `takussan-api/composer.json`. L'événement `NewNotification` émis par
`NotificationService` part donc dans le journal. Mesuré le 2026-10-06.

**Ce que ça coûte** : un fil laissé ouvert, c'est de l'ordre de 1 200 requêtes par heure — sur un
forfait mobile prépayé, c'est la donnée du client qui paie, et sur le serveur une charge sans
rapport avec l'activité réelle.

*Pas de ticket, sur décision du porteur (2026-10-06) : le temps réel demande un service
d'infrastructure de plus sous Dokploy (Reverb, ou SSE par le BFF), donc un ADR. À rouvrir quand
l'API sera en production et que la charge ou le coût mobile seront mesurables. Un repli progressif
(3 s → 15 s → 60 s après inactivité, arrêt hors focus) reste possible sans ADR.*

### D-66 — Les rôles de collaborateur `co_owner` et `viewer` se saisissent et n'ouvrent rien

`PropertyCollaborator.role` accepte `manager | co_owner | agent | viewer`
(`takussan-api/app/Models/Enums/CollaboratorRole.php:7-10`, validé par
`StorePropertyCollaboratorRequest`), et `docs/models-spec.md` les décrit. Mais **aucune policy ne lit
les collaborateurs d'un bien** : `grep -rn collaborat takussan-api/app/Policies` → 0 ;
`CollaboratorRole::` n'est lu que par `PrimaryPropertyContact` (pour `Agent`). Un proche ajouté en
`viewer`, ou un co-indivisaire en `co_owner`, n'obtient donc **aucun** accès — pas même la lecture du
bien, puisque `PropertyPolicy::view` n'accorde qu'au propriétaire, au membre de l'agence active et au
super-admin. Mesuré le 2026-10-06.

⚠ **Une exception, et elle va dans le mauvais sens** : hors des policies,
`InventorySignatureService.php:110-118` laisse **tout** collaborateur accepté du bien — `viewer` compris
— signer l'état des lieux **comme bailleur**. Elle ne joue aujourd'hui que pour les lignes des seeders,
puisqu'aucune route ne pose `accepted_at`. Ce n'est pas cette dette-ci, c'est un défaut : **TCK-596 le
corrige**. *Un rôle qui n'ouvre rien, sauf le seul geste qui engage le bailleur.*

**Pour qui ça compte** : le bailleur de la diaspora, qui voudrait laisser un proche sur place suivre
visites, maintenance et loyers — c'était la fonction la plus demandée du rapport « bailleur ».

*Pas de ticket, sur décision du porteur (2026-10-06). Condition de réouverture : TCK-587 (cloisonnement
des bailleurs d'une même agence) fusionné — c'est le même endroit des policies, et ouvrir des accès
avant d'avoir fermé ceux qui fuient serait les ouvrir sur une base fausse.*

**Condition de réouverture remplie, la décision revient au porteur** (P86.02, TCK-1476,
2026-10-22) : TCK-587 est `done`, et `co_owner` comme `viewer` ne lisent toujours rien du bien
qui les nomme (`PropertyPolicy::view`). Reste à choisir entre ouvrir une lecture (bien, baux,
loyers) et retirer les deux rôles. D'ici là, le front n'affiche plus `viewer` sous « Lecture
seule », qui promettait une lecture que l'API ne donne pas, mais sous « Lecteur (sans accès) ».

### D-67 — Aucun relevé Wave Business ni Orange Money réel n'a servi à régler l'import des relevés

Le rapprochement bancaire lit un CSV par un mapping de colonnes (`takussan-api/app/Services/Accounting/StatementParser/CsvDriver.php:12`,
`DEFAULT_MAPPING` : `date` / `amount` / `label`, date `d/m/Y`, séparateur `,`), fusionné avec
`agencies.bank_csv_mapping` (`:29`). Ce format par défaut n'est celui d'**aucun** export connu de
Wave Business ni d'Orange Money : personne n'a eu un fichier réel entre les mains. Les colonnes, le
format de date, les séparateurs, le CSV ou le XLSX, et le montant brut ou net des frais marchands
sont **inconnus**. Mesuré le 2026-10-06.

TCK-593 corrige ce qui ne dépend pas d'un fichier réel — le mapping de l'agence devient réglable
depuis l'écran, le séparateur décimal est déclaré au lieu d'être deviné, les lignes ignorées sont
comptées et montrées — mais **ne livre aucun préréglage de colonnes par fournisseur**.

*Pas de préréglage, sur décision du porteur (2026-10-06). Condition de réouverture : un export réel
de chaque fournisseur, même anonymisé. Un préréglage écrit sans fichier serait une supposition
présentée comme un format.*

### D-68 — Le NINEA et le RCCM ne sont contrôlés que par leur longueur

`SubmitAgencyUpgradeRequestRequest.php:31` valide le NINEA par `['required', 'string', 'max:30']` ;
aucune règle ne porte sur sa forme, ni sur celle du RCCM, dans aucune `FormRequest`
(`grep -rn ninea takussan-api/app/Http/Requests`). Une saisie fantaisiste passe donc au dossier KYC
et à la revue du super-admin, qui est aujourd'hui le seul contrôle. Mesuré le 2026-10-06.

TCK-601 détecte un NINEA ou un RIB professionnel **déjà porté par une autre agence**, par une
comparaison normalisée (espaces, casse) qui ne suppose aucun format — mais n'écrit aucune règle de
forme.

*Pas de règle de forme, sur décision du porteur (2026-10-06). Condition de réouverture : trois à cinq
échantillons réels (NINEA avec et sans COFI, RCCM de Dakar et d'une autre juridiction). Une regex
écrite sur une hypothèse refuserait des agences réelles, et ce refus-là ne se voit pas : l'agence
abandonne simplement.*

### D-69 — Cinq capacités du catalogue ne sont jugées par aucun geste, et TCK-587 ne les branche pas

TCK-587 pose une garde : toute capacité de l'enum `Capability` est soit lue par au moins un geste,
soit inscrite à un inventaire « sans lecteur » qui ne peut que décroître. Il branche celles dont un
ticket de la vague porte le geste (`maintenance.*` par TCK-592, `payouts.approve` et
`agency.update_billing` par TCK-594…). Cinq restent **sans aucun geste qui les attende** :
`agency.update`, `agency.upgrade_request`, `payments.refund`, `messaging.broadcast`,
`messaging.archive`. Elles s'accordent dans l'éditeur de rôles et ne changent rien — l'éditeur le
dira désormais (« sans effet pour l'instant »). Relevé du 2026-10-06 (passe de correction de TCK-587).

**Mise à jour du 2026-10-22 — il en reste quatre.** `agency.update` juge désormais la configuration
des indicateurs et des alertes de seuil (`AgencyIndicatorPolicy`, [TCK-1701](backlog/tickets/done/TCK-1701-indicateurs-et-alertes-par-capacite.md),
P82.04) : sa ligne a quitté l'inventaire, cliquet 7 → 6. Restent `agency.upgrade_request`,
`payments.refund`, `messaging.broadcast`, `messaging.archive`.

**Mise à jour du 2026-11-16 — il en reste trois.** `payments.refund` juge désormais le geste « Doublon
remboursé » d'une échéance de bail (`POST /api/lease-payments/{id}/duplicate-refunded`, `LeasePolicy`,
[TCK-608](backlog/tickets/done/TCK-608-part-versee-et-doublon-a-rembourser.md)) : sa ligne a quitté
l'inventaire (`CapabilityEnforcementInventory`), cliquet 6 → 5 — les deux autres lignes sont réservées à
la plateforme. Restent `agency.upgrade_request`, `messaging.broadcast`, `messaging.archive`.

*Pas de ticket : brancher une capacité sans geste, c'est inventer le geste. Condition de réouverture :
le ticket qui crée le geste (remboursement, diffusion, archivage de conversation…) la branche et la
retire de l'inventaire ; la garde de TCK-587 l'exige, puisque l'inventaire ne peut que décroître.*

---

## 🟡 Consignées en dette par décision du porteur — promotion de la vague 73 (2026-10-09)

Deux points relevés pendant la promotion de la vague 73 en préproduction (#349, rejouée par #352
après #351 et #353). Le porteur les a consignés ici le 2026-10-12.

### D-70 — `mark-processed` ignore la date réelle d'un reversement, sans le dire

`POST /api/payouts/{payout}/mark-processed` ne déclare pas `processed_at` :
`takussan-api/app/Http/Requests/Api/MarkProcessedPayoutRequest.php:44-56` ne valide que
`payment_method`, `transaction_id`, `notes` et `payout_method_id`. `validated()` écarte donc le champ,
et `takussan-api/app/Services/Model/PayoutService.php:308` (`$data['processed_at'] ?? now()`) horodate
le reversement **au moment de la saisie**. Un client qui envoie la date n'obtient ni 422 ni
avertissement : elle disparaît.

Ce que l'horodatage commande, et qui hérite donc de la date de saisie :

- le rapprochement bancaire, qui ne propose un reversement qu'à ±7 jours du débit du relevé
  (`ReconciliationMatcher.php:46-47`) : un chèque saisi plus de sept jours après son débit n'est
  jamais proposé ;
- la ligne de restitution de caution, payée à `processed_at` (`PayoutService.php:321`) ;
- le relevé du propriétaire (`OwnerStatementService.php:82`).

Le reversement **plateforme**, lui, exige la date (`MarkPlatformPayoutPaidRequest.php:17`,
`required|date`) : les deux gestes symétriques ne suivent pas la même règle. Le repli `?? now()`
laisse penser que la date devait être acceptée.

Trouvé le 2026-10-09, par le seul test qui envoyait la date : `PayoutReachesReconciliationTest` a
rougi à minuit UTC, quand la date réelle est sortie de la fenêtre (corrigé par #353, horloge figée).

*Décision du porteur, pas un correctif : accepter la date réelle change le contrat de l'API.
Condition de réouverture : le porteur tranche. Si la date est acceptée, la règle porte ses bornes
(ni future, ni antérieure à l'approbation), un test qui envoie une date passée, et le même
traitement pour les deux gestes.*

### D-71 — Les clés d'environnement de la vague 73 ne sont pas posées en préproduction

Re-mesuré le 2026-10-12 dans les conteneurs servis (`takussan-api-preview-4iza80-api-1` et
`takussan-web-preview`). Le relevé est **présente / absente**, jamais la valeur :

| Clé | API | Front | Effet de l'absence (défauts de `config/`, relus) |
|---|---|---|---|
| `PUBLIC_CACHE_REVALIDATE_URL` / `_SECRET` | absentes | absente | aucune révocation ne part : une fiche dépubliée reste servie jusqu'à 300 s (ADR-0052) |
| `API_INTERNAL_URL` | — | **présente depuis le 2026-10-18** (`http://takussan-api-preview:8080`) | — ; absente, le serveur Next appelait l'API par son URL publique |
| `VISITOR_IP_TRUSTED_HOPS` | — | **présente depuis le 2026-10-18** (`2`, mesurée) | — ; absente, défaut 1 : l'API voyait l'IP de Cloudflare, pas celle du visiteur, et les limiteurs par visiteur étaient partagés |
| `SEARCH_ALERTS_WHATSAPP_ENABLED` | absente | — | faux : voulu tant que le gabarit Meta n'est pas approuvé |
| `SMS_LOG_FALLBACK` | absente | — | faux : voulu, jamais hors développement |
| `PHONE_LOGIN_ENABLED` | **présente** | — | `config:show auth.phone_login` → **`enabled true`** |

⚠ **La connexion par téléphone est allumée, et aucun fournisseur SMS ne l'est.** Des 21 clés que
lit `config/sms.php` (hors `APP_ENV`), **aucune** n'est posée dans le conteneur de l'API. L'en-tête
de la clé (`.env.example`, TCK-589) dit qu'elle s'allume « par une personne, après un envoi réel
mesuré » : en préproduction, un code de vérification ne peut pas partir aujourd'hui.

Les valeurs attendues sont écrites dans `docs/infra/hebergement.md`, « À poser par le porteur —
TCK-598, ADR-0052 ». `VISITOR_IP_TRUSTED_HOPS=2` y est **inféré**, pas mesuré, et
`API_INTERNAL_URL` visait l'hôte `api`, que chaque pile déclare sur `dokploy-network` ; depuis
TCK-880 (ADR-0069 § 4), la valeur est `http://takussan-api-preview:8080`, un alias propre à
l'environnement. À mesurer avant de poser.

**Re-mesuré le 2026-10-18** (même commande, et la même sur `takussan-web-preview`) : seule
`API_INTERNAL_URL` a changé — posée sur le front, conteneur redéployé, l'API jointe par ce nom
(`/up` → `200`). Le relevé d'IP d'ADR-0052 § 6 « avant » n'a pas été fait ; « après » se fait
avec le porteur, depuis deux réseaux, en posant `VISITOR_IP_TRUSTED_HOPS` (TCK-720, AC7).
**Plus tard le même jour** : `VISITOR_IP_TRUSTED_HOPS=2` posée et lue par le conteneur, après les
relevés « avant » et « après » depuis un réseau. Les rendus sont comptés sur l'IP du visiteur, et un
`X-Forwarded-For` forgé ne change pas la clé (détail dans `hebergement.md`). Reste le second réseau.

*Décision du porteur : la préproduction reste sur ces défauts pour l'instant, et il reprend la main
sur les variables de la production. Condition de réouverture : la pose des clés dans Dokploy, avec
pour chacune la mesure qui la justifie, puis le relevé de `hebergement.md` mis à jour. Commande de
re-mesure, qui n'imprime que des noms :*

```bash
ssh root@178.18.247.62 'for k in PUBLIC_CACHE_REVALIDATE_SECRET API_INTERNAL_URL VISITOR_IP_TRUSTED_HOPS PHONE_LOGIN_ENABLED; do docker exec takussan-api-preview-4iza80-api-1 sh -c "[ -n \"\${$k:-}\" ] && echo \"$k présente\" || echo \"$k absente\""; done'
```

## 🟡 Rattachée à la phase F par décision du porteur (2026-10-15)

### D-72 — Le référencement n'est pas en ligne : aucun site public n'est servi

> **Re-mesuré (2026-10-25).** Le titre de cette entrée disait jusqu'ici « `www.takussan.com` sert
> `master` du 2026-08-15 ». Ce n'est plus vrai depuis la suppression de Vercel : son dernier
> déploiement date du 2026-10-15, et le 2026-10-18 ni `www.takussan.com` ni `takussan.com` n'avaient
> d'enregistrement DNS (CLAUDE.md, § Workflow git). Il n'y a donc plus de site en retard : il n'y a
> pas de site. Le relevé du 2026-10-15 ci-dessous reste exact à sa date. La décision et la
> condition de clôture ne changent pas.

Relevé par la piste P09.01 (2026-10-15, `25820d04`) : `origin/master` est à `fefe2c87`
(2026-08-15), sans `robots.ts` ni `sitemap.ts`, et `origin/dev` le devançait de 1 885 commits. Tout
le travail de référencement — TCK-431 à 436 et 598 : sitemap, `robots.txt`, canoniques, `hreflang`,
préfixe de langue d'ADR-0026 — n'existe qu'en préproduction et en local. Mesuré par la session le
même jour sur `www.takussan.com` : `/robots.txt` et `/sitemap.xml` rendent `404`, `/fr` aussi, et
`/` rend `200` sans canonique, `hreflang` ni `og:*`.

*Décision du porteur (2026-10-15) : traité dans la phase F (TCK-517), et non avant.* Les gestes
sont écrits dans le plan de la phase F depuis le 2026-10-17 (piste P34.01) : propriété Search
Console par DNS TXT et relevé de l'index en F1, étape 7 ; contrôle du sitemap servi en F3, étape 3 ;
soumission en F3, étape 7 ; relevé à J+7 en F5, étape 1. Condition de clôture : la soumission faite
et le relevé de J+7 reporté dans le ticket F.

## 🟡 Consignée en dette par un ADR — audit UX de la partie connectée (2026-11-10)

### D-73 — Les pièces jointes de la messagerie ne seront analysées par aucun antivirus

**Dette ouverte le 2026-11-11 par TCK-2631** (photos et documents dans la messagerie :
`SendMessageConversationRequest::ATTACHMENT_RULES`, `ConversationController::pieceJointe()`). L'amendement du 2026-11-10 d'[ADR-0038](adr/0038-note-vocale-dans-la-messagerie.md)
ouvre les types `image` et `document` aux messages, sans analyse antivirus : **le dépôt n'en a
aucune** (relevé du 2026-11-10 : aucune dépendance ni service d'analyse dans `takussan-api/`). Un
PDF piégé passerait d'un participant à un autre.

Pourquoi l'ADR l'accepte : seuls les participants actifs du fil lisent la pièce, par URL signée
(`PrivateMediaAccess`), jamais par lien public — le risque est celui d'une pièce jointe de courriel
entre deux personnes qui se connaissent. Les bornes de taille et de type sont la protection ; les
images sont nettoyées de leurs métadonnées, un PDF ne l'est pas.

*Condition de réouverture (ADR-0038, amendement du 2026-11-10)* : une pièce jointe devient lisible
hors du fil (partage, publication, coffre de documents), ou un fil s'ouvre à des inconnus. Le
ticket qui le ferait doit traiter cette dette avant de fusionner.

## 🟡 Consignée en dette par décision du porteur — chantier du référencement (2026-11-28)

### D-74 — Les comptes sociaux de Takussan ne sont pas dans `sameAs`

**Dette ouverte le 2026-11-28** par [ADR-0141](adr/0141-le-referencement-de-reference-pages-de-lieu-indice-et-robots.md)
§ 7. Takussan a des comptes TikTok, Instagram et Facebook (dit par le porteur le 2026-11-28), mais le dépôt n'en
connaît aucune adresse : le JSON-LD `Organization` de `takussan-web/src/lib/jsonld-site.ts` ne porte donc pas de
`sameAs`. *Décision du porteur : l'adresse est une valeur de configuration, jamais en dur, et il la fournit avant
la production.* Une adresse devinée serait pire qu'une absence : une affirmation fausse sur l'identité du site.

Le mécanisme est livré par TCK-3020 : la clé serveur `COMPTES_SOCIAUX`, lue au rendu (vide = pas de `sameAs`, une
adresse non `https://` écartée et journalisée) ; la valeur manque.

*Condition de clôture* : les trois adresses posées dans l'environnement de production (action de déploiement
`docs/deploiement/actions/2026-11-28-adresses-des-comptes-sociaux.md`), et `sameAs` relevé dans le HTML servi par
`https://www.takussan.com/fr`.

## Ce que cet inventaire ne couvre pas

Il est dérivé de ce qu'on peut **mesurer depuis le dépôt** : fichiers, historique git, exécution des
suites, configuration. Il ne dit rien de :

- **la production réelle**, pour l'essentiel — et les exceptions se comptent, chacune datée :
  le moteur de base (mesuré sur le démon le 2026-08-13, D-43), l'API de production (sondes HTTP +
  journaux de `deploy.yml`, le 2026-08-20, D-04) et le front de production (sondes HTTP + bundle
  servi + API GitHub *Deployments*, le 2026-08-20, D-10). Tout le reste — D-01, D-02, D-03 — est
  encore **déduit de scripts et de guides, pas d'un serveur observé**, et D-43 comme D-04 montrent
  ce que cette déduction coûte : les deux ont dû être corrigées après mesure, dans un sens qu'aucune
  lecture n'aurait donné ;
- **ce que le produit devrait faire** — la question fonctionnelle appartient à `docs/features.md` ;
- **l'ergonomie et l'accessibilité** — aucune campagne navigateur n'a été menée dans ce chantier ;
- **une fiche codée sans le dire** — un ticket implémenté dont le frontmatter n'a jamais bougé reste
  invisible ici comme dans le backlog. `check-backlog.mjs` attrape le pointeur pourri, la dépendance
  incohérente et le statut contredit par git ; il ne peut pas deviner qu'on a codé sans le dire.

---

### D-53 — Le tableau de bord de sécurité montrait 3 vulnérabilités sur 23 ✅ *mesuré et soldé le 2026-08-16*

> **Re-mesuré le 2026-08-16 au soir, après le correctif — et le tableau de bord est FAUX DANS
> L'AUTRE SENS.** Il annonce désormais **4 alertes ouvertes** (2 hautes, 2 modérées). Les quatre
> sont périmées, vérifié une par une :
>
> | # | Paquet | Manifeste déclaré | Plage vulnérable | Réalité mesurée |
> |---|---|---|---|---|
> | 4 | `nanoid` | `takussan-web/package-lock.json` | `< 3.3.18` | le lock porte **3.3.18** — la version corrigée |
> | 1-3 | `vite` | **`package.json`** (racine) | `<= 6.4.1` / `<= 6.4.2` | **il n'existe aucun `package.json` à la racine** ; `takussan-api` résout `vite` en **8.2.1** |
>
> L'alerte `nanoid` a été ouverte **le jour même**, et le correctif (`ab064b0b`, celui qui solde
> cette entrée) a atterri le même jour : elle a été créée sur un état déjà dépassé. Les trois
> `vite` datent d'avril et de juin, et pointent un manifeste qui n'existe pas.
>
> **Le défaut est le même que celui décrit plus bas, à l'identique : le tableau de bord ne suit pas
> les vrais manifestes.** Il en ratait vingt hier, il en invente quatre aujourd'hui — et c'est
> cohérent, puisque c'est la même cause. *Un tableau de bord qu'on a vu sous-compter et
> sur-compter n'est pas « à peu près juste » : c'est une source qu'il faut confronter à chaque
> lecture, comme n'importe quelle autre.*
>
> **Rien à corriger dans le code.** Ce qui reste est une configuration Dependabot à faire pointer
> sur `takussan-api/package.json`, `takussan-web/package.json` et les deux `composer.json` — et
> quatre alertes à fermer. Commandes de re-mesure :
> `gh api repos/thiambara/takussan/dependabot/alerts --jq '.[] | select(.state=="open")'`, puis
> `npm ls <paquet>` dans le manifeste concerné.

**D-00 avait solidement traité le côté PHP** — `composer audit` rend toujours *« No security
vulnerability advisories found »*. Le côté **npm n'avait jamais été audité du tout**, et il portait
23 vulnérabilités.

| Source | Ce qu'elle annonçait |
|---|---|
| Tableau de bord GitHub / Dependabot | **3** (1 haute, 2 modérées), toutes sur `vite` |
| `npm audit` dans `takussan-api` | **5** — dont **2 CRITIQUES** : `shell-quote`, `concurrently` |
| `npm audit` dans `takussan-web` | **18** — dont **11 hautes**, `next` lui-même en tête |

**Un écart de 3 contre 23 n'est pas un retard d'indexation, c'est un angle mort — et il a une
cause précise.** Les trois alertes visibles portaient `manifest_path: "package.json"`, un chemin
**nu**. Or aucun `package.json` n'a jamais existé à la racine (`git log --all -- package.json` ne
rend rien) : les manifestes réels sont `takussan-api/package.json` et `takussan-web/package.json`.
Les alertes étaient donc ancrées sur un fichier **inexistant** — Dependabot ne pouvait ni les
réévaluer, ni les fermer, ni surtout en produire d'autres pour les deux vrais manifestes. Créées les
2026-04-07 et 2026-06-20, elles n'avaient jamais bougé depuis.

> **⚠️ Le piège de lecture, et il a failli fonctionner.** L'avis Dependabot affichait une plage
> `vite <= 6.4.2` alors que le dépôt tourne sur vite 8 : la conclusion évidente était « faux positif,
> rien à faire », et elle a été écrite avant d'être vérifiée. `npm audit` a montré qu'il existe une
> plage **parallèle**, `8.0.0 - 8.0.15`, et que la version installée y tombait — la vulnérabilité
> était bien réelle. *Lire l'avis ne remplace pas mesurer l'arbre de dépendances.* C'est la règle
> maison « ne jamais déduire l'état d'une chose de la documentation qui la décrit », appliquée cette
> fois aux avis de sécurité eux-mêmes.

**Ce qui a été corrigé** — `npm audit fix` des deux côtés, plus une montée explicite de `next`
(épinglé à l'exact `16.2.3`, ce qui empêchait `audit fix` de le toucher) vers **16.3.1**, non-majeure.

| | avant | après |
|---|---|---|
| `takussan-api` | 5 (2 critiques, 3 hautes) | **0** |
| `takussan-web` | 18 (11 hautes, 4 modérées, 3 basses) | **0** |

Vérifié après montée : `npm run build` **exit 0** des deux côtés (le build Next complet, pas
seulement le typage), `npx tsc --noEmit` propre, **885 tests front**, 0 erreur ESLint.

**La cause structurelle est fermée** : `.github/dependabot.yml` déclare désormais les quatre
écosystèmes réels à leur emplacement — composer et npm dans `takussan-api`, npm dans `takussan-web`,
et les actions GitHub. `next`, `eslint-config-next` et `@next/*` y sont groupés, parce que les monter
séparément produit un état intermédiaire qui ne compile pas.

**Ce que ce fichier ne fait PAS**, et qu'il faut savoir : il ancre les alertes futures sur des
manifestes qui existent, mais il ne remplace pas une vérification périodique. `npm audit` reste la
mesure de référence — c'est lui qui a vu les 20 que le tableau de bord n'avait pas vues, et rien ne
le lance aujourd'hui ni en CI ni au déploiement. **C'est exactement le défaut que D-00 avait relevé
pour `composer audit`, resté entier du côté npm.**

**Preuve** : `gh api repos/thiambara/takussan/dependabot/alerts` → 3 ouvertes, `manifest_path`
`package.json` · `git log --all -- package.json` → vide · `npm audit --json` dans les deux projets
avant/après · `npm run build` exit 0.
