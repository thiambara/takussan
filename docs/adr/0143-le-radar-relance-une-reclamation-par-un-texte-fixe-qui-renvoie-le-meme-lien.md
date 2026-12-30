# ADR-0143 — Le Radar relance une réclamation par un texte fixe qui renvoie le même lien, au plus deux fois

- **Statut** : Accepté le 2026-12-03 par délégation du porteur (« valide tes propres recommandations après mûre
  réflexion », objectif de la refonte de la console) ; révocable : refusé, TCK-3063 passe `obsolete` et rien d'autre
  ne change
- **Amendé le 2026-12-23** : la date annoncée, le refus tardif et la réponse après l'accord (cf. l'amendement en fin de document)
- **Date** : 2026-12-03
- **Source** : [audit UX de la console, famille 12](../qa/audit-ux-2026-11/12-console-radar.md), décision 3a ;
  ticket [TCK-3063](../backlog/tickets/done/TCK-3063-radar-relancer-la-reclamation.md)
- **Amende** : [ADR-0077](0077-le-radar.md) § 4 (un troisième texte fixe vers l'annonceur) et
  [ADR-0081](0081-le-radar-prospecte-par-l-api-whatsapp-sur-son-propre-numero.md) (un gabarit de plus sur le
  numéro du Radar, mêmes verrous)

## Contexte

Un annonceur qui a donné son accord reçoit, dans le message d'accord (`accord.v2`/`accord.v3`), un lien de
réclamation valable 30 jours. Beaucoup ne cliquent pas : l'accord est prouvé, le bien n'est pas publié, et le
`support` — qui opère le Radar (ADR-0047) — n'a aucun geste pour le rappeler. Seul le `super_admin` peut alors
« Publier pour lui ». L'audit de la famille 12 (décision 3a) retient que le `support` relance la réclamation et
que seul le `super_admin` publie.

Envoyer un message à un annonceur est structurel : ADR-0077 § 4 veut des clauses fixes, jamais générées ;
ADR-0081 encadre l'envoi par l'API. Un nouveau texte ne peut donc pas naître dans un ticket.

## Décision

1. **Un texte fixe versionné, `reclamation.v1`** (fr, en), composé par `ConsentMessageComposer` comme les
   autres : il rappelle l'accord donné, **renvoie le même lien** et dit son échéance. Il ne contient **aucune
   clause nouvelle** : l'accord a déjà été donné, ce message ne le redemande pas et n'en élargit pas la portée.
   L'IA n'y intervient pas.
2. **Le lien n'est pas renouvelé et l'échéance ne bouge pas.** Une relance ne prolonge pas un accord ; à
   l'échéance, il faut un nouvel accord (le parcours existant).
3. **Permise seulement si** : accord valide et confirmé, au moins une annonce consentie non publiée, lien non
   expiré, annonceur ni STOP ni révoqué, **aucune réponse API non tranchée** (verrou d'ADR-0081), annonceur pris
   en charge par l'opérateur qui relance.
4. **Au plus deux relances par accord, à sept jours d'écart au moins** (`radar.claim.reminder_max = 2`,
   `radar.claim.reminder_after_days = 7`). Au-delà, la console dit que les relances sont épuisées et qu'un
   `super_admin` peut publier pour lui.
5. **Mêmes canaux et mêmes verrous que le message d'accord** : « Ouvrir WhatsApp » puis « J'ai envoyé » depuis le
   téléphone du Radar ; par l'API seulement si le gabarit est **approuvé par Meta** (action de déploiement, un
   fichier sous `docs/deploiement/actions/`) ; un envoi ambigu vaut envoyé. Jamais sur le numéro des
   notifications (ADR-0077 § 5).
6. **Journalisée comme un message** : texte exact conservé, visible dans l'historique de la fiche de
   l'annonceur, distinct des autres types d'envoi.
7. **Geste** : `platform.radar.operate` (`support` et `super_admin`). `platform.radar.publish` est inchangé.

## Conséquences

- **Positives.** L'accord prouvé ne se perd plus faute de clic ; le `support` a un geste dans son rôle, et la
  publication reste au `super_admin`.
- **Coûts.** Un gabarit à faire approuver par Meta pour le canal API ; deux réglages ; un type d'envoi de plus.
- **Interdits.** Une relance qui prolonge le lien, qui ajoute une clause, qui part vers un STOP ou un révoqué, ou
  une troisième relance.

## Application

- Texte : à côté de `accord.v3`, test « le message préparé est le texte fixe, mot pour mot » (comme ADR-0077).
- Route et refus : TCK-3063 (`radar.claim_reminder.expired`, `.limit_reached`, `.too_soon`, `.reply_pending`,
  `.not_claimed_by_you`), `RadarClaimReminderTest` avec un cas par refus.

## Amendement du 2026-12-23 — la date annoncée, le refus tardif et la réponse après l'accord

Décision du porteur du 2026-12-23 (« ok, valide tout selon tes recommandations »), sur les pistes P255.01, P255.02 et P255.03.

1. **La relance annonce la plus proche des deux dates**, échéance du lien ou purge de l'annonce. La conservation ne
   s'allonge pas.
2. **Un refus s'entend même après la purge** : STOP rattaché par l'empreinte du numéro, ou refus depuis un lien bien signé.
   L'empreinte ne sert qu'à enregistrer ce refus.
3. **Une réponse reçue après l'accord bloque tout envoi tant qu'elle n'est pas tranchée** par le `support` : « Lue, sans
   suite » ou « STOP ». Un refus clair vaut STOP.
