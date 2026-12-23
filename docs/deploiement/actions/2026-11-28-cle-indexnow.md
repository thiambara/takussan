---
titre: "Tirer la clé IndexNow et la poser, identique, dans l'API et le front de production"
type: cle-env
tickets: [TCK-3021]
cles: [INDEXNOW_ENABLED, INDEXNOW_KEY]
creee: 2026-11-28
preview: sans-objet
production: a-faire
---

## Quoi faire

À chaque changement public d'une fiche, l'API notifie IndexNow (Bing, Yandex, Seznam, Naver…) des URL
`/fr`, `/en` et `/wo` de la fiche ([ADR-0141](../../adr/0141-le-referencement-de-reference-pages-de-lieu-indice-et-robots.md) § 4).
Le moteur vérifie la clé en lisant `https://www.takussan.com/indexnow-key.txt`, que le front sert.
Tant que les clés sont vides, rien ne part et le fichier rend 404 : rien ne casse.

1. Tirer une clé de 32 caractères hexadécimaux : `openssl rand -hex 16`.
2. Dans l'onglet Environment de Dokploy, `takussan-api-production` : `INDEXNOW_ENABLED=true`,
   `INDEXNOW_KEY=<clé>`. Et `takussan-web-production` : `INDEXNOW_KEY=<clé>`, **la même valeur**.
3. Redéployer les deux, au moment de la mise en ligne de la phase F (TCK-517), pas avant : une
   notification annonce des URL aux moteurs, elles doivent répondre.

La préproduction est `sans-objet` : elle est en `noindex`, et `App\Services\Seo\IndexNow` refuse toute
origine autre que `https://www.takussan.com`, même allumé.

## Comment vérifier

- `curl -s -o /dev/null -w '%{http_code}' https://www.takussan.com/indexnow-key.txt` rend `200`, et
  le corps est la clé posée dans l'API.
- Après la modification d'une fiche publique, le journal de l'API ne porte ni
  `IndexNow a refusé la notification` ni `IndexNow injoignable`. Un `403` dirait une clé qui ne
  correspond pas au fichier ; un `422`, une URL hors de l'hôte.

## Historique

- 2026-11-28 · preview · sans-objet · Claude (TCK-3021, pour le porteur) · la préproduction est en `noindex` ; le service refuse toute origine autre que la production (`IndexNowTest`)
