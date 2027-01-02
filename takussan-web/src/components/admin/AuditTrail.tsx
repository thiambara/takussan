'use client';

import { useCallback, useMemo, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { Download, FileSpreadsheet, FileText, Loader2, ScrollText } from 'lucide-react';
import { EmptyState } from '@/components/feedback';
import { DataState, StatusBadge, type StatusTone } from '@/components/console';
import { DataTable, type DataTableColumn } from '@/components/console/DataTable';
import { DebouncedSearchInput } from '@/components/console/DebouncedSearchInput';
import { Pagination } from '@/components/console/Pagination';
import { KNOWN_AUDIT_EVENTS } from '@/lib/audit-events';
import { auditSubjectHref, shortSubjectType } from '@/lib/audit-subject-links';
import { formatDateTime } from '@/lib/format';
import type { Locale } from '@/i18n/config';

import { useAuth } from '@/context/AuthContext';
import { useApiQuery } from '@/hooks/useApiQuery';
import { pageDeLUrl, useVueDansLUrl, valeurBornee } from '@/hooks/useVueDansLUrl';
import type { PaginatedResponse } from '@/types/api';
import { useToast } from '@/components/ui/toast';
import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-picker';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  fetchAuditLogs,
  buildExportUrl,
  type AuditLogFilters,
  type ActivityLogEntry,
} from '@/lib/queries/audit-logs';
import { appelDirect } from '@/lib/appel-direct';
import { jourDeLApiOuRien } from '@/lib/jour-de-l-api';

import { MotifDAudit } from './MotifDAudit';
import { useAttendreLesLectures, useLecturesDuServeur } from '@/lib/lectures-du-serveur';

/**
 * TCK-292 — la DONNÉE porte la clé, le rendu la résout : la liste des types
 * d'objet transporte le FQCN (valeur d'API) et une clé de libellé résolue sous
 * `admin.audit.subjects.*`.
 *
 * TCK-601 — les objets de gouvernance (rôle, agence, intégration, profils) et le registre des
 * droits sont désormais audités : ils entrent ici. Le FQCN est celui du modèle côté API — les
 * profils vivent sous `App\Models\Profiles\` (le dépôt ne déclare aucune `morphMap`).
 */
const KNOWN_SUBJECT_TYPES: { key: string; value: string }[] = [
  { key: 'property', value: 'App\\Models\\Property' },
  { key: 'booking', value: 'App\\Models\\Booking' },
  { key: 'lease', value: 'App\\Models\\Lease' },
  { key: 'invoice', value: 'App\\Models\\Invoice' },
  { key: 'customer', value: 'App\\Models\\Customer' },
  { key: 'user', value: 'App\\Models\\User' },
  { key: 'agency', value: 'App\\Models\\Agency' },
  { key: 'agencyRole', value: 'App\\Models\\AgencyRole' },
  { key: 'integration', value: 'App\\Models\\Integration' },
  { key: 'agentProfile', value: 'App\\Models\\Profiles\\AgentProfile' },
  { key: 'agencyAdminProfile', value: 'App\\Models\\Profiles\\AgencyAdminProfile' },
  { key: 'ownerProfile', value: 'App\\Models\\Profiles\\OwnerProfile' },
  { key: 'privacyRequest', value: 'App\\Models\\PrivacyRequest' },
  // TCK-2869 — la visite (`visit.confirmed_by_owner`, TCK-2849) : le journal la filtre comme il la nomme.
  { key: 'propertyVisit', value: 'App\\Models\\PropertyVisit' },
];

/**
 * TCK-601 — les membres proposés au filtre « Membre ». Sparse fieldsets : le nom et l'e-mail,
 * rien d'autre. 100 par page : la plus grande équipe d'agence mesurée en est loin, et le filtre
 * n'a pas de pagination.
 */
const AUDIT_MEMBER_FIELDS = ['id', 'first_name', 'last_name', 'email'] as const;

interface AuditMember {
  readonly id: number;
  readonly first_name: string | null;
  readonly last_name: string | null;
  readonly email: string | null;
}

