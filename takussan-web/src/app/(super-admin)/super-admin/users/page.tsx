'use client';

import { useCallback, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Users } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { DataState, PageHeader, StatusBadge, type StatusTone } from '@/components/console';
import { DataTable, type DataTableColumn } from '@/components/console/DataTable';
import { DebouncedSearchInput } from '@/components/console/DebouncedSearchInput';
import { FilterBar } from '@/components/console/FilterBar';
import { AgencyCombobox } from '@/components/admin/super/AgencyCombobox';
import { EmptyState } from '@/components/feedback';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ImpersonationStartDialog } from '@/components/admin/super/ImpersonationStartDialog';
import { Pagination } from '@/components/console/Pagination';
import { useDemarrerImpersonation } from '@/hooks/useImpersonation';
import { useAutorisation } from '@/components/admin/super/briques/Geste';
import { useAuth } from '@/context/AuthContext';
import { ApiError } from '@/lib/api';
import { appelBff } from '@/lib/bff';
import type { User, UserRole, UserStatus } from '@/types/user';
import { lireTable } from '@/lib/table-de-statut';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { DATE_COURTE, useFormatteurs } from '@/lib/format/useFormatteurs';

type SuperAdminUser = Pick<User, 'id' | 'first_name' | 'last_name' | 'email' | 'status'> & {
  full_name?: string | null;
  phone?: string | null;
  email_verified_at?: string | null;
  two_factor_enabled?: boolean;
  last_login_at?: string | null;
  roles?: Array<UserRole | { name: UserRole | string; team_id?: number | null }>;
  agencies?: Array<{ id: number; name: string; slug: string }>;
  /** TCK-3081 — « qui est cette personne ? » : un opérateur de la plateforme y porte `kind: 'operator'` et son niveau. */
  who?: Array<{ kind: string; level?: string | null }>;
};

type UsersResponse = {
  data: SuperAdminUser[];
  meta?: { total?: number; current_page?: number; last_page?: number };
};

const ALL = '__all__';

/**
 * TCK-363 — les six filtres de l'écran vivent dans l'URL, pas dans six `useState`.
 *
 * Seul `role` y était (TCK-243) ; les cinq autres mouraient à la navigation, et une vue filtrée
 * ne se partageait pas. La table associe le nom du paramètre d'URL — court, lisible, stable —
 * au nom du filtre d'API, qui lui appartient au backend (`filter[email_verified]`, …).
 */
const PARAMS_DE_FILTRE = ['search', 'role', 'agency', 'status', 'email', 'twoFactor'] as const;

/** Le statut du compte → le ton du DS. */
const USER_STATUS_TONES: Record<UserStatus, StatusTone> = {
  active: 'success',
  inactive: 'neutral',
  blocked: 'danger',
  deleted: 'neutral',
};

/**
 * Patron « la donnée porte la clé » (TCK-286) : ces tables sont hors composant, donc
 * hors de portée de `useTranslations`. Elles transportent une clé, le rendu la résout.
 */
const ROLE_OPTIONS: { value: string; labelKey: string }[] = [
  { value: ALL, labelKey: 'roles.all' },
  { value: 'super_admin', labelKey: 'roles.super_admin' },
  { value: 'agency_admin', labelKey: 'roles.agency_admin' },
  { value: 'agent', labelKey: 'roles.agent' },
  { value: 'owner', labelKey: 'roles.owner' },
  // TCK-1852 (P186.01) — pas d'option `customer` : chaque compte en est un (TCK-492), le filtre
  // vaudrait « Tous ». La clé `roles.customer` reste, la colonne des rôles l'affiche.
  { value: 'tenant', labelKey: 'roles.tenant' },
  { value: 'service_provider', labelKey: 'roles.service_provider' },
];

const STATUS_OPTIONS: { value: string; labelKey: string }[] = [
  { value: ALL, labelKey: 'statuses.all' },
  { value: 'active', labelKey: 'statuses.active' },
  { value: 'blocked', labelKey: 'statuses.blocked' },
  { value: 'inactive', labelKey: 'statuses.inactive' },
];

const EMAIL_OPTIONS: { value: string; labelKey: string }[] = [
  { value: ALL, labelKey: 'emailFilter.all' },
  { value: '1', labelKey: 'emailFilter.verified' },
  { value: '0', labelKey: 'emailFilter.unverified' },
];

