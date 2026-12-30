---
titre: "Relever les comptes qui partagent un identifiant Google ou Facebook"
type: verification
tickets: [TCK-3592]
cles: []
creee: 2026-12-25
preview: fait
production: a-faire
---

## Quoi faire

**Avant** de déployer la migration de P296.10, qui interdit ces doublons et s'arrête si elle en trouve. Dans la base de
l'environnement :

```sql
SELECT 'google' AS source, count(*) FROM (SELECT google_id FROM users WHERE google_id IS NOT NULL GROUP BY 1 HAVING count(*) > 1) d
UNION ALL
SELECT 'facebook', count(*) FROM (SELECT facebook_id FROM users WHERE facebook_id IS NOT NULL GROUP BY 1 HAVING count(*) > 1) d;
```

Un compte non nul se traite à la main, compte par compte, avant le déploiement. Rien ne s'efface d'office.

## Comment vérifier

- La requête rend 0 et 0.

## Historique
- 2026-12-30 · preview · fait · Claude (session, pour le porteur) · la requête rend 0 et 0, avant la promotion.