function memberLabel(member: AuditMember): string {
  const nom = `${member.first_name ?? ''} ${member.last_name ?? ''}`.trim();
  return nom || member.email || `#${member.id}`;
}

const ANY = '__any__';

function today(): string {
  return new Date().toISOString().split('T')[0];
}

function thirtyDaysAgo(): string {
  const d = new Date();
  d.setDate(d.getDate() - 30);
  return d.toISOString().split('T')[0];
}

/**
 * L'événement d'audit rendu en TON sémantique, jamais en couleur.
 *
 * Les quatre paires de classes qui vivaient ici (fonds émeraude, bleu, rouge et orange clairs)
 * étaient la palette Tailwind brute, et l'émeraude était l'une des quatre
 * recettes de « succès » que la console portait — aucune n'était le sage de la charte. La couleur
 * se décide désormais dans `StatusBadge`, une fois.
 */
function eventTone(event: string | null): StatusTone {
  switch (event) {
    case 'created': return 'success';
    case 'updated': return 'info';
    case 'deleted': return 'danger';
    case 'exported': return 'attention';
    case 'data_exported': return 'attention';
    case 'personal_data_viewed': return 'attention';
    case 'agent_suspended': return 'danger';
    case 'agent_removed': return 'danger';
    case 'kyc_expired': return 'danger';
    case 'agent_reactivated': return 'success';
    case 'role_created': return 'success';
    case 'role_capabilities_changed': return 'info';
    case 'role_assigned': return 'info';
    default: return 'neutral';
  }
}

/**
 * TCK-2676 — des mots et non des codes : ce que la ligne du journal montre de son action et de son
 * objet. Le code d'API (`booking_expired`, `App\Models\Booking`) ne s'écrit jamais à l'écran ; il
 * reste au survol (`title`) pour le support, et dans l'export.
 *
 * Un code a la forme `[a-z0-9_.-]+`, en minuscules ; une description qui l'a (l'API écrit souvent
 * `->log('booking_expired')`) n'est pas une phrase. Les libellés vivent sous `admin.audit.events.*`
 * (un point du code devient `_` : `property.report_resolved` → `property_report_resolved`) et
 * `admin.audit.subjects.*` (le nom court du modèle, initiale en minuscule). Ni `KNOWN_AUDIT_EVENTS`
 * ni `KNOWN_SUBJECT_TYPES` ne s'allongent : ce sont les FILTRES, qu'on ne change pas ici.
 */
const FORME_DE_CODE = /^[a-z0-9_.-]+$/;

type Traduire = ReturnType<typeof useTranslations<'admin.audit'>>;

export function libelleDActionAudit(
  log: Pick<ActivityLogEntry, 'event' | 'description'>,
  t: Traduire,
): { readonly libelle: string; readonly code: string | null } | null {
  const description = log.description?.trim() || null;
  if (log.event) {
    const cle = `events.${log.event.replace(/\./g, '_')}`;
    if (t.has(cle)) return { libelle: t(cle as never), code: log.event };
  }
  if (description && !FORME_DE_CODE.test(description)) return { libelle: description, code: log.event };
  const code = log.event ?? description;
  return code ? { libelle: t('otherAction'), code } : null;
}

export function libelleDObjetAudit(
  log: Pick<ActivityLogEntry, 'subject_type' | 'subject_id'>,
  t: Traduire,
): { readonly libelle: string; readonly code: string } | null {
  const court = shortSubjectType(log.subject_type);
  if (!court) return null;
  const cle = `subjects.${court.charAt(0).toLowerCase()}${court.slice(1)}`;
  const nom = t.has(cle) ? t(cle as never) : t('otherSubject');
  return {
    libelle: log.subject_id ? t('subjectWithId', { label: nom, id: log.subject_id }) : nom,
    code: log.subject_id ? `${court} #${log.subject_id}` : court,
  };
}

