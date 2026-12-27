'use client';

import { useTranslations } from 'next-intl';

import { useFormatteurs, VALEUR_ABSENTE, type Formatteurs } from '@/lib/format/useFormatteurs';
import type { AppNotification, NotificationParam } from '@/lib/notifications';

/**
 * TCK-588 (ADR-0032) — une notification est un CODE et des paramètres BRUTS : le front la rend dans
 * la langue de l'écran, sous `notifications.codes.<code>`.
 *
 * Les paramètres se formatent ici, pas dans l'API : un montant arrive `{ amount, currency }`, une
 * date en ISO, un compte en nombre — la variable d'un `plural` ICU doit rester un NOMBRE.
 *
 * Un code que ce dictionnaire ne connaît pas (ligne ancienne, classe `Notification` historique,
 * code ajouté côté API avant le front) n'affiche ni clé brute ni exception : il retombe sur
 * `title`/`body`, déjà rendus par l'API dans la langue de la requête.
 */

const DATE_SEULE = /^\d{4}-\d{2}-\d{2}$/;
const DATE_HEURE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

/**
 * TCK-2325 (P128.03) — le mois en toutes lettres, comme le courriel de la même notification
 * (`NotificationRenderer` : `LL` pour une date, `LLL` pour un instant) : même rendu en courriel et
 * en cloche. L'ordre des mots reste celui de la locale de l'écran (`en` → `en-GB`).
 */
const DATE_DU_COURRIEL = { dateStyle: 'long' } as const;

/**
 * P164.05 (TCK-1806) — la nature d'un paramètre se lit dans `param_types`, que l'API dérive de
 * `NotificationCode::params()` : plus de table par code ici, ni de devinette par la forme. La forme
 * ne sert plus que de repli à une ligne qui n'en porte pas (montant, date et motif seulement).
 */
type Natures = AppNotification['param_types'];

export type ValeursNotification = Record<string, string | number>;

/**
 * TCK-597 (verif-597 m5) — un motif de modération arrive CODÉ (`reason_code`) : il s'affiche par
 * son libellé traduit, suivi du complément libre (`reason`) s'il y en a un. Jamais le code brut.
 */
export type LibelleMotif = (code: string) => string | null;

/**
 * TCK-1322 (P128.02) — un paramètre de nature `role` arrive CODÉ (`agency_admin`, `agent`,
 * `owner`) : il s'affiche par son libellé traduit. Un code sans libellé reste tel quel.
 */
export type LibelleRole = (code: string) => string | null;

/**
 * P164.01 (TCK-1468) — le fournisseur d'une intégration arrive CODÉ (`orange_money`) : il s'affiche
 * par son libellé, selon la règle des libellés de l'API (`IntegrationProvider::label()` : « wave » →
 * « Wave », « orange_money » → « Orange Money », « sms_orange » → « Sms Orange »), que
 * `IntegrationModifieeFournisseurTest` garde pour chaque fournisseur du registre. Les clés de
 * fournisseur du front ne conviennent pas : `adminSettings` n'est pas servi à la cloche
 * (frontière `(dashboard)/app`), et `payments` nomme la carte « Carte (Lemon Squeezy) ».
 */
export type LibelleFournisseur = (code: string) => string | null;

/**
 * P164.02 (TCK-1470) — un paramètre de nature `month` (`PARAM_MONTH`) : un mois rangé `Y-m`, écrit
 * en toutes lettres (« septembre 2026 »). Une valeur d'une autre forme reste telle quelle.
 */
const MOIS = /^\d{4}-(0[1-9]|1[0-2])$/;

/**
 * P164.06 (TCK-1472) — le miroir de `NotificationCode::unnamedParams()` : quand l'un de ces
 * paramètres est nul ou vide, le corps se lit sous `<code>.body_unnamed`, la phrase privée du nom,
 * au lieu de « — ».
 */
