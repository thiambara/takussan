---
id: TCK-3722
title: "Une session coupée recouvre la page au lieu de la démonter : le même compte y retrouve sa saisie"
status: done
phase: P2
family: front
estimate: M
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#21-authentification--comptes"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-316--navigations-que-lapplication-décide-seule-pendant-une-saisie"
tags: [front, auth, pistes]
---

## Objectif utilisateur

La personne dont la session se coupe pendant qu'elle saisit se reconnecte et retrouve sa page, avec ce qu'elle a tapé.

## Contexte

Réf : **P316.02** du fichier de pistes. Depuis TCK-3212, l'écran « Votre session a expiré » prenait la place de la page : le formulaire se démontait, et « Se reconnecter » ramenait à un formulaire vierge.

## Décision du porteur

> validé — à une session coupée, la page est recouverte comme par TCK-3460, son contenu caché et inerte ; la saisie n'est rendue qu'au même compte, après reconnexion, et elle est effacée pour tout autre ; rien n'est écrit sur le poste ; un accès retiré garde le comportement actuel ; tests : même compte → saisie rendue ; autre compte → page neuve ; accès retiré → inchangé ; textes en `fr` et `en`, texte français en `wo`

## Direction UX / Artistique

L'écran de TCK-3212, avec une phrase de plus : la page est gardée, la connexion s'ouvre dans un autre onglet, on revient ici.

## Contraintes strictes (métier)

- La page n'est rendue qu'au compte dont la session s'est fermée, et seulement une fois son jeton neuf reçu.
- Un autre compte reçoit une page neuve : ni la saisie, ni les lectures du premier.
- Rien n'est écrit sur le poste : la saisie ne vit que dans la page restée ouverte.

## Delta à produire

- [x] La couverture de TCK-3460, partagée par l'arrêt complet et la session fermée.
- [x] La page recouverte garde le compte qu'elle avait ; le reste du site lit le vrai.
- [x] La reprise : au retour sur l'onglet, ou toutes les 10 secondes, le compte du cookie est relu.
- [x] Textes `fr` et `en` ; en `wo`, le texte français.
- [x] Tests.

## Critères d'acceptation

- [x] AC1 — Prénom tapé, session coupée : la page est recouverte, l'invite mène à la connexion avec la page en retour.
- [x] AC2 — Même compte reconnecté : le prénom est là, l'espace de l'onglet aussi, les données se relisent sous le jeton neuf.
- [x] AC3 — Autre compte : la page repart à zéro, sans question du navigateur.
- [x] AC4 — Personne reconnecté, ou relais en panne : rien ne change.
- [x] AC5 — Accès à l'espace retiré : comme avant (aucun changement).

## Hypothèses

- **La connexion s'ouvre dans un nouvel onglet.** Y naviguer dans le même démonterait la page, et la décision interdit d'écrire la saisie sur le poste. Toutes les voies de connexion (SMS, Google, second facteur) y marchent sans être recopiées.

## Hors périmètre

- La saisie si la personne ferme l'onglet, le recharge, ou navigue avec « Précédent ».
- La session fermée sur une page publique, qui redevient celle d'un visiteur (TCK-3212).

## Notes d'implémentation

- **La couverture tait les gestionnaires de React** (écouteurs de `window` en capture) : l'invite est un lien natif, dont l'ouverture n'en dépend pas.
- **L'espace se repose dans le cookie avant la relecture** : la connexion efface `active_profile_id`, et la mise en page d'un compte de plusieurs agences aurait rendu le choix de l'espace à la place du formulaire.
- **`chargerLaPage` (`location.replace`) et non `reload()`** pour un autre compte : un rechargement peut rendre les champs saisis, et l'ancienne page ne reste pas dans l'historique.
- Le jeton neuf n'arrive que par la mise en page racine (`router.refresh()`, TCK-2158) : `/api/auth/me` ne le rend pas.
- Ablations, chacune rouge : compte non gardé (3 sur 15), autre compte accepté à la vérification (1) ou à la relecture (1), espace non reposé (1), données non relues (1), question de départ (1), cadence (1). La relecture des données restait verte au premier passage : une donnée sans `staleTime` se relit d'elle-même au retour du réseau.
- Non joué au navigateur. L'inertie du `<dialog>` modal l'a été par TCK-3460, sur le même composant.