export function AuditTrail() {
  const t = useTranslations('admin.audit');
  const eventOptions: ReadonlyArray<{ value: string; label: string }> = [
    { value: ANY, label: t('filters.anyAction') },
    ...KNOWN_AUDIT_EVENTS.map((ev) => ({ value: ev, label: t(`events.${ev}`) })),
  ];
  const subjectTypeOptions: ReadonlyArray<{ value: string; label: string }> = [
    { value: ANY, label: t('filters.anySubject') },
    ...KNOWN_SUBJECT_TYPES.map((st) => ({ value: st.value, label: t(`subjects.${st.key}`) })),
  ];
  const columns = useAuditColumns();
  const { token, user } = useAuth();
  const toast = useToast();
  const agencyId = user?.agency_id ?? null;

  // TCK-601 — la liste du filtre « Membre ». `GET /agencies/{id}/members` est réservée à
  // l'administrateur de l'agence — exactement le lecteur de cette page.
  useLecturesDuServeur();
  const membersQuery = useApiQuery<PaginatedResponse<AuditMember>>(
    ['audit-logs', 'members', agencyId],
    `/api/agencies/${agencyId}/members`,
    {
      enabled: Boolean(token) && agencyId !== null,
      params: {
        fields: { users: [...AUDIT_MEMBER_FIELDS] },
        sort: 'first_name',
        per_page: 100,
      },
    },
  );
  useAttendreLesLectures();
  const memberOptions: ReadonlyArray<{ value: string; label: string }> = [
    { value: ANY, label: t('filters.anyMember') },
    ...(membersQuery.data?.data ?? []).map((m) => ({ value: String(m.id), label: memberLabel(m) })),
  ];

  // TCK-1738 (P168.03) — dates, événement, objet, membre, recherche et page dans l'URL : la vue
  // survit au retour de l'objet ouvert d'un clic, au rechargement et au lien copié. Chaque valeur
  // est bornée ; une valeur inconnue rend le défaut. Un changement de filtre retire `page`.
  const { params: requete, remplacer } = useVueDansLUrl();
  const dateDeLUrl = (cle: string) => {
    const v = requete.get(cle);
    // TCK-2768 (q2) — un jour que l'API admet (`JourIso`), pas la seule forme : « 2026-02-30 » rendait 422.
    return jourDeLApiOuRien(v) ?? null;
  };
  const dateFrom = dateDeLUrl('from') ?? thirtyDaysAgo();
  const dateTo = dateDeLUrl('to') ?? today();
  const event = valeurBornee(requete, 'event', KNOWN_AUDIT_EVENTS) ?? '';
  const subjectType = valeurBornee(requete, 'subject', KNOWN_SUBJECT_TYPES.map((st) => st.value)) ?? '';
  const membre = requete.get('member');
  const causerId = membre !== null && /^[1-9]\d*$/.test(membre) ? Number(membre) : null;
  const search = requete.get('search') ?? '';
  const page = pageDeLUrl(requete);
  const filtrer = (changement: Record<string, string | null>) => remplacer({ ...changement, page: null });
  const [exportLoading, setExportLoading] = useState(false);

  const filters: AuditLogFilters = useMemo(() => ({
    date_from: dateFrom || undefined,
    date_to: dateTo || undefined,
    event: event || undefined,
    subject_type: subjectType || undefined,
    causer_id: causerId ?? undefined,
    search: search || undefined,
    page,
    per_page: 50,
  }), [dateFrom, dateTo, event, subjectType, causerId, search, page]);

  useLecturesDuServeur();
  const { data, isLoading, isFetching, isError } = useQuery({
    queryKey: ['audit-logs', filters],
    queryFn: () => fetchAuditLogs(token ?? '', filters),
    enabled: Boolean(token),
  });
  useAttendreLesLectures();

  const logs = data?.data ?? [];
  const meta = data?.meta;

  const handleExport = useCallback(async (format: 'csv' | 'xlsx') => {
    if (!token) return;
    setExportLoading(true);

    toast.add({
      title: t('export.pending'),
      type: 'info',
    });

    try {
      const exportFilters: AuditLogFilters = {
        date_from: dateFrom || undefined,
        date_to: dateTo || undefined,
        event: event || undefined,
        subject_type: subjectType || undefined,
        causer_id: causerId ?? undefined,
        search: search || undefined,
      };

      const { url, autorisation } = appelDirect(buildExportUrl('', format, exportFilters), token);

      const res = await fetch(url, {
        headers: { ...autorisation, Accept: 'application/json' },
      });

      if (res.status === 202) {
        toast.add({
          title: t('export.largeTitle'),
          description: t('export.largeBody'),
          type: 'info',
        });
        return;
      }

      if (!res.ok) {
        toast.add({ title: t('export.error'), type: 'error' });
        return;
      }

      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;

      const disposition = res.headers.get('Content-Disposition') ?? '';
      const match = /filename="?([^";\n]+)"?/.exec(disposition);
      a.download = match?.[1] ?? `audit-trail.${format}`;

      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(objectUrl);
    } catch {
      toast.add({ title: t('export.error'), type: 'error' });
    } finally {
      setExportLoading(false);
    }
  }, [token, dateFrom, dateTo, event, subjectType, causerId, search, toast, t]);

  return (
    <div className="space-y-4">
      {/* ─── Sticky filter bar ─────────────────────────────────────────── */}
      {/* Les cinq contrôles portent la MÊME hauteur (40 px) : alignés par le bas avec des
          hauteurs de 36, 32, 40 et 28 px, leurs libellés tombaient sur quatre lignes différentes.
          L'export passe en `outline` : c'est une action secondaire de l'écran, pas son CTA.
          TCK-3426 — il ne colle que dès `md` et sur un écran qui n'est pas bas : au téléphone, debout ou
          couché, il couvrait plus de la moitié de l'écran. En dessous, il défile avec la page. */}
      <div className="md:not-ecran-bas:sticky top-(--haut-colle) z-10 flex flex-wrap items-end gap-3 rounded-xl border border-border bg-background/95 p-4 shadow-sm backdrop-blur">
        <div className="flex flex-col gap-1">
          <label className="text-xs font-medium text-muted-foreground">{t('filters.from')}</label>
          <DatePicker
            value={dateFrom}
            max={dateTo || today()}
            onValueChange={(value) => filtrer({ from: value })}
            buttonClassName="h-10"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-xs font-medium text-muted-foreground">{t('filters.to')}</label>
          <DatePicker
            value={dateTo}
            min={dateFrom}
            max={today()}
            onValueChange={(value) => filtrer({ to: value })}
            buttonClassName="h-10"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-xs font-medium text-muted-foreground">{t('filters.action')}</label>
          <Select
            value={event || ANY}
            onValueChange={(next) => filtrer({ event: next === ANY ? null : (next ?? null) })}
            items={eventOptions}
          >
            <SelectTrigger aria-label={t('filters.actionAria')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {eventOptions.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-xs font-medium text-muted-foreground">{t('filters.subject')}</label>
          <Select
            value={subjectType || ANY}
            onValueChange={(next) => filtrer({ subject: next === ANY ? null : (next ?? null) })}
            items={subjectTypeOptions}
          >
            <SelectTrigger aria-label={t('filters.subjectAria')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {subjectTypeOptions.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* TCK-601 — le filtre par membre : l'API acceptait `filter[causer_id]` et
            `fetchAuditLogs` savait l'envoyer, mais rien à l'écran ne le posait. */}
        <div className="flex flex-col gap-1">
          <label className="text-xs font-medium text-muted-foreground">{t('filters.member')}</label>
          <Select
            value={causerId === null ? ANY : String(causerId)}
            onValueChange={(next) => filtrer({ member: !next || next === ANY ? null : next })}
            items={memberOptions}
          >
            <SelectTrigger aria-label={t('filters.memberAria')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {memberOptions.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex w-full flex-col gap-1 sm:w-auto">
          <label className="text-xs font-medium text-muted-foreground" htmlFor="audit-search">
            {t('filters.search')}
          </label>
          {/*
            TCK-376 — chaque frappe changeait la clé de requête, sur des pages de 50 lignes :
            dix caractères tapés valaient dix requêtes. Le retour à la page 1 reste, et il reste sur
            les CINQ filtres — poser un filtre depuis la page 7 rend une file vide qui dit
            « aucun résultat » alors que la réponse est page 1.
          */}
          <DebouncedSearchInput
            id="audit-search"
            className="w-full sm:w-56"
            value={search}
            onCommit={(next) => filtrer({ search: next })}
            placeholder={t('filters.searchPlaceholder')}
            aria-label={t('filters.searchAria')}
            busy={isFetching}
          />
        </div>

        {/*
          TCK-376 — ce menu était un `<div>` piloté par un `useState` d'ouverture. Ni `Escape`,
          ni fermeture au clic extérieur, ni `aria-expanded`, ni navigation au clavier : ouvert,
          il restait ouvert. `ui/dropdown-menu` (base-ui) était déjà employé deux fichiers plus
          loin et apporte les quatre — ils ne se réimplémentent pas à la main.
        */}
        <div className="ml-auto flex items-end">
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button variant="outline" disabled={exportLoading} className="h-10 gap-1.5" />}
            >
              {exportLoading
                ? <Loader2 className="h-4 w-4 animate-spin" />
                : <Download className="h-4 w-4" />}
              {t('export.label')}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-40">
              {/*
                TCK-371 — l'anneau explicite est REPRIS des deux `<button>` que ce menu remplace.
                Sa règle exempte les primitives `ui/` (elles portent un `data-slot`), mais ici
                l'exemption ferait PERDRE une mesure : `DropdownMenuItem` pose `outline-none` et
                ne signale le focus que par `data-highlighted:bg-card` — un changement de FOND,
                pas un anneau. Sans ces classes, l'indication retombe sur la règle globale
                `* { outline-ring }` de globals.css, mesurée à 2,12:1 sur `--card` : sous les
                3:1 qu'exige WCAG 1.4.11. Le jeton est donc PLEIN, jamais `/50` — c'est la
                conclusion que la re-mesure de TCK-371 a produite, et elle vaut pour le code neuf.
              */}
              <DropdownMenuItem
                onClick={() => handleExport('csv')}
                className="focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
              >
                <FileText className="h-4 w-4 text-muted-foreground" />
                CSV
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => handleExport('xlsx')}
                className="focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
              >
                <FileSpreadsheet className="h-4 w-4 text-muted-foreground" />
                Excel (XLSX)
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* ─── Table ─────────────────────────────────────────────────────── */}
      <DataState
        loading={isLoading}
        error={isError ? t('error') : null}
        skeletonRows={8}
        skeletonRowClassName="h-11"
      >
        <DataTable
          caption={t('tableCaption')}
          columns={columns}
          rows={logs}
          rowKey={(log) => log.id}
          emptyState={(
            <EmptyState
              icon={<ScrollText className="size-8" aria-hidden="true" />}
              title={t('empty_title')}
              description={t('empty_description')}
            />
          )}
        />
      </DataState>

      {/* ─── Pagination ────────────────────────────────────────────────── */}
      {meta && meta.last_page > 1 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
          <span>{t('entries', { count: meta.total, total: String(meta.total) })}</span>
          <Pagination page={page} lastPage={meta.last_page} onChange={(p) => remplacer({ page: p })} />
        </div>
      ) : null}
    </div>
  );
}