const PARAMS_NOMMES: Readonly<Record<string, readonly string[]>> = {
  'bank_statement.imported': ['bank'],
  'governance.role_capabilities_changed': ['role'],
  'governance.role_assigned': ['member'],
  // TCK-2717 — le bailleur hors console d'une visite rattachée à une fiche reçoit `contact` nul :
  // le créneau seul, sans « Pour joindre le visiteur : — ».
  'visit.requested': ['contact'],
  'visit.requested_window': ['contact'],
  // TCK-3753 — un bail renouvelé sans date de fin.
  'lease.renewed_landlord': ['end_date'],
  'lease.renewed_agency': ['end_date'],
  // P351.05 — un refus sans motif codé.
  'booking.rejected_stakeholder': ['reason_code'],
  // P355.03, P355.05, P355.07 — sans retenue, sans date de fin, sans date d'échéance.
  'lease.deposit_refunded_landlord': ['reason'],
  'lease.activated_landlord': ['end_date'],
  'lease_payment.charges_added': ['due_date'],
  'lease_payment.regularization_added': ['due_date'],
  'lease_payment.penalty_added': ['due_date'],
  // TCK-3853 — une demande que rien ne fait expirer, et les avis d'avant la date limite.
  'booking.dossier_piece_requested': ['deadline'],
};

function nomAbsent(code: string, params: AppNotification['params']): boolean {
  return (PARAMS_NOMMES[code] ?? []).some((nom) => {
    const valeur = params?.[nom];
    return valeur === null || valeur === undefined || (typeof valeur === 'string' && valeur.trim() === '');
  });
}

/**
 * TCK-2706 — le miroir de `NotificationCode::variant()` : une relance qui fusionne loyer et charges
 * du même jour porte `rent` et `charges` (deux montants) et se lit sous `title_rent_charges` /
 * `body_rent_charges` ; des charges seules (le loyer déjà payé) portent `charges` sans `rent` et se
 * lisent sous `title_charges` / `body_charges`. Sans `charges`, le texte du loyer seul, inchangé.
 */
const CODES_A_VARIANTE: ReadonlySet<string> = new Set([
  'lease_payment.due_soon',
  'lease_payment.overdue',
  'lease_payment.overdue_landlord',
]);

/** TCK-4058 — l'échéance n'est pas un loyer : `kind` la nomme, lue sous `title_kind` / `body_kind` (miroir de `NotificationCode::NATURE`). */
const CODES_A_NATURE: ReadonlySet<string> = new Set([...CODES_A_VARIANTE, 'lease_payment.received_landlord', 'lease_payment.refunded', 'lease_payment.refunded_landlord']);

function estMontant(valeur: NotificationParam | undefined): boolean {
  return typeof valeur === 'object' && valeur !== null;
}

export function varianteDe(code: string, params: AppNotification['params']): 'rent_charges' | 'charges' | 'late_fee' | 'sale' | 'kind' | null {
  if (CODES_A_NATURE.has(code) && estTexte(params?.kind)) return 'kind';
  // P355.08 — la pénalité abandonnée avec l'échéance ; P355.05 — une vente, sans loyer.
  if (code === 'lease_payment.written_off' || code === 'lease_payment.written_off_landlord') return estMontant(params?.late_fee) ? 'late_fee' : null;
  if (code === 'lease.activated_landlord') return estMontant(params?.rent) ? null : 'sale';
  if (!CODES_A_VARIANTE.has(code) || !estMontant(params?.charges)) return null;
  return estMontant(params?.rent) ? 'rent_charges' : 'charges';
}

const estTexte = (valeur: NotificationParam | undefined): boolean => typeof valeur === 'string' && valeur !== '';

/**
 * TCK-4074 — l'avis d'un geste que plusieurs parties peuvent faire porte `by` (« l'agence », « le bailleur »…) et se lit
 * sous `body_by` ; un avis d'avant, sans `by`, garde `body`. `booking.cancelled` porte aussi, au client, le motif
 * partagé (`reason`) : le suffixe `_link` de `NotificationRenderer`.
 */
function clesDuGeste(code: string, params: AppNotification['params']): string[] {
  const parQui = estTexte(params?.by) ? ['_by'] : [];
  return code === 'booking.cancelled' && estTexte(params?.reason)
    ? [...parQui.map((suffixe) => `${suffixe}_link`), '_link', ...parQui]
    : parQui;
}

/**
 * P235.03 (TCK-2369) — un paramètre de nature `person` (`PARAM_PERSON`) vide — compte ou fiche créés
 * par téléphone — se lit par ce libellé traduit, comme dans le courriel (`NotificationRenderer`).
 */
export type LibellePersonneSansNom = string;

function libelleGeneriqueFournisseur(code: string): string {
  return code
    .split('_')
    .filter((mot) => mot !== '')
    .map((mot) => mot.charAt(0).toUpperCase() + mot.slice(1))
    .join(' ');
}

