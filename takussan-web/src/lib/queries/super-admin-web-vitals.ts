import { appelBff } from '@/lib/bff';

/**
 * TCK-3025 (ADR-0141 § 6) — le 75ᵉ centile des Core Web Vitals des visiteurs du site public, par
 * gabarit × métrique × appareil, sur 7 et 28 jours. `GET /api/admin/web-vitals` par le relais
 * `/api/super-admin/*` ; geste `platform.reports.view`. Une lecture agrégée : ni `fields`, ni filtre.
 */

export type NoteDeSignal = 'good' | 'needs-improvement' | 'poor';

export interface LigneDeSignauxWeb {
  readonly template: string;
  readonly metric: string;
  readonly device: 'mobile' | 'desktop';
  readonly p75_7d: number | null;
  readonly rating_7d: NoteDeSignal | null;
  readonly samples_7d: number;
  readonly p75_28d: number;
  readonly rating_28d: NoteDeSignal | null;
  readonly samples_28d: number;
}

export interface SignauxWebDesVisiteurs {
  readonly data: {
    readonly windows: readonly number[];
    readonly rows: readonly LigneDeSignauxWeb[];
  };
}

export const CLES_SIGNAUX_WEB = {
  tout: ['super-admin', 'web-vitals'] as const,
};

export async function fetchSignauxWeb(): Promise<SignauxWebDesVisiteurs> {
  return appelBff<SignauxWebDesVisiteurs>('/api/super-admin/web-vitals');
}
