import type { PrivacyRequest, PrivacyRequestStatus } from '@/types/privacy-request';

/**
 * TCK-3089 (décision 6a) — **une seule règle d'échéance** : les jours restants viennent de `days_left` (jours civils à
 * l'heure de Dakar, calculés par l'API), jamais d'un calcul sur `due_at` dans le navigateur.
 *
 * `ECHEANCE_PROCHE_JOURS` est la borne de la file « À traiter » de l'accueil (`PrivacyRequestsQueue::DEADLINE_WITHIN_DAYS`)
 * et du filtre `filter[due_within]` que `?echeance=7` envoie : une échéance à 7 jours ou moins est ocre — la même
 * borne, incluse, que le scope `dueWithin(7)`.
 */
export const ECHEANCE_PROCHE_JOURS = 7;

export const STATUTS_OUVERTS: readonly PrivacyRequestStatus[] = ['received', 'in_progress'];

export type TonDEcheance = 'retard' | 'proche' | 'lointaine' | 'close';

export function demandeOuverte(d: Pick<PrivacyRequest, 'status'>): boolean {
  return STATUTS_OUVERTS.includes(d.status);
}

export function tonDEcheance(d: Pick<PrivacyRequest, 'status' | 'days_left'>): TonDEcheance {
  if (!demandeOuverte(d) || d.days_left === null || d.days_left === undefined) return 'close';
  if (d.days_left < 0) return 'retard';
  return d.days_left <= ECHEANCE_PROCHE_JOURS ? 'proche' : 'lointaine';
}

/** La couleur du texte d'une échéance : ocre sous 7 jours, rouge dépassée, sans couleur au-delà. */
export const CLASSE_DU_TON: Readonly<Record<TonDEcheance, string>> = {
  retard: 'text-destructive',
  proche: 'text-warning',
  lointaine: 'text-foreground/80',
  close: 'text-muted-foreground',
};
