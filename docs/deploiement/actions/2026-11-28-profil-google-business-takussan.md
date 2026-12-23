---
titre: "Ouvrir le profil Google Business de Takussan en zone de service (Dakar et Petite-Côte), sans adresse affichée"
type: externe
tickets: [TCK-3033]
cles: []
creee: 2026-11-28
preview: sans-objet
production: a-faire
---

## Quoi faire

[ADR-0141](../../adr/0141-le-referencement-de-reference-pages-de-lieu-indice-et-robots.md) § 7 : Takussan existe hors
de son propre site, et le premier lieu où on la cherche est Google. Takussan n'a pas de guichet qui reçoit du public :
le profil se déclare en **établissement de zone de service**, jamais avec une adresse affichée.

1. Le porteur, connecté au compte Google de Takussan, crée le profil sur `https://business.google.com` :
   - nom : **Takussan** (le nom seul, sans mots-clés ajoutés — Google le refuse et suspend le profil) ;
   - catégorie principale : *Site web immobilier* (ou *Agence immobilière* si la première n'est pas proposée) ;
   - à la question « Voulez-vous ajouter un lieu que les clients peuvent visiter ? » : **non** ;
   - zone desservie : **Dakar** et la **Petite-Côte** (Saly, Mbour, Somone, Ngaparou, Popenguine…, telles que
     Google les propose) ;
   - site web : `https://www.takussan.com` ; téléphone et horaires : ceux que le porteur publie déjà ailleurs.
2. La validation (courrier, appel, vidéo) se fait selon ce que Google propose. **Si Google exige une adresse pour la
   valider**, elle se saisit et reste **masquée** (case « ne pas afficher l'adresse ») : elle n'apparaît jamais sur
   le profil public.
3. Une fois validé, le profil porte le logo (`takussan-web/public/icons/icon-512.png`) et une description courte.

À faire quand le site public est servi en production (TCK-517) : un profil qui renvoie vers un domaine sans
enregistrement DNS fait plus de tort qu'aucun profil.

Hors de cette action : le profil Google **des agences** — chaque agence colle le sien dans la console (« Identité et
contact »), et la fiche publique l'émet en `sameAs` (TCK-3033). Les comptes sociaux de Takussan ont leur propre action
([adresses des comptes sociaux](2026-11-28-adresses-des-comptes-sociaux.md)).

## Comment vérifier

- Une recherche « Takussan » sur Google Maps, depuis un compte qui n'est pas celui du titulaire, montre le profil
  **sans adresse**, avec la zone desservie (Dakar, Petite-Côte) et le lien vers `https://www.takussan.com`.
- Le profil est à l'état « Validé » dans `https://business.google.com`.
- La ligne d'Historique cite le lien court du profil (`https://g.page/…` ou `https://maps.app.goo.gl/…`).

## Historique

- 2026-11-28 · preview · sans-objet · Claude (TCK-3033, pour le porteur) · un seul profil, celui du site de production ; la préproduction est en `noindex` (TCK-926)
