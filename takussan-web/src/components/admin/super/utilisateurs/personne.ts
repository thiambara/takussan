import type { AdminUserDetail } from '@/types/super-admin';
import { nomCompletDe } from '@/lib/identite';

/**
 * TCK-3087 (audit 09, chantier D ; décisions 4a et 7a) — ce que la liste et la fiche d'une personne lisent de l'API
 * (TCK-3081), et les deux phrases qu'elles partagent : « qui est cette personne ? » et son état.
 *
 * Les types restent ici, à côté de leurs deux écrans : `AdminUserDetail` (`@/types/super-admin`) n'est qu'étendu, pas
 * modifié, et ses autres lecteurs restent tels quels.
 */

/** Un rattachement « qui » (`App\Services\Admin\PersonWho`) : des CODES, traduits ici, l'agence nommée. */
export interface EntreeQui {
  readonly kind: string;
  readonly agency?: { readonly id: number; readonly name: string | null } | null;
  readonly level?: string | null;
}

/** Une ligne de `GET admin/users` (`UserListResource`). */
export interface PersonneDeLaListe {
  readonly id: number;
  readonly first_name: string | null;
  readonly last_name: string | null;
  readonly full_name?: string | null;
  readonly email: string | null;
  readonly phone: string | null;
  readonly status: string | null;
  readonly email_verified_at: string | null;
  readonly phone_verified_at?: string | null;
  readonly two_factor_enabled: boolean;
  readonly last_login_at: string | null;
  readonly locked_until?: string | null;
  readonly who?: readonly EntreeQui[];
}

/** Les comptes par état (`meta.counts`) : chacun ignore le filtre d'état qu'il compte, garde les autres. */
export type ComptesDEtat = Partial<Record<EtatDeLaListe, number>>;

export interface ReponseDeLaListe {
  readonly data: PersonneDeLaListe[];
  readonly meta?: {
    readonly total?: number;
    readonly current_page?: number;
    readonly last_page?: number;
    readonly counts?: ComptesDEtat;
    /** Servi avec `filter[viewed_by_me]` seulement : le nombre de personnes de la plateforme. */
    readonly total_users?: number;
  };
}

export const ETATS_DE_LA_LISTE = ['locked', 'blocked', 'no_2fa', 'phone_unverified'] as const;
export type EtatDeLaListe = (typeof ETATS_DE_LA_LISTE)[number];

/** Le dossier de la fiche (`UserDetailResource`, TCK-3081) : ce qu'`AdminUserDetail` ne déclare pas encore. */
export type FicheDePersonne = Omit<AdminUserDetail, 'profiles'> & {
  readonly profiles: AdminUserDetail['profiles'] & {
    readonly agency_admin?: ReadonlyArray<{ agency_id: number; agency_name: string | null; status: string | null; since: string | null }>;
  };
  readonly operator?: { readonly level: string | null; readonly granted_at: string | null } | null;
  readonly attachments?: {
    readonly leases: ReadonlyArray<{
      id: number;
      reference_number: string | null;
      agency: { id: number; name: string | null } | null;
      property_label: string | null;
      status: string | null;
    }>;
    /** Au seul `super_admin` : ABSENTES (pas vides) pour le support. */
    readonly privacy_requests?: ReadonlyArray<{ id: number; type: string | null; status: string | null; due_at: string | null }>;
    readonly data_exports?: ReadonlyArray<{ id: number; status: string | null; created_at: string | null; expires_at: string | null }>;
    readonly erasure?: { scheduled_for: string | null; cancellable_until: string | null } | null;
  };
  /** Au seul `super_admin` : la consultation possible, jugée par l'API (`ImpersonationService::refusal`). */
  readonly can_impersonate?: boolean;
  readonly impersonation_refusal?: string | null;
};

/** Une entrée d'activité avec `filter[side]` (`App\Services\Audit\ActivityLabels::resolve`). */
export interface ActiviteDeLaPersonne {
  readonly id: number;
  readonly event: string | null;
  readonly log_name: string | null;
  readonly at: string | null;
  readonly causer: { readonly id: number; readonly name: string | null } | null;
  readonly subject: { readonly type: string; readonly id: number; readonly label: string | null } | null;
  readonly impersonator: { readonly id: number; readonly name: string | null } | null;
  readonly properties?: Record<string, unknown> | null;
}

/** L'ordre de « qui » : ce qui dit le plus sur la personne d'abord. */
const ORDRE: readonly string[] = ['operator', 'agency_admin', 'agent', 'owner', 'tenant', 'service_provider', 'customer'];

export function entreesTriees(entrees: readonly EntreeQui[]): EntreeQui[] {
  const rang = (k: string) => {
    const i = ORDRE.indexOf(k);
    return i < 0 ? ORDRE.length : i;
  };
  return [...entrees].sort((a, b) => rang(a.kind) - rang(b.kind));
}

/**
 * « Qui » de la fiche, composé de ce qu'elle sert (la fiche n'a pas de `who`) : opérateur, admin d'agence, agent,
 * bailleur, locataire (baux en cours), prestataire ; « cliente » sinon. Même forme que `who` de la liste.
 */
export function quiDeLaFiche(fiche: FicheDePersonne): EntreeQui[] {
  const entrees: EntreeQui[] = [];
  if (fiche.operator) entrees.push({ kind: 'operator', level: fiche.operator.level });
  for (const p of fiche.profiles.agency_admin ?? []) entrees.push({ kind: 'agency_admin', agency: { id: p.agency_id, name: p.agency_name } });
  for (const p of fiche.profiles.agent) entrees.push({ kind: 'agent', agency: { id: p.agency_id, name: p.agency_name } });
  for (const p of fiche.profiles.owner) entrees.push({ kind: 'owner', agency: { id: p.agency_id, name: p.agency_name } });
  const vues = new Set<number>();
  for (const bail of fiche.attachments?.leases ?? []) {
    const id = bail.agency?.id;
    if (id !== undefined && vues.has(id)) continue;
    if (id !== undefined) vues.add(id);
    entrees.push({ kind: 'tenant', agency: bail.agency });
  }
  if (fiche.profiles.service_provider) entrees.push({ kind: 'service_provider' });
  return entrees.length ? entreesTriees(entrees) : [{ kind: 'customer' }];
}

/** Le nom affiché d'une personne : son nom, à défaut son e-mail, à défaut son numéro (TCK-632). */
export function nomDeLaPersonne(p: { first_name?: string | null; last_name?: string | null; full_name?: string | null; email?: string | null; phone?: string | null }): string {
  return (p.full_name || nomCompletDe(p) || p.email || p.phone || '').trim();
}

export function initialesDe(nom: string): string {
  return nom
    .split(/\s+/)
    .filter((mot) => /\p{L}/u.test(mot))
    .slice(0, 2)
    .map((mot) => mot.charAt(0).toUpperCase())
    .join('');
}

/** Le nom commence-t-il par une voyelle (« Consulter en tant qu’Awa ») ? */
export function commenceParUneVoyelle(nom: string): boolean {
  return /^[aeiouyhàâäéèêëîïôöùûü]/i.test(nom.trim());
}
