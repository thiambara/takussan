import { apiRequest, buildQueryString } from '@/lib/api';
import { getToken } from '@/lib/session';
import { cheminApi, requete } from '@/lib/chemin-api';
import type { PeriodeDesRapports } from '@/lib/rapports/periode';
import type { AvecAutresDevises } from '@/lib/format/par-devise';

/**
 * Server-side fetchers for the role-based dashboards (TCK-032 P1).
 *
 * Le tableau de bord d'AGENCE n'est plus ici (TCK-647) : `/app/overview/agency` est le seul, et il
 * lit `GET /api/dashboard/agency` une fois, par `fetchDashboardAgency` (`./dashboard-agency`), qui
 * rend `null` sur 403/404 — d'où l'état dégradé — là où `call` ci-dessous lève.
 *
 * All endpoints are already returning aggregates; we simply forward the
 * spatie-style params we want (include=timeseries, months=…, fields[summary]).
 * Each function returns `null` when the user isn't authenticated — callers
 * render a login redirect in that case.
 */

/**
 * TCK-2791 — `key` : la période servie (`period=last_month`) ; `as_of_today` : les chemins des chiffres qui restent
 * l'état du jour quelle que soit la période. Absents de la lecture du locataire. TCK-2865 — `months` : les mois
 * couverts (`AAAA-MM`), un seul pour un mois, douze pour `last_12_months`.
 */
export type PeriodWindow = { start: string; end: string; key?: PeriodeDesRapports; months?: string[]; as_of_today?: string[] };

export type OwnerDashboard = {
  owner_id: number;
  period: PeriodWindow;
  portfolio?: { total: number; rented: number; available: number };
  leases?: { active: number };
  bookings?: { pending: number };
  finance?: {
    cashflow_month: number;
    expected_monthly: number;
    overdue_count: number;
    overdue_amount: number;
    lease_income_month?: number;
    booking_income_month?: number;
    net_paid_out_month?: number;
    /** P268.06 — la devise des montants ; une autre devise suit dans `other_currencies`. */
    currency?: string;
    other_currencies?: AvecAutresDevises<'cashflow_month' | 'expected_monthly' | 'overdue_amount'>['other_currencies'];
  };
  /** `rate_percent` est `null` sans bien éligible longue durée (TCK-1114). */
  /** `eligible_count` / `occupied_count` : la base du taux, que la vue d'ensemble du bailleur affiche (TCK-2626, TCK-2628 AC4). */
  occupancy?: { rate_percent: number | null; short_stay_percent?: number | null; eligible_count?: number; occupied_count?: number };
  /** TCK-595 (AC8) — les nombres des cartes actionnables. */
  maintenance?: { quotes_pending: number };
  visits?: { to_confirm: number };
  reviews?: { unanswered: number };
};

/** TCK-595 (ADR-0049 §4) — `mine` : les chiffres de l'agent ; `agency` : ceux de son agence. */
export type AgentDashboardScope = 'mine' | 'agency';

export type AgentDashboard = {
  agent_id: number;
  agency_id: number | null;
  scope?: AgentDashboardScope;
  period: PeriodWindow;
  properties_managed?: number;
  pipeline?: Record<string, number>;
  bookings?: { pending: number };
  visits?: {
    upcoming_7d: number;
    today?: number;
    today_items?: Array<{
      id: number;
      scheduled_at: string | null;
      status: string | null;
      property: { id: number; title: string } | null;
      requester: { id?: number; name: string | null } | null;
    }>;
  };
  /** P268.07 — `currency` : la devise des montants ; une autre devise suit dans `other_currencies`. */
  finance?: {
    commissions_month: number;
    commissions_year?: number;
    currency?: string;
    other_currencies?: AvecAutresDevises<'commissions_month' | 'commissions_year' | 'commissions_upcoming'>['other_currencies'];
  };
  tasks?: {
    open: number;
    overdue: number;
    today?: number;
    items?: Array<{
      id: number;
      title: string;
      priority: string | null;
      due_at: string | null;
      customer: { id: number; name: string } | null;
    }>;
  };
  pipeline_ops?: {
    pending_bookings: number;
    leases_to_sign: number;
    tasks_today: number;
  };
  recent_activity?: Array<{
    id: number;
    label: string;
    type: string;
    at: string | null;
  }>;
  maintenance?: { open: number };
};

