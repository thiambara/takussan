---
titre: "Mettre en service l'instance Umami (stats.takussan.com), sa base, sa sauvegarde, et poser UMAMI_SCRIPT_URL / UMAMI_WEBSITE_ID du front"
type: cle-env
tickets: [TCK-3024]
cles: [UMAMI_SCRIPT_URL, UMAMI_WEBSITE_ID]
creee: 2026-11-28
preview: a-faire
production: a-faire
---

## Quoi faire

⚠ Les chemins de menu de Dokploy et d'Umami ci-dessous sont écrits d'après leur documentation, non éprouvés sur ce
serveur (seuls l'image, les migrations, le Compose et la purge l'ont été, sur une instance jetable, le 2026-11-28) :
corriger ce fichier au premier passage.

La mesure d'audience du site public ([ADR-0141](../../adr/0141-le-referencement-de-reference-pages-de-lieu-indice-et-robots.md)
§ 6) : Umami auto-hébergé, sans cookie. Le front ne charge son script que si les deux clés sont posées ; **vides, rien
ne casse** (aucun script). Une instance sert les deux environnements ; chaque environnement du front y a son site.

1. **La base** — sur le PostgreSQL partagé, en `pgadmin` (mot de passe tiré au hasard, gardé au trousseau
   `takussan-umami-DATABASE_PASSWORD`, jamais par le chat) :

   ```sql
   create role umami login password '<mot de passe>';
   create database umami owner umami encoding 'UTF8';
   ```

   Aucune extension, aucun superutilisateur : mesuré le 2026-11-28 sur une instance jetable, les migrations
   d'Umami 3.4.1 passent avec ce seul propriétaire.
2. **Le Compose** — Dokploy → projet Takussan → *Create Service* → *Compose*, nom `takussan-umami`, dépôt et
   branche `preview` (ou `master` en phase F), chemin `deploy/takussan/compose.umami.yml`. Onglet Environment :
   `UMAMI_DATABASE_URL=postgresql://umami:<mot de passe>@serveur-postgres-egr6ii:5432/umami`,
   `UMAMI_APP_SECRET=<openssl rand -hex 32>` (trousseau `takussan-umami-APP_SECRET` : perdu, les sessions du jour se
   recomptent, rien d'autre). Onglet Domains : `stats.takussan.com` → service `umami`, port `3000`, HTTPS. DNS chez
   Cloudflare : `stats` en `A` vers le VPS, proxifié comme les autres sous-domaines.
3. **Le compte d'administration** — au premier démarrage Umami crée `admin` / `umami` : **le changer aussitôt**
   (Settings → Profile → Change password), avant tout partage de l'URL. Créer ensuite le site *Takussan* (domaine
   `www.takussan.com`) ; en préproduction, un second site *Takussan préproduction* (`preview.takussan.com`) si l'on
   veut éprouver la chaîne. L'identifiant (UUID) se lit dans Settings → Websites → *Edit*.
4. **La sauvegarde** — Dokploy → service Database du PostgreSQL partagé → Backups → base `umami`, destination
   `vps-sauvegardes`, `30 3 * * *`, **14 exemplaires** — au moins 8, le verrou de 7 jours du seau refusant
   une rotation plus courte (`docs/infra/hebergement.md`, ligne « Sauvegardes planifiées ») ; au plus 14, la durée
   des sauvegardes que la politique de confidentialité annonce (§ 6). Puis *Run manual backup*
   et **relire l'objet dans R2**, sous le préfixe réel `serveur-postgres-…/postgres/umami/`, de taille non nulle.
   L'archivage continu WAL-G couvre déjà la base, comme toute base de ce serveur.
5. **Le front** — onglet Environment de `takussan-web-preview` (puis `takussan-web-production`), section
   « 6. Référencement » de `deploy/takussan/env.web.production.example` :
   `UMAMI_SCRIPT_URL=https://stats.takussan.com/script.js` et `UMAMI_WEBSITE_ID=<UUID du site de CET environnement>`.
   Les deux ensemble : une seule, ou mal formée, est refusée et journalisée (`[mesure-audience] …`). Redéployer
   (*Deploy*) : les clés se lisent à l'exécution, aucune reconstruction d'image.

**La durée de conservation** est tenue par le service `purge` du Compose : 13 mois (`UMAMI_RETENTION_MOIS`), la durée
que la politique de confidentialité annonce (§ 6). La changer, c'est changer la politique dans la même livraison.

## Comment vérifier

- L'instance répond, et ne pose aucun cookie — ni sur le script, ni sur l'envoi (AC2 de TCK-3024) :

  ```bash
  curl -sS -o /dev/null -w '%{http_code}\n' https://stats.takussan.com/api/heartbeat          # → 200
  curl -sS -D - -o /dev/null https://stats.takussan.com/script.js | grep -ci '^set-cookie'     # → 0
  # un envoi réel, par l'hôte public (Cloudflare compris) — il compte une page vue « /essai-de-cookie » :
  curl -sS -D - -o /dev/null -H 'Content-Type: application/json' \
    -A 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36' \
    -d '{"type":"event","payload":{"website":"<UUID>","hostname":"www.takussan.com","url":"/essai-de-cookie"}}' \
    https://stats.takussan.com/api/send | grep -ci '^set-cookie'                                  # → 0
  ```

  Si Cloudflare ajoute un cookie (`__cf_bm`…), le navigateur ne le garde pas : le script est chargé en
  `crossorigin="anonymous"` et l'envoi en `credentials: omit`. Le noter tout de même ici, et dans le § 8 de la
  politique s'il est gardé.

- Le front sert le script sur `/fr` et pas ailleurs (AC1) : dans un navigateur, outils de développement → Réseau,
  `/fr` charge `stats.takussan.com/script.js` **après** l'événement `load`, puis un `POST /api/send` par page publique
  vue ; `/app` et `/fr/share/<jeton>` n'en font aucun, y compris quand on y arrive depuis `/fr` sans recharger. Le
  script n'est pas dans le HTML servi (`curl -sS https://www.takussan.com/fr | grep -c stats.takussan.com` → `0`) : il
  est injecté par le navigateur.
- Aucun cookie neuf : Application → Cookies, sur `www.takussan.com` comme sur `stats.takussan.com`, ne montre que ceux
  du § 8 de la politique.
- Le tableau de bord d'Umami montre la page vue dans la minute, avec un chemin sans requête (seuls les `utm_*`).
- `docker logs <conteneur purge> | tail -1` rend `purge : au-delà de 13 mois effacé (…)` daté du jour.
- La sauvegarde : l'objet relu dans R2 (étape 4).

## Historique