const TWOFA_OPTIONS: { value: string; labelKey: string }[] = [
  { value: ALL, labelKey: 'twoFactorFilter.all' },
  { value: '1', labelKey: 'twoFactorFilter.on' },
  { value: '0', labelKey: 'twoFactorFilter.off' },
];

/**
 * Un jeton d'URL hors du vocabulaire de son filtre ne pose PAS un filtre inexistant : il retombe
 * sur « tous ».
 *
 * TCK-360 avait posé cette garde sur `?status=` — la console lie ses tuiles d'accueil vers des
 * URL filtrées, et une tuile mal formée ne doit pas produire un écran vide inexplicable. La
 * résolution de conflit de TCK-363 a gardé la lecture d'URL et PERDU la garde : `?status=nawak`
 * envoyait `filter[status]=nawak` au serveur et rendait le jeton BRUT, non traduit, dans le
 * déclencheur du `<Select>`. `/agencies` avait conservé la sienne (`seedStatus()`) : les deux
 * écrans de la même console divergeaient.
 *
 * Elle est rétablie ici et ÉTENDUE aux quatre filtres à vocabulaire fermé — `role`, `status`,
 * `email`, `twoFactor` — qui n'en avaient jamais eu. `agency` (un identifiant) et `search` (du
 * texte libre) n'ont pas de vocabulaire : le serveur les juge.
 */
function jetonValide(
  options: readonly { value: string }[],
  brut: string | null | undefined,
): string {
  return options.some((option) => option.value === brut) ? (brut as string) : ALL;
}

type UsersParams = {
  search: string;
  role: string;
  agencyId: string;
  status: string;
  emailVerified: string;
  twoFactor: string;
  page: number;
};

async function fetchUsers(params: UsersParams): Promise<UsersResponse> {
  // TCK-292 (2026-08-22) — un refus lève une `ApiError`, jamais un `Error` nu : `messageErreurApi` affichait le
  // libellé anglais d'un `Error` TEL QUEL dans `<ErrorState>`. TCK-3009 — `appelBff` la lève, comme `apiRequest`.
  return appelBff<UsersResponse>('/api/super-admin-users', {
    params: {
      // P100.05 (TCK-1186) — `fields` inerte : `Admin\UserDetailController::index` est une liste écrite à la main.
      fields: { users: 'id,first_name,last_name,email,phone,status,email_verified_at,two_factor_enabled,last_login_at,created_at' },
      filter: {
        search: params.search,
        role: params.role,
        agency_id: params.agencyId,
        status: params.status,
        email_verified: params.emailVerified,
        two_factor_enabled: params.twoFactor,
      },
      // TCK-1842 (P186.03) — pas d'`include` : `Admin\UserDetailController::index` charge en dur les profils
      // (agent, propriétaire, admin d'agence, prestataire, plateforme) et les rôles qu'il rend.
      sort: '-created_at',
      page: params.page,
      per_page: 20,
    },
  });
}

function getUserDisplayName(user: SuperAdminUser): string {
  return (
    user.full_name ||
    [user.first_name, user.last_name].filter(Boolean).join(' ').trim() ||
    // TCK-632 — un compte ouvert par téléphone n'a ni nom ni adresse : c'est son numéro qui le nomme.
    user.email ||
    user.phone ||
    ''
  );
}

function getUserRoleLabels(user: SuperAdminUser): string[] {
  return (user.roles ?? []).map((role) => (typeof role === 'string' ? role : role.name));
}

/**
 * TCK-3082 (ADR-0142 § 2) — « Impersonifier » se filtre aussi par l'OBJET, sur ce que la ligne dit : l'API refuse
 * l'opérateur connecté (`target_self`), un opérateur de la plateforme (`target_operator` : rôle `super_admin`, ou
 * `who` d'opérateur) et un compte non `active` (`target_inactive`) — `ImpersonationService::refusal`. Le filtre
 * s'ajoute au refus de l'API, jamais à sa place ; le refus restant se lit traduit dans le dialogue.
 */
