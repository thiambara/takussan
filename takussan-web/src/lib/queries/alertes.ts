import { appelBff } from '@/lib/bff';
import { cheminApi, requete } from '@/lib/chemin-api';
import type { AlertRule } from '@/types/super-admin';

/**
 * TCK-3039 (ADR-0142 § 7) — les lectures et les gestes de la page « Alertes » : le journal des déclenchements
 * (TCK-3034) et les règles enrichies de leur dernière fois et de leur dernier échec d'envoi.
 *
 * La PORTÉE par niveau (exploitation pour tous, Radar au `support`, argent et sécurité au `super_admin`) est celle
 * de l'API : rien ici ne la recopie, la page affiche ce qu'elle reçoit.
 */

/** Les quatre familles du journal (`AlertableEvents::families()`). */
export const FAMILLES_D_ALERTE = ['exploitation', 'argent', 'securite', 'radar'] as const;
export type FamilleDAlerte = (typeof FAMILLES_D_ALERTE)[number];

export type EtatDAlerte = 'to_see' | 'seen' | 'resolved';

/** Un envoi d'un déclenchement : jamais l'URL d'un webhook, son hôte seul (`recipient_label`). */
export interface EnvoiDAlerte {
  readonly channel: string;
  readonly recipient_label: string;
  readonly status: 'pending' | 'sent' | 'failed';
  readonly error_code: string | null;
  readonly sent_at: string | null;
}

/** `AlertTriggerResource`. */
export interface AlerteDeclenchee {
  readonly id: number;
  readonly event: string;
  readonly family: FamilleDAlerte;
  readonly is_state: boolean;
  readonly state: EtatDAlerte;
  readonly triggered_at: string;
  readonly acknowledged_at: string | null;
  readonly acknowledged_by: { readonly id: number; readonly name: string } | null;
  readonly resolved_at: string | null;
  readonly resolution: string | null;
  readonly subject: { readonly type: string; readonly id: number; readonly label: string | null } | null;
  readonly actor: { readonly id: number; readonly name: string } | null;
  readonly detail: Readonly<Record<string, unknown>>;
  readonly deliveries?: readonly EnvoiDAlerte[];
}

export interface PageDAlertes {
  readonly data: AlerteDeclenchee[];
  readonly meta: { readonly total: number; readonly current_page: number; readonly last_page: number; readonly per_page: number };
}

/** Le dernier envoi resté en échec d'une règle (`AlertRuleService::all()`). */
export interface DernierEchecDEnvoi {
  readonly at: string;
  readonly channel: string;
  readonly recipient_label: string;
  readonly error_code: string | null;
}

export type RegleDAlerte = AlertRule & {
  readonly last_fired_at?: string | null;
  readonly last_failure?: DernierEchecDEnvoi | null;
};

export interface ReglesDAlerte {
  readonly data: RegleDAlerte[];
  readonly catalogue: string[];
  /** La famille de chaque clé du catalogue : le front range sans recopier la table. */
  readonly catalogue_families?: Readonly<Record<string, FamilleDAlerte>>;
}

export interface FiltresDuJournal {
  readonly etat?: EtatDAlerte | null;
  readonly famille?: FamilleDAlerte | null;
  readonly parPage?: number;
}

/** Les clés de cache : TOUT sous `['super-admin', 'alert-triggers']`, que l'acquittement invalide d'un coup. */
export const clesDesAlertes = {
  racine: ['super-admin', 'alert-triggers'] as const,
  journal: (filtres: FiltresDuJournal) => ['super-admin', 'alert-triggers', 'list', filtres] as const,
  /** Le compte « à voir » : la colonne (pastille d'« Alertes ») et la page le lisent sous CETTE clé. */
  aVoir: ['super-admin', 'alert-triggers', 'summary', 'to-see'] as const,
  regles: ['super-admin', 'alert-rules'] as const,
};

export async function fetchJournalDesAlertes(filtres: FiltresDuJournal = {}): Promise<PageDAlertes> {
  const qs = new URLSearchParams();
  qs.set('include', 'deliveries,acknowledgedBy');
  qs.set('per_page', String(filtres.parPage ?? 50));
  if (filtres.etat) qs.set('filter[state]', filtres.etat);
  if (filtres.famille) qs.set('filter[family]', filtres.famille);
  return appelBff<PageDAlertes>(cheminApi`/api/super-admin/alert-triggers${requete(qs)}`);
}

export async function fetchSyntheseDesAlertes(): Promise<{ data: { to_see: number; latest: { id: number; event: string; family: FamilleDAlerte; triggered_at: string } | null } }> {
  return appelBff('/api/super-admin/alert-triggers/summary');
}

/** Le compte « à voir » à la portée de l'opérateur. */
export async function fetchCompteDAlertesAVoir(): Promise<number> {
  return (await fetchSyntheseDesAlertes()).data.to_see;
}

export async function marquerAlerteVue(id: number): Promise<{ data: AlerteDeclenchee }> {
  return appelBff<{ data: AlerteDeclenchee }>(cheminApi`/api/super-admin/alert-triggers/${id}/acknowledge`, { method: 'POST' });
}

export async function marquerToutesLesAlertesVues(): Promise<{ data: { acknowledged: number } }> {
  return appelBff<{ data: { acknowledged: number } }>('/api/super-admin/alert-triggers/acknowledge-all', { method: 'POST', body: {} });
}

export async function fetchReglesDAlerte(): Promise<ReglesDAlerte> {
  return appelBff<ReglesDAlerte>('/api/super-admin/alert-rules');
}