/**
 * Les colonnes du journal.
 *
 * Elles vivent dans un composant plutôt qu'au module : `useLocale()` et `useTranslations()` sont
 * des hooks, et la date de chaque ligne se formate dans la locale active. L'ancienne version
 * appelait `useLocale()` DANS le composant de ligne — un hook par ligne, cinquante par page.
 */
function useAuditColumns(): readonly DataTableColumn<ActivityLogEntry>[] {
  const t = useTranslations('admin.audit');
  const locale = useLocale() as Locale;

  return [
    {
      id: 'date',
      header: t('columns.date'),
      className: 'whitespace-nowrap tabular-nums text-muted-foreground',
      // TCK-2676 — le format commun (« 9 nov. 2026, 23:00 »), plus « 09/11/2026 23:00 ».
      cell: (log) => formatDateTime(log.created_at, locale),
    },
    {
      id: 'user',
      header: t('columns.user'),
      cell: (log) => <AuditCauserCell log={log} />,
    },
    {
      id: 'action',
      header: t('columns.action'),
      // P06.09 (TCK-2336) — un événement connu porte son libellé ; un inconnu se lit par sa
      // description brute, ou à défaut par sa valeur d'API. La description n'a plus de colonne :
      // elle reste dans l'export.
      // TCK-2676 — un événement sans clé ne s'affiche plus brut : sa description si c'est une
      // phrase, sinon « Autre action » ; le code reste au survol.
      cell: (log) => {
        const action = libelleDActionAudit(log, t);
        if (!action) return '—';
        return (
          <>
            <span title={action.code ?? undefined}>
              <StatusBadge label={action.libelle} tone={eventTone(log.event)} />
            </span>
            <MotifDAudit log={log} />
          </>
        );
      },
    },
    {
      id: 'subject',
      header: t('columns.subject'),
      cell: (log) => <AuditSubjectCell log={log} />,
    },
  ];
}

