import { appelBff } from '@/lib/bff';
import type { ActiviteNommee } from '@/lib/audit-events';

/**
 * TCK-3038 (ADR-0142 § 6) — l'accueil de la console en UNE lecture, `GET /api/admin/console/home` : la clé TanStack,
 * la forme de la réponse et les options de lecture, partagées par la page serveur (`accueil-console.ts`, qui l'amorce),
 * l'accueil (`AccueilDeConsole`) et la colonne de la coque (TCK-3036), qui y prend ses compteurs **du même cache**
 * (`useQuery({ ...optionsAccueilConsole, select: (a) => compteDeFile(a, 'payouts_to_approve') })`).
 *
 * Sans dépendance serveur : les composants client l'importent sans tirer `apiRequest` et le jeton de l'opérateur.
 *
 * **Non-fuite** : une section que le niveau ne porte pas est ABSENTE de la réponse (jamais `null` ni 0) ; le front
 * rend ce que l'API a rendu, il ne déduit rien seul.
 */
export const CLE_ACCUEIL_CONSOLE = ['super-admin', 'console-home'] as const;

/** Rafraîchie à la minute, comme les badges de file (TCK-268). */
export const ACCUEIL_RAFRAICHI_MS = 60_000;

/**
 * 5 s : la lecture amorcée par le serveur n'est pas relue à l'hydratation, mais un retour sur l'accueil après une
 * décision (KYC, modération…) la relit — les écrans de décision invalident leurs propres clés, pas celle-ci.
 */
export const ACCUEIL_FRAIS_MS = 5_000;

export type UrgenceDeFile = 'deadline' | 'high' | 'normal' | 'low';

export type CleDeFile =
  | 'privacy_requests'
  | 'kyc'
  | 'payments_failed'
  | 'duplicate_refunds'
  | 'webhooks_unmatched'
  | 'payouts_to_approve'
  | 'upgrade_requests'
  | 'moderation'
  | 'conversation_reports'
  | 'proposals'
  | 'failed_jobs'
  | 'radar_follow_ups'
  // TCK-3060 — les réponses à lire, les annonces à relire, les liens de réclamation qui expirent (super-admin seul).
  | 'radar_replies'
  | 'radar_to_review'
  | 'radar_claims_expiring';

export interface FileDeLAccueil {
  readonly key: CleDeFile;
  /** `null` quand la file est indisponible. */
  readonly count: number | null;
  readonly oldest_at: string | null;
  readonly due_at: string | null;
  /** Montant décimal en chaîne (principe 3), en francs. */
  readonly amount: string | null;
  /** P328.04 — le même montant dans chaque autre devise que le franc, absent sans elles. */
  readonly other_currencies?: readonly { readonly currency: string; readonly amount: string }[];
  readonly urgency: UrgenceDeFile;
  readonly detail: Readonly<Record<string, number | string | null>> | null;
  /** La mesure de cette file a échoué : « Compte momentanément indisponible ». */
  readonly unavailable: boolean;
}

export interface SanteDeLAccueil {
  readonly status: 'ok' | 'degraded' | 'failed' | string;
  readonly services_total: number;
  readonly failing: readonly { readonly probe: string; readonly status: string }[];
  /** L'instant d'entrée dans l'état ; `null` s'il est inconnu. */
  readonly since: string | null;
  readonly checked_at: string | null;
}

export interface ChiffreDuMois {
  readonly key: 'collected' | 'mrr' | 'platform_fees' | 'agencies' | 'properties_published' | 'users';
  readonly value: string | number | null;
  readonly previous: string | number | null;
  /** P328.02 — `collected` et `platform_fees` dans chaque autre devise que le franc, qui est celle de `value`. */
  readonly other_currencies?: readonly { readonly currency: string; readonly value: string; readonly previous: string }[];
  readonly take_rate?: number | null;
  readonly active_subscriptions?: number;
  readonly verified?: number;
  readonly suspended?: number;
  readonly trialing?: number;
}

// TCK-3077 — la forme du contrat des noms, commune avec le journal d'audit (`impersonator`, `family`, `changes`).
export type ActionDeLEquipe = ActiviteNommee;

export interface AccueilConsole {
  readonly generated_at: string;
  readonly health?: SanteDeLAccueil;
  readonly alerts?: {
    readonly to_see: number;
    readonly latest: { readonly id: number; readonly event: string; readonly family: string; readonly triggered_at: string | null } | null;
  };
  readonly maintenance?: { readonly starts_at: string | null; readonly ends_at: string | null; readonly mode: string } | null;
  readonly queues?: readonly FileDeLAccueil[];
  readonly month?: { readonly period: string; readonly figures: readonly ChiffreDuMois[] };
  readonly team_actions?: readonly ActionDeLEquipe[];
}

export async function fetchAccueilConsole(): Promise<AccueilConsole> {
  return (await appelBff<{ data: AccueilConsole }>('/api/super-admin/console/home')).data;
}

export const optionsAccueilConsole = {
  queryKey: CLE_ACCUEIL_CONSOLE,
  queryFn: fetchAccueilConsole,
  refetchInterval: ACCUEIL_RAFRAICHI_MS,
  staleTime: ACCUEIL_FRAIS_MS,
} as const;

/** Le compte d'une file, pour une pastille : `undefined` si le niveau ne la porte pas ou si elle est indisponible. */
export function compteDeFile(accueil: AccueilConsole, cle: CleDeFile): number | undefined {
  return accueil.queues?.find((file) => file.key === cle)?.count ?? undefined;
}