function estImpersonnable(user: SuperAdminUser, moi: number | undefined): boolean {
  if (moi !== undefined && user.id === moi) return false;
  if (getUserRoleLabels(user).includes('super_admin')) return false;
  if ((user.who ?? []).some((entree) => entree.kind === 'operator')) return false;
  return user.status === 'active';
}

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');
}

export default function SuperAdminUsersPage() {
  const t = useTranslations('superAdmin.users');
  const tPage = useTranslations('superAdmin.pages.users');
  const tFiltres = useTranslations('console.filterBar');
  const fmt = useFormatteurs();
  const messageErreur = useMessageErreurApi();
  const router = useRouter();
  const searchParams = useSearchParams();
  // TCK-363 — les six filtres sont LUS dans l'URL. Aucun `useState` de filtre ne subsiste :
  // deux sources pour un même filtre, c'est la garantie qu'elles divergeront.
  //
  // ⚠ Cela REMPLACE l'amorce `useState(() => searchParams.get(…))` que portaient `role` (TCK-243)
  // et, un temps, `status` (TCK-360) : lire l'URL à chaque rendu rend l'amorce sans objet, et
  // ferme au passage le défaut qu'elle avait — un état amorcé une fois ne suit pas les
  // navigations arrière/avant du navigateur.
  //
  // ⚠ Les quatre filtres à vocabulaire fermé passent par `jetonValide` : lire l'URL n'est pas la
  // croire. Cf. le commentaire de la fonction — c'est la garde de TCK-360, reperdue puis rendue.
  const search = searchParams?.get('search') ?? '';
  const role = jetonValide(ROLE_OPTIONS, searchParams?.get('role'));
  const agencyId = searchParams?.get('agency') ?? '';
  const status = jetonValide(STATUS_OPTIONS, searchParams?.get('status'));
  const emailVerified = jetonValide(EMAIL_OPTIONS, searchParams?.get('email'));
  const twoFactor = jetonValide(TWOFA_OPTIONS, searchParams?.get('twoFactor'));
  const page = Number.parseInt(searchParams?.get('page') ?? '1', 10) || 1;
  const [target, setTarget] = useState<SuperAdminUser | null>(null);
  const impersonate = useDemarrerImpersonation();
  const peut = useAutorisation();
  const moi = useAuth().user?.id; // TCK-3082
  const roleOptions = ROLE_OPTIONS.map((opt) => ({ value: opt.value, label: tPage(opt.labelKey) }));
  const statusOptions = STATUS_OPTIONS.map((opt) => ({ value: opt.value, label: tPage(opt.labelKey) }));
  const emailOptions = EMAIL_OPTIONS.map((opt) => ({ value: opt.value, label: tPage(opt.labelKey) }));
  const twoFactorOptions = TWOFA_OPTIONS.map((opt) => ({ value: opt.value, label: tPage(opt.labelKey) }));
  const params = {
    search,
    role: role === ALL ? '' : role,
    agencyId,
    status: status === ALL ? '' : status,
    emailVerified: emailVerified === ALL ? '' : emailVerified,
    twoFactor: twoFactor === ALL ? '' : twoFactor,
    page,
  };

  const { data, isLoading, isFetching, isError, error } = useQuery<UsersResponse, ApiError>({
    queryKey: ['super-admin', 'users', params],
    queryFn: () => fetchUsers(params),
    staleTime: 15_000,
  });

  const updateParam = useCallback(
    (key: string, next: string) => {
      const next_params = new URLSearchParams(searchParams?.toString() ?? '');
      if (next && next !== ALL) {
        next_params.set(key, next);
      } else {
        next_params.delete(key);
      }
      // Changer un filtre remet la pagination à sa première page — sinon on atterrit page 4
      // d'un jeu de résultats qui n'en a plus qu'une.
      if (key !== 'page') next_params.delete('page');
      const qs = next_params.toString();
      router.replace(qs ? `?${qs}` : '?');
    },
    [router, searchParams],
  );

  const filtresPoses = PARAMS_DE_FILTRE.some((cle) => (searchParams?.get(cle) ?? '') !== '');

  // TCK-363 (D8) — le bouton est actif dès que le geste FERAIT quelque chose, et la remise à zéro
  // reprend aussi la pagination. Sur `?page=7` sans filtre, un bouton désactivé disait à
  // l'utilisateur qu'il était déjà à l'état par défaut alors qu'il était page 7.
  const surPageInterieure = (searchParams?.get('page') ?? '1') !== '1';

  // « Réinitialiser » vide l'URL — pas seulement les filtres qu'on connaît : la page, le tri et
  // tout ce qu'un ticket futur y déposera repartent aussi de leur valeur par défaut.
  const reinitialiser = useCallback(() => router.replace('?'), [router]);

  const columns: DataTableColumn<SuperAdminUser>[] = [
    {
      id: 'user',
      header: tPage('columns.user'),
      cell: (u) => {
        const label = getUserDisplayName(u);
        return (
          <div className="flex min-w-56 items-center gap-3">
            <Avatar size="sm" className="shrink-0">
              <AvatarFallback>{getInitials(label)}</AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <p className="truncate font-semibold text-foreground">{label}</p>
              <p className="truncate text-xs text-muted-foreground">
                {u.email}
                {u.phone ? ` · ${u.phone}` : ''}
              </p>
            </div>
          </div>
        );
      },
    },
    {
      id: 'roles',
      header: tPage('columns.roles'),
      cell: (u) => {
        const roles = getUserRoleLabels(u);
        return roles.length ? (
          <div className="flex flex-wrap gap-1">
            {roles.map((roleName) => (
              <Badge key={roleName} variant="outline">
                {tPage.has(`roles.${roleName}`) ? tPage(`roles.${roleName}`) : roleName}
              </Badge>
            ))}
          </div>
        ) : (
          '—'
        );
      },
    },
    {
      id: 'agencies',
      header: tPage('columns.agencies'),
      className: 'min-w-32 max-w-48 text-muted-foreground',
      cell: (u) =>
        u.agencies?.length ? u.agencies.map((agency) => agency.name).join(', ') : '—',
    },
    {
      id: 'status',
      header: tPage('columns.status'),
      cell: (u) =>
        u.status ? (
          <StatusBadge
            tone={lireTable(USER_STATUS_TONES, u.status) ?? 'neutral'}
            // Repli sur le jeton brut pour un statut que l'écran ne connaît pas encore : l'avouer
            // vaut mieux que l'effacer.
            label={tPage.has(`statuses.${u.status}`) ? tPage(`statuses.${u.status}`) : u.status}
          />
        ) : (
          '—'
        ),
    },
    {
      id: 'security',
      header: tPage('columns.security'),
      className: 'whitespace-nowrap text-xs text-muted-foreground',
      // Les deux valeurs sont PRÉFIXÉES de ce qu'elles qualifient : seules, « vérifié » et
      // « activée » (en anglais « verified » et « on ») ne disent pas laquelle porte l'email et
      // laquelle le 2FA. C'est ce que la phrase `summary` — supprimée avec les cartes — portait.
      cell: (u) => (
        <>
          <span className="block">
            {tPage('securityEmail', {
              value: u.email_verified_at ? tPage('emailVerified') : tPage('emailUnverified'),
            })}
          </span>
          <span className="block">
            {tPage('securityTwoFactor', {
              value: u.two_factor_enabled ? tPage('twoFactorOn') : tPage('twoFactorOff'),
            })}
          </span>
        </>
      ),
    },
    {
      id: 'lastLogin',
      header: tPage('columns.lastLogin'),
      className: 'whitespace-nowrap text-muted-foreground tabular-nums',
      cell: (u) => fmt.date(u.last_login_at, DATE_COURTE),
    },
    {
      id: 'actions',
      header: tPage('columns.actions'),
      headerSrOnly: true,
      align: 'end',
      cell: (u) => (
        <div className="flex justify-end gap-2">
          <Link
            className={buttonVariants({ size: 'sm', variant: 'outline' })}
            href={`/super-admin/users/${u.id}`}
          >
            {tPage('open')}
          </Link>
          {/* TCK-600 (ADR-0047) — l'impersonation est un geste du seul `super_admin`. */}
          {/* TCK-3082 — et seulement sur une ligne que l'API accepterait (cf. `estImpersonnable`). */}
          {peut('platform.users.impersonate') && estImpersonnable(u, moi) ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setTarget(u)}
              disabled={impersonate.isPending}
              // TCK-1035 (P68.08) — une ligne par compte : le nom porte le compte visé, et commence
              // par le texte visible (WCAG 2.5.3).
              aria-label={tPage('impersonateTitle', { name: getUserDisplayName(u) })}
            >
              {tPage('impersonate')}
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title={tPage('title')} description={tPage('subtitle')} />

      {/*
        `data ? … : undefined` et non `?? 0` : annoncer « aucun résultat » pendant le chargement,
        c'est répondre avant d'avoir demandé.
      */}
      <FilterBar
        controlsClassName="sm:grid-cols-2 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6"
        resultCount={data ? tFiltres('results', { count: data.meta?.total ?? 0 }) : undefined}
        onReset={reinitialiser}
        resetLabel={tFiltres('reset')}
        resetDisabled={!filtresPoses && !surPageInterieure}
      >
        <DebouncedSearchInput
          className="sm:col-span-2"
          value={search}
          onCommit={(next) => updateParam('search', next)}
          placeholder={tPage('searchPlaceholder')}
          aria-label={tPage('searchAria')}
          busy={isFetching}
        />
        <Select
          value={role}
          onValueChange={(next) => updateParam('role', (next ?? ALL) as string)}
          items={roleOptions}
        >
          <SelectTrigger aria-label={tPage('roleAria')} className="data-[size=default]:h-10 w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {roleOptions.map((opt) => (
              <SelectItem key={opt.value} value={opt.value}>
                {opt.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <AgencyCombobox
          value={agencyId}
          onChange={(next) => updateParam('agency', next)}
          label={tPage('agencyAria')}
        />
        <Select
          value={status}
          onValueChange={(next) => updateParam('status', (next ?? ALL) as string)}
          items={statusOptions}
        >
          <SelectTrigger aria-label={tPage('statusAria')} className="data-[size=default]:h-10 w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {statusOptions.map((opt) => (
              <SelectItem key={opt.value} value={opt.value}>
                {opt.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={emailVerified}
          onValueChange={(next) => updateParam('email', (next ?? ALL) as string)}
          items={emailOptions}
        >
          <SelectTrigger aria-label={tPage('emailAria')} className="data-[size=default]:h-10 w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {emailOptions.map((opt) => (
              <SelectItem key={opt.value} value={opt.value}>
                {opt.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={twoFactor}
          onValueChange={(next) => updateParam('twoFactor', (next ?? ALL) as string)}
          items={twoFactorOptions}
        >
          <SelectTrigger aria-label={tPage('twoFactorAria')} className="data-[size=default]:h-10 w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {twoFactorOptions.map((opt) => (
              <SelectItem key={opt.value} value={opt.value}>
                {opt.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FilterBar>

      <DataState
        data-testid="users-loading"
        loading={isLoading}
        error={isError ? messageErreur(error, t('error')) : null}
        isEmpty={!data || data.data.length === 0}
        skeletonRowClassName="h-16"
        emptyState={
          <EmptyState
            icon={<Users className="size-8" aria-hidden="true" />}
            title={t('empty_title')}
            description={t('empty_description')}
          />
        }
      >
        <DataTable
          caption={tPage('tableCaption')}
          columns={columns}
          rows={data?.data ?? []}
          rowKey={(u) => u.id}
          rowProps={(u) => ({ 'data-testid': `super-admin-user-${u.id}` })}
        />
      </DataState>

      {data?.meta?.last_page ? (
        <Pagination
          page={data.meta.current_page ?? page}
          lastPage={data.meta.last_page}
          onChange={(next) => updateParam('page', String(next))}
        />
      ) : null}

      {target ? (
        <ImpersonationStartDialog
          open={target !== null}
          onOpenChange={(open) => {
            if (!open) {
              setTarget(null);
              impersonate.reset();
            }
          }}
          targetName={getUserDisplayName(target)}
          pending={impersonate.isPending}
          error={impersonate.error}
          onConfirm={(reason) => {
            impersonate.mutate(
              { userId: target.id, reason },
              {
                onSuccess: () => {
                  setTarget(null);
                  // Navigation COMPLÈTE, délibérément : un `router.push` garde le layout racine —
                  // donc le jeton de l'opérateur dans `AuthContext`. Le rechargement le relit : la
                  // cible, sans aucun jeton côté page.
                  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
                  window.location.assign('/app');
                },
              },
            );
          }}
        />
      ) : null}
    </div>
  );
}