export type TenantDashboard = {
  tenant_id: number;
  has_customer_profile: boolean;
  leases: { active: number };
  bookings: { pending: number };
  payments: {
    next_due:
      | {
          id: number;
          lease_id: number;
          amount: number;
          currency: string | null;
          due_date: string | null;
          status: string | null;
        }
      | null;
    upcoming_30d: Array<{
      id: number;
      lease_id: number;
      amount: number;
      currency: string | null;
      due_date: string | null;
      status: string | null;
    }>;
    overdue_count: number;
    overdue_amount: number;
    /** P206.03 (ADR-0057, amendement du 2026-10-24) — pénalités appliquées non réglées, à part de l'impayé. */
    late_fees_outstanding_count?: number;
    late_fees_outstanding_amount?: number;
    /** P268.10 — la devise de ces deux montants ; une autre devise suit dans `other_currencies`. */
    currency?: string;
    other_currencies?: AvecAutresDevises<'overdue_amount' | 'late_fees_outstanding_amount'>['other_currencies'];
  };
  /** TCK-595 (AC16) — les 5 prochaines visites du client. */
  visits?: {
    upcoming: Array<{
      id: number;
      scheduled_at: string | null;
      status: string | null;
      property: { id: number; title: string } | null;
    }>;
  };
  maintenance: { open: number };
  documents: { recent: Array<{ id: number; name: string; type: string | null; created_at: string | null }> };
};

export type TimeseriesPayload = {
  months: string[];
  /** TCK-3246 (P268.09) — la devise des séries d'argent ; les mêmes séries dans chaque autre devise. */
  currency?: string;
  other_currencies?: readonly ({ readonly currency: string } & Readonly<Record<string, unknown>>)[];
  readonly [serie: string]: unknown;
};

export type DashboardEnvelope<T> = { data: T; timeseries?: TimeseriesPayload };

type FetchOpts = {
  include?: string[];
  months?: number;
  /** TCK-595 — n'a de sens que pour `/dashboard/agent`. */
  scope?: AgentDashboardScope;
  /** TCK-2791 — agent et bailleur : le mois résumé ; le mois en cours n'écrit rien. */
  period?: PeriodeDesRapports;
  signal?: AbortSignal;
};

async function call<T>(tableau: 'owner' | 'agent' | 'tenant', opts: FetchOpts = {}): Promise<DashboardEnvelope<T> | null> {
  const token = await getToken();
  if (!token) return null;

  const extra: Record<string, string | number> = {};
  if (typeof opts.months === 'number') extra.months = opts.months;
  if (opts.scope) extra.scope = opts.scope;
  // TCK-2867 — « Mois dernier » et « 12 mois » ; le mois en cours n'écrit rien.
  if (opts.period && opts.period !== 'current_month') extra.period = opts.period;
  const qs = buildQueryString({
    include: opts.include,
    extra: Object.keys(extra).length > 0 ? extra : undefined,
  });

  const url = cheminApi`/api/dashboard/${tableau}${requete(qs)}`;

  return apiRequest<DashboardEnvelope<T>>(url, { token, signal: opts.signal });
}

export function fetchOwnerDashboard(opts?: FetchOpts) {
  return call<OwnerDashboard>('owner', { include: ['timeseries'], months: 12, ...opts });
}

export function fetchAgentDashboard(opts?: FetchOpts) {
  return call<AgentDashboard>('agent', { include: ['timeseries'], months: 12, ...opts });
}

export function fetchTenantDashboard(opts?: FetchOpts) {
  return call<TenantDashboard>('tenant', opts);
}
