import type { AntecedentDuFil, FilSignale, ParticipantDuFil } from '@/lib/queries/conversation-reports';

import type { TonDeNature } from '../libelles';

/** TCK-3059 — les libellés de l'onglet Conversations (`superAdmin.moderation.conversations.*`), tirés des codes de l'API. */

type Traducteur = {
  (cle: string, valeurs?: Record<string, string | number>): string;
  has: (cle: string) => boolean;
};

export const ONGLET_CONVERSATIONS = '/super-admin/moderation/conversations';

/** Le motif le plus grave en rouge ; le spam reste neutre (maquette). */
export const tonDuMotif = (motif: string): TonDeNature => (motif === 'spam' ? 'neutre' : 'danger');

/** Un code inconnu de l'API se dit « Autre », jamais tel quel. */
export function libelleDuMotif(t: Traducteur, motif: string): string {
  return t.has(`motifs.${motif}`) ? t(`motifs.${motif}`) : t('motifs.other');
}

export function libelleDuRole(t: Traducteur, p: Pick<ParticipantDuFil, 'role' | 'agency_name'>): string {
  const role = t.has(`roles.${p.role}`) ? t(`roles.${p.role}`) : t('roles.other');
  return p.agency_name ? t('roleDAgence', { role, agence: p.agency_name }) : role;
}

/** Le type du fil (« Fil direct », « Groupe · 5 participants »). */
export function libelleDuType(t: Traducteur, fil: FilSignale): string {
  const type = fil.conversation.type ?? 'direct';
  const cle = t.has(`types.${type}`) ? type : 'direct';
  return t(`types.${cle}`, { n: fil.conversation.participants_count });
}

/** Le sujet d'une ligne : le bien du fil, à défaut son type. */
export const sujetDuFil = (t: Traducteur, fil: FilSignale) => fil.conversation.property?.title ?? libelleDuType(t, fil);

/** Le motif qui nomme le fil : celui du premier signalement ouvert (le plus ancien), sinon du premier. */
export function motifDuFil(fil: FilSignale): string {
  return (fil.reports.find((r) => r.handled_at === null) ?? fil.reports[0])?.reason ?? 'other';
}

/** L'issue déclarée (« sans suite », « compte bloqué »…), un code inconnu se dit « traité ». */
export function libelleDeLIssue(t: Traducteur, issue: string | null): string {
  return issue && t.has(`issues.${issue}.court`) ? t(`issues.${issue}.court`) : t('issues.inconnue');
}

/** Les minutes écoulées depuis `iso`, au regard de l'instant de la lecture (jamais un `Date.now()` du rendu). */
export function minutesDepuis(iso: string | null, lueA: number): number | null {
  if (!iso) return null;
  const instant = new Date(iso).getTime();
  return Number.isFinite(instant) ? Math.max(0, Math.round((lueA - instant) / 60_000)) : null;
}

/** La personne visée par le fil : le premier participant qui n'a pas signalé. */
export function personneVisee(fil: FilSignale): ParticipantDuFil | null {
  const signalants = new Set(fil.reports.map((r) => r.reporter?.id));
  return fil.participants.find((p) => !signalants.has(p.id)) ?? null;
}

/** Les antécédents, une ligne par personne : son nombre d'autres fils et le plus récent. */
export function antecedentsParPersonne(prior: readonly AntecedentDuFil[]) {
  const parPersonne = new Map<number, { name: string; n: number; dernier: AntecedentDuFil }>();
  for (const a of prior) {
    const deja = parPersonne.get(a.user_id);
    if (deja) deja.n += 1;
    else parPersonne.set(a.user_id, { name: a.name, n: 1, dernier: a });
  }
  return [...parPersonne.values()];
}
