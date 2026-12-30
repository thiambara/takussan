---
id: TCK-3136
title: "Retirer des contrôleurs d'agence les branches « console » jamais atteintes"
status: done
phase: P2
family: technique
estimate: M
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#22-rôles--permissions"
  adr:
    - "docs/adr/0144-le-super-admin-n-a-la-vue-plateforme-que-dans-la-console.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-254--console-super-admin-refondue-et-impersonation"
tags: [api, autorisation, console, code-mort, pistes, adr-0144]
---

## Objectif utilisateur

Qui lit un contrôleur d'agence n'y voit plus un pouvoir du super-admin que l'ADR-0144 a retiré.

## Contexte

Réf : **P254.05** du fichier de pistes.

`User::agitEnConsole()` n'est vrai que sous `/api/admin`. 36 contrôleurs dont aucune route n'y est le testaient encore,
55 fois, toujours à faux. TCK-3090 les avait nommés sans les retirer, et le porteur y a décidé que les gestes ainsi
fermés le restent : une route `/api/admin` les rouvrira si le besoin naît.

## Contraintes strictes (métier)

- Aucune réponse ne change : l'appel se remplace par « faux », et ce qui en devient inatteignable part avec lui.
- La garde juge la route du contrôleur, pas son dossier : deux contrôleurs de `Api\Admin` n'ont aucune route de console.

## Delta à produire

- [x] Les 36 contrôleurs : branches retirées, commentaires compris.
- [x] Ce que le retrait laisse sans usage : `agencyFilter` de `CalendarEventCollector`, le code d'erreur
      `user.no_active_agency`, le verrou consultatif d'`IntegrationController::store` et son test.
- [x] Garde : `VueConsoleHorsDeLaConsoleTest`.

## Critères d'acceptation

- [x] AC1 — Aucun contrôleur sans route sous `api/admin` n'appelle `agitEnConsole()`.
- [x] AC2 — La garde rougit quand la branche revient dans l'un d'eux, et ignore une simple mention en commentaire.
- [x] AC3 — Les tests des contrôleurs touchés restent verts sans être modifiés, hors le test retiré ci-dessous.

## Hors périmètre

- Les services, policies, ressources et règles de validation : certains servent aussi la console.
- Retirer `POST /api/documents/{document}/verify`, qui refuse toujours (403) : ce serait changer une réponse.

## Notes d'implémentation

- Test retiré : `test_creer_une_integration_de_plateforme_prend_un_verrou_consultatif_…`. Il n'atteignait la branche qu'en
  forçant la vue console par `ConsoleCourante::pendant()` autour d'une route de `/app`, et se disait lui-même
  inatteignable en production. Si une route `/api/admin` crée un jour une intégration de plateforme, elle doit
  reprendre un verrou (`AdvisoryLock`) : l'agence nulle n'a pas de ligne mère à verrouiller.
- `SettingController::destroy` : le 422 `setting.global_not_writable` était déjà masqué par le 403 ; seul le 403 reste.
- Ablation : une branche remise dans `DashboardAgentController` → la garde rougit et le nomme ; la même mention en
  commentaire → verte.
