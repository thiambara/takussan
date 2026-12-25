---
id: TCK-3607
title: "Un lien d'action ne fait plus un geste dans une agence suspendue"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: [TCK-3601]
blocks: []
spec_refs:
  features:
    - "docs/features.md#17-communication--messagerie"
    - "docs/features.md#112-agence--équipe"
  models: []
  adr:
    - "docs/adr/0048-effet-d-une-suspension-d-agence.md"
    - "docs/adr/0132-le-pont-whatsapp-et-sms-relaie-le-fil-et-les-liens-d-action-font-un-geste.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-295"
tags: [back, front, pont, suspension, pistes]
---

## Objectif utilisateur

La personne jointe par WhatsApp ou SMS n'accepte pas un travail, une visite ou un état des lieux que l'agence ne peut plus suivre ; son lien ressert après la levée.

## Contexte

Réf : **P295.01** du fichier de pistes. ADR-0048, amendement du 2026-12-25, point 1.

## Décision du porteur

> `GestesParLien` juge l'agence de l'objet à l'ouverture et à l'exécution : `suspended` → 423 avec un code propre, lien non consommé, qui resservirait après la levée s'il n'a pas expiré ; les gestes que la décision 151 ouvre passent aussi par lien ; le lien porteur de paiement n'est pas concerné ; une réponse WhatsApp ou SMS à un fil reste enregistrée ; test : chaque geste du registre, agence suspendue → 423, lien intact, puis accepté après la levée ; garde (sous `tests/`) : toute écriture publique qui touche un objet d'agence est nommée ; spec : ADR-0048 § 3, écrite ou amendée par la session

## Contraintes strictes (métier)

- Le lien n'est ni consommé, ni révoqué, ni marqué ouvert par un refus.
- Un lien mort reste mort (410) : la suspension ne se dit qu'à un lien vivant.

## Delta à produire

- [x] 423 `agency.suspended` à la lecture, au geste et à la demande du code de signature.
- [x] La page du lien dit que l'agence est suspendue et que le lien ressert.
- [x] Registre `tests/fixtures/ecritures-publiques-rangees.txt` et sa garde.
- [x] Tests.

## Critères d'acceptation

- [x] AC1 — Chaque geste du registre, agence suspendue → 423 aux trois routes, objet et lien inchangés ; accepté après la levée.
- [x] AC2 — Une écriture publique non rangée fait rougir la suite.

## Hors périmètre

- Aucun des gestes ouverts sous suspension (payer, préavis, annuler) n'est au registre des liens : rien à excepter ici.
- La réponse WhatsApp ou SMS à un fil, inchangée.
- Les écritures publiques d'une invitation : P295.08.

## Notes d'implémentation

- Le jugement tient en un point, `LiensDAction::objetVivant()`, par où passent déjà la lecture, l'autorisation de l'envoi, le geste sous verrou et la demande de code. Il vient après la vie du lien et avant le droit du compte : sous suspension, un droit de personnel tombe aussi, et le lien aurait rendu 410 « plus valable ».
- `App\Services\Agency\TempsDeSuspension` naît ici : l'état de l'agence hors du groupe `api` jugé par `EnsureAgencyWritable`.
- Registre des écritures publiques : 45 adresses, quatre rangs. Les 6 adresses d'un bien ou d'un agent hors ligne sont rejouées, agence active en témoin, puis suspendue.
- Ablation : sans le jugement, 3 gestes sur 3 rouges (200 au lieu de 423) ; avec, 96 verts sur les neuf classes jouées, et 24 verts au front.
- Le wolof porte le texte français.