export function valeursDeNotification(
  params: Record<string, NotificationParam> | null | undefined,
  fmt: Formatteurs,
  motif?: LibelleMotif,
  role?: LibelleRole,
  fournisseur?: LibelleFournisseur,
  natures?: Natures,
  personneSansNom?: LibellePersonneSansNom,
): ValeursNotification {
  const valeurs: ValeursNotification = {};
  for (const [nom, valeur] of Object.entries(params ?? {})) {
    const nature = natures ? (natures[nom] ?? 'text') : null;
    const chaine = typeof valeur === 'string' && valeur !== '' ? valeur : null;
    if ((nature === 'reason_code' || (nature === null && nom === 'reason_code')) && chaine !== null) {
      const libelle = motif?.(chaine) ?? VALEUR_ABSENTE;
      const detail = params?.reason;
      valeurs[nom] = typeof detail === 'string' && detail !== '' ? `${libelle} (${detail})` : libelle;
    } else if (nature === 'role' && chaine !== null) {
      valeurs[nom] = role?.(chaine) ?? chaine;
    } else if (nature === 'provider' && chaine !== null) {
      valeurs[nom] = fournisseur?.(chaine) ?? chaine;
    } else if (nature === 'person' && (chaine === null || chaine.trim() === '') && personneSansNom) {
      valeurs[nom] = personneSansNom;
    } else if (nature === 'month' && chaine !== null && MOIS.test(chaine)) {
      valeurs[nom] = fmt.date(`${chaine}-01`, { month: 'long', year: 'numeric' });
    } else if (valeur === null || valeur === undefined || valeur === '') {
      valeurs[nom] = VALEUR_ABSENTE;
    } else if (typeof valeur === 'number') {
      valeurs[nom] = valeur;
    } else if (typeof valeur === 'object') {
      valeurs[nom] = fmt.montant(Number(valeur.amount), valeur.currency);
    } else if (nature === 'date' || (nature === null && DATE_SEULE.test(valeur))) {
      valeurs[nom] = fmt.date(valeur, DATE_DU_COURRIEL);
    } else if (nature === 'datetime' || (nature === null && DATE_HEURE.test(valeur))) {
      valeurs[nom] = fmt.dateTime(valeur, DATE_DU_COURRIEL);
    } else {
      valeurs[nom] = valeur;
    }
  }
  // TCK-3301 — un compte ajouté au code après l'envoi manque aux avis déjà stockés : `0`, comme
  // `NotificationRenderer::format()`. Sans lui, ICU lève et la cloche affiche la clé brute.
  for (const [nom, nature] of Object.entries(natures ?? {})) {
    if (nature === 'count' && !(nom in valeurs)) valeurs[nom] = 0;
  }

  return valeurs;
}

export type TexteNotification = { titre: string; corps: string | null };

/** Rend le titre et le corps d'une notification dans la langue de l'écran. */
export function useTexteNotification(): (notification: AppNotification) => TexteNotification {
  const t = useTranslations('notifications.codes');
  const tNotifications = useTranslations('notifications');
  const tMotifs = useTranslations('common.moderationReasons');
  const fmt = useFormatteurs();
  const motif: LibelleMotif = (code) => (tMotifs.has(code) ? tMotifs(code) : null);
  const tRoles = useTranslations('profile.roles');
  const libelleRole: LibelleRole = (code) => (tRoles.has(code) ? tRoles(code) : null);

  return (notification) => {
    const repli: TexteNotification = {
      titre: notification.title,
      corps: notification.body ?? notification.content ?? null,
    };
    const code = notification.code;
    if (!code || !t.has(`${code}.title`)) return repli;

    const valeurs = valeursDeNotification(
      notification.params,
      fmt,
      motif,
      libelleRole,
      libelleGeneriqueFournisseur,
      notification.param_types,
      tNotifications('unnamedPerson'),
    );
    const variante = varianteDe(code, notification.params);
    const cleTitre = variante && t.has(`${code}.title_${variante}`) ? `${code}.title_${variante}` : `${code}.title`;
    const cleDuGeste = clesDuGeste(code, notification.params).map((suffixe) => `${code}.body${suffixe}`).find((cle) => t.has(cle));
    const cleCorps = cleDuGeste ?? (variante && t.has(`${code}.body_${variante}`)
      ? `${code}.body_${variante}`
      : nomAbsent(code, notification.params) && t.has(`${code}.body_unnamed`)
        ? `${code}.body_unnamed`
        : `${code}.body`);
    return {
      titre: t(cleTitre, valeurs),
      corps: t.has(cleCorps) ? t(cleCorps, valeurs) : repli.corps,
    };
  };
}
