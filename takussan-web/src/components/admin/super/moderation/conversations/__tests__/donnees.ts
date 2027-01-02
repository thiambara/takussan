/**
 * TCK-3059 — le jeu de la maquette `console-moderation` (a), écrans Conversations, à la forme de
 * `ConversationReportThreads::present` (TCK-3051) : un fil à deux signalements (Sacré-Cœur), un fil à un signalement
 * (Saly), un fil de groupe traité sans suite.
 */
import { partirDuJour } from '@/test/jour-de-depart';
import type { FilSignale, FilsSignalesResponse } from '@/lib/queries/conversation-reports';

// Ici et non dans les tests : ces dates se calculent à l'import.
partirDuJour();
const MAINTENANT = Date.now();
export const iso = (minutesAvant: number) => new Date(MAINTENANT - minutesAvant * 60_000).toISOString();

export const SACRE_COEUR: FilSignale = {
  conversation: {
    id: 11,
    type: 'direct',
    participants_count: 2,
    agency: { id: 3, name: 'Dakar Immo' },
    property: { id: 20, title: 'Appartement F3 Sacré-Cœur', reference: 'PR-20' },
    lease: null,
  },
  participants: [
    { id: 41, name: 'Aïssatou Ba', role: 'client', agency_name: null },
    { id: 42, name: 'Mamadou Fall', role: 'agent', agency_name: 'Dakar Immo' },
  ],
  reports: [
    { id: 1, reporter: { id: 41, name: 'Aïssatou Ba' }, reason: 'harassment', comment: 'Il m’écrit tous les soirs après 23 h pour que je baisse le prix.', created_at: iso(120), handled_at: null, outcome: null },
    { id: 2, reporter: { id: 43, name: 'Fatou Sow' }, reason: 'inappropriate', comment: null, created_at: iso(60), handled_at: null, outcome: null },
  ],
  reports_count: 2,
  oldest_at: iso(120),
  latest_at: iso(60),
  status: 'open',
  handled: null,
  prior: [{ user_id: 42, name: 'Mamadou Fall', conversation_id: 7, reported_at: '2026-11-08T10:00:00Z', outcome: 'dismissed' }],
};

export const SALY: FilSignale = {
  conversation: {
    id: 12,
    type: 'direct',
    participants_count: 2,
    agency: { id: 9, name: 'Teranga Résidences' },
    property: { id: 21, title: 'Villa Saly Portudal', reference: 'PR-21' },
    lease: null,
  },
  participants: [
    { id: 51, name: 'Ousmane Sy', role: 'client', agency_name: null },
    { id: 52, name: 'Babacar Ndour', role: 'agent', agency_name: 'Teranga Résidences' },
  ],
  reports: [
    { id: 3, reporter: { id: 51, name: 'Ousmane Sy' }, reason: 'fraud', comment: 'Demande un acompte sur un numéro personnel.', created_at: iso(1440), handled_at: null, outcome: null },
  ],
  reports_count: 1,
  oldest_at: iso(1440),
  latest_at: iso(1440),
  status: 'open',
  handled: null,
  prior: [],
};

export const GROUPE_TRAITE: FilSignale = {
  conversation: { id: 13, type: 'group', participants_count: 5, agency: { id: 5, name: 'Thiès Properties' }, property: null, lease: null },
  participants: [
    { id: 61, name: 'Ndeye Diallo', role: 'client', agency_name: null },
    { id: 62, name: 'Cheikh Gueye', role: 'agent', agency_name: 'Thiès Properties' },
  ],
  reports: [{ id: 4, reporter: { id: 61, name: 'Ndeye Diallo' }, reason: 'spam', comment: null, created_at: iso(3 * 1440), handled_at: iso(1440), outcome: 'dismissed' }],
  reports_count: 1,
  oldest_at: iso(3 * 1440),
  latest_at: iso(3 * 1440),
  status: 'handled',
  handled: { by: { id: 9, name: 'Mariama Diallo' }, at: '2026-11-20T10:00:00Z', outcome: 'dismissed', note: null },
  prior: [],
};

export function pageDeFils(fils: readonly FilSignale[], counts = { open: 2, handled: 1 }): FilsSignalesResponse {
  return { data: fils, meta: { total: fils.length, current_page: 1, last_page: 1, per_page: 25, counts } };
}
