import type { DossierDeModeration, NatureDuDossier } from '@/lib/queries/moderation-dossiers';
import { natureDuDossier } from '@/lib/queries/moderation-dossiers';
import type { ModerationDecision, ModerationSourceType } from '@/types/super-admin';

/** TCK-3052 — les libellés de la file de modération (`superAdmin.moderation.*`), calculés depuis la donnée. */

type Traducteur = (cle: string, valeurs?: Record<string, string | number>) => string;

const MINUTES_PAR_JOUR = 1440;

/**
 * L'âge du serveur (`age_minutes`), jamais un `Date.now()` du navigateur contre une date (TCK-597). `court` pour la
 * liste (« 18 j »), long pour le dossier (« 18 jours »).
 */
export function libelleDAge(minutes: number | null, t: Traducteur, forme: 'court' | 'long' = 'court'): string {
  if (minutes === null || minutes < 0) return '—';
  const suffixe = forme === 'long' ? 'Long' : '';
  if (minutes < 60) return t(`age.minutes${suffixe}`, { minutes });
  if (minutes < MINUTES_PAR_JOUR) return t(`age.heures${suffixe}`, { hours: Math.floor(minutes / 60) });
  return t(`age.jours${suffixe}`, { days: Math.floor(minutes / MINUTES_PAR_JOUR) });
}

/** Un dossier qui attend depuis plus de sept jours : son âge s'écrit en `warning` (même seuil que `meta.overdue`). */
export const enRetard = (minutes: number | null) => (minutes ?? 0) > 7 * MINUTES_PAR_JOUR;

/** `succes` : un fil traité (« Traité · … ») — ton de la pastille, jamais d'une nature de dossier. */
export type TonDeNature = 'alerte' | 'danger' | 'primaire' | 'neutre' | 'succes';

export const TON_DE_LA_NATURE: Record<NatureDuDossier, TonDeNature> = {
  duplicate: 'alerte',
  report: 'danger',
  pending_review: 'primaire',
  review_suspicious: 'alerte',
  review_flagged: 'danger',
  review_pending: 'neutre',
  review_hidden: 'neutre',
};

/** « Doublon ×4 », « Signalé ×2 », « Bien à valider » ; « Avis suspect », « Signalé », « En attente ». */
export function libelleDeNature(d: DossierDeModeration, t: Traducteur): string {
  const nature = natureDuDossier(d);
  if (nature === 'duplicate') return t('natures.duplicate', { n: d.counts.duplicates });
  if (nature === 'report') return t('natures.report', { n: d.counts.reports });
  return t(`natures.${nature}`);
}

/**
 * Le titre de la barre du téléphone d'un dossier ouvert (maquette `AvisTel` : « Avis signalé », « Avis suspect ») : la
 * pastille de la liste dit « Signalé » sous l'onglet Avis, la barre nomme l'objet. Les biens gardent leur nature.
 */
export function titreDuTelephoneDeNature(d: DossierDeModeration, t: Traducteur): string {
  const nature = natureDuDossier(d);
  if (nature === 'review_flagged' || nature === 'review_pending' || nature === 'review_hidden') return t(`naturesDuTelephone.${nature}`);
  return libelleDeNature(d, t);
}

/** Le libellé long d'une décision, propre à la source (« Masquer l'annonce », « Classer : pas un doublon »). */
export const libelleDeDecision = (t: Traducteur, source: ModerationSourceType, decision: ModerationDecision) =>
  t(`decisionsByType.${source}.${decision}`);

/** Le libellé court du téléphone (« Masquer », « Pas un doublon »). */
export const libelleCourtDeDecision = (t: Traducteur, source: ModerationSourceType, decision: ModerationDecision) =>
  decision === 'reject' ? t(`decisionsCourtes.reject.${source}`) : t(`decisionsCourtes.${decision}`);

/** La touche d'une décision, si elle en a une pour la source (« Classer » seul pour `reject`). */
export function toucheDeDecision(source: ModerationSourceType, decision: ModerationDecision): string | null {
  if (decision === 'approve') return 'A';
  if (decision === 'hide') return 'M';
  if (decision === 'reject' && (source === 'property_report' || source === 'suspected_duplicate')) return 'C';
  return null;
}

/** Le focus est dans un champ, une liste ouverte, une feuille ou un dialogue : aucun raccourci (les flèches seules sur un déclencheur de liste). */
export function toucheIgnoree(evenement: KeyboardEvent): boolean {
  if (evenement.repeat || evenement.ctrlKey || evenement.metaKey || evenement.altKey) return true;
  const cible = evenement.target;
  if (cible instanceof HTMLElement) {
    if (cible.isContentEditable) return true;
    if (cible.closest('input, textarea, select, [role="listbox"], [role="dialog"], [role="option"]')) return true;
    // Le déclencheur d'une liste (« Motif ») garde ses flèches ; une lettre y décide encore : on y revient après le motif.
    if (cible.closest('[role="combobox"]') && evenement.key.startsWith('Arrow')) return true;
  }
  // Une liste ouverte se lit à son déclencheur (`aria-expanded`) : Base UI garde la liste montée une fois fermée.
  return typeof document !== 'undefined' && document.querySelector('[role="dialog"], [role="combobox"][aria-expanded="true"], [aria-haspopup][aria-expanded="true"]') !== null;
}
