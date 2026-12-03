---
titre: "Créer la règle d'alerte « Demande de droits à 3 jours de l'échéance »"
type: donnee
tickets: [TCK-3081]
cles: []
creee: 2026-12-03
preview: a-faire
production: a-faire
---

## Quoi faire

Chaque matin à 08:00 (Dakar), `privacy:flag-due-soon` écrit une fois l'événement `privacy_request_due_soon` pour
chaque demande de droits ouverte à 3 jours ou moins de son échéance légale. **Un événement n'alerte personne tant
qu'aucune règle active ne le porte** (TCK-3034) : sans règle, rien n'apparaît au journal des alertes et aucun courriel
ne part. Aucune règle n'est créée par migration, parce que le destinataire est une personne, à choisir.

1. Se connecter à la console en `super_admin`, ouvrir `/super-admin/alerts`.
2. Créer une règle sur l'événement « Demande de droits à 3 jours de l'échéance », canal courriel, vers l'adresse du
   responsable des données personnelles (et, au besoin, celle de sa suppléance).
3. La laisser active.

Sans cette règle, la file « à 7 jours » de l'accueil de la console reste la seule garde de l'échéance.

## Comment vérifier

- La règle figure, active, dans `/super-admin/alerts`.
- Le bouton « Tester » de la règle fait arriver un courriel au destinataire choisi.
- Le premier matin où une demande ouverte est à J-3, le journal des alertes montre un déclenchement « Demande de
  droits à 3 jours de l'échéance » dont l'objet est « Demande d'accès reçue le … » — jamais le nom du demandeur.

## Historique