/**
 * La cellule « Utilisateur ».
 *
 * TCK-601 — une ligne sans acteur (tâche planifiée, webhook, expiration KYC) rendait le littéral
 * anglais `system`, dans les trois langues. Elle se lit désormais « Système ». Un `causer_id` posé
 * sans `causer` chargé est un compte qui n'existe plus : ce n'est PAS le système, et le dire
 * l'imputerait à la plateforme.
 */
function AuditCauserCell({ log }: { readonly log: ActivityLogEntry }) {
  const t = useTranslations('admin.audit');
  // TCK-4018 — un opérateur de la plateforme sans nom, ou au compte supprimé : « Takussan ».
  if (log.by_platform && log.causer_id && !log.causer?.name && !log.causer?.email) {
    return <span className="font-medium text-foreground">{t('platform')}</span>;
  }
  if (!log.causer) {
    return (
      <span className="font-medium text-muted-foreground">
        {log.causer_id ? `${t('deletedCauser')} #${log.causer_id}` : t('system')}
      </span>
    );
  }
  return (
    <>
      <span className="font-medium text-foreground">
        {log.causer.name ?? log.causer.email ?? `#${log.causer.id}`}
      </span>
      {log.causer.email && log.causer.name ? (
        <p className="text-xs text-muted-foreground">{log.causer.email}</p>
      ) : null}
    </>
  );
}

