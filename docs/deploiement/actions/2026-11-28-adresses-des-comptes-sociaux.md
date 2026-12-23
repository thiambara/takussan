---
titre: "Fournir et poser les adresses des comptes sociaux de Takussan (COMPTES_SOCIAUX du front), émises en sameAs"
type: cle-env
tickets: [TCK-3020]
cles: [COMPTES_SOCIAUX]
creee: 2026-11-28
preview: a-faire
production: a-faire
---

## Quoi faire

Takussan a des comptes TikTok, Instagram et Facebook, mais le dépôt n'en connaît aucune adresse
([dette D-74](../../ardoise.md#d-74--les-comptes-sociaux-de-takussan-ne-sont-pas-dans-sameas),
[ADR-0141](../../adr/0141-le-referencement-de-reference-pages-de-lieu-indice-et-robots.md) § 7). TCK-3020 a livré
le mécanisme : la clé d'exécution `COMPTES_SOCIAUX` du front, lue au rendu par `takussan-web/src/lib/jsonld-site.ts`
et émise en `sameAs` de l'`Organization`. **Vide, rien ne casse : il n'y a simplement pas de `sameAs`.** C'est l'état
livré, et le seul juste tant que les adresses ne sont pas fournies.

⚠ **Aucune adresse devinée.** Une adresse fausse est une affirmation fausse sur l'identité du site, pire qu'une
absence. Seul le porteur les fournit ; un agent ne les cherche pas sur le web pour les poser.

1. **Le porteur fournit les trois adresses** de profil, telles que la barre d'adresse du navigateur les montre
   une fois connecté au compte : `https://www.tiktok.com/@…`, `https://www.instagram.com/…`,
   `https://www.facebook.com/…`.
2. Dans l'onglet Environment de Dokploy de l'application du front (`takussan-web-preview`, puis
   `takussan-web-production` en phase F), section « 6. Référencement » du gabarit
   `deploy/takussan/env.web.production.example` :
   `COMPTES_SOCIAUX=https://www.tiktok.com/@…,https://www.instagram.com/…,https://www.facebook.com/…`
   — des URL `https://` absolues, séparées par des virgules. Ce n'est pas un secret : la valeur part en clair
   dans chaque page publique.
3. Redéployer le front (bouton *Deploy*) : la clé se lit à l'exécution, aucune reconstruction d'image — même
   chemin que `TEMPS_REEL_*`, relevé dans la page `/fr` après un redéploiement le 2026-11-19
   ([poser le temps réel](2026-11-17-poser-le-temps-reel.md), Historique).

Une adresse qui n'est pas en `https://` (un `http://`, un `instagram.com/…` sans schéma) est **refusée** : jamais
émise, et le serveur écrit au journal `[jsonld] COMPTES_SOCIAUX : … adresse(s) refusée(s)`. Les autres restent émises.

## Comment vérifier

- Le HTML servi porte les trois adresses en `sameAs`, et le journal ne porte aucun refus :

  ```bash
  curl -sS https://www.takussan.com/fr | grep -o '"sameAs":\[[^]]*\]'
  docker logs --since 10m <conteneur du front> 2>&1 | grep -c 'COMPTES_SOCIAUX'   # → 0
  ```

  En préproduction, derrière l'authentification Basic : ne sonder que le contenu, jamais avec `-w '%{url_effective}'`.
- Le test des résultats enrichis de Google (`https://search.google.com/test/rich-results`) sur `/fr` lit une
  `Organization` avec `logo` et `sameAs`, sans erreur.
- Une fois fait en production, D-74 se referme (sa condition de clôture est ce relevé sur `https://www.takussan.com/fr`).

## Historique