/**
 * La cellule « Objet » — un lien quand le dépôt a un écran pour cet objet, du texte sinon.
 *
 * ## Pourquoi ce n'est pas un ternaire dans la table de colonnes
 *
 * Parce qu'il y a **trois** cas et non deux, et qu'un ternaire les aurait aplatis :
 *
 * 1. pas de `subject_type` du tout → `—` ;
 * 2. un objet dont le type a un écran → un lien vers cet écran ;
 * 3. un objet dont le type n'en a pas (`Invoice`, `User`, et quatorze autres types audités) →
 *    **le même libellé**, en texte, jamais un lien mort.
 *
 * Le cas 3 est celui que la direction UX du ticket nomme : *le lien ne promet que ce qu'il peut
 * tenir*. C'est aussi le seul que la résolution par convention (`Property` → `/properties`)
 * aurait cassé, en envoyant sur un 404.
 */
function AuditSubjectCell({ log }: { readonly log: ActivityLogEntry }) {
  const t = useTranslations('admin.audit');
  const objet = libelleDObjetAudit(log, t);
  if (!objet) return <>—</>;

  const href = auditSubjectHref(log.subject_type, log.subject_id);
  // TCK-2676 — « Réservation n° 276 », plus « Booking #276 » ; le nom du modèle au survol.
  const contenu = objet.libelle;

  if (!href) return <span className="text-foreground" title={objet.code}>{contenu}</span>;

  return (
    <Link
      href={href}
      title={objet.code}
      className="text-foreground underline decoration-dotted underline-offset-4 hover:decoration-solid focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {contenu}
    </Link>
  );
}
