'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useMutation, useQueries, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  BadgeCheck,
  Ban,
  Building2,
  Clock,
  CreditCard,
  ExternalLink,
  Home,
  RotateCcw,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { StatCard, StatusBadge, type StatusTone } from '@/components/console';
import type { AgencyStatus } from '@/types/agency';
import { ErrorState } from '@/components/feedback';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  fetchAdminAgencyDetail,
  fetchAdminAgencyHealth,
  fetchAdminAgencyKyc,
  fetchAdminAgencyProperties,
  fetchAdminAgencyTeam,
  postAgencyAction,
  type AgencyModerationAction,
} from '@/lib/queries/super-admin';
import { AdminAgencySubscriptionPanel } from '@/components/billing/AdminAgencySubscriptionPanel';
import { KycDossierTimeline, KycReviewPanel } from '@/components/kyc/kyc-components';
import type {
  AdminAgencyDetail,
  AdminAgencyHealth,
  AdminAgencyTeamMember,
  AdminPropertyRow,
  KycDossier,
} from '@/types/super-admin';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { ESPACES_DES_LIBELLES_DE_BIEN, libelleDeBien } from '@/lib/biens/libelles-de-bien';
import { ConfirmActionDialog } from './ConfirmActionDialog';
import { AVEC_MOTIF, GESTE_DE_TRANSITION, transitionsDeModeration } from './agency-moderation';
import { useAutorisation } from '@/components/admin/super/briques/Geste';
import { EtatDeLecture } from '@/components/admin/super/briques/PageDeConsole';
import type { GesteDeConsole } from '@/lib/navigation/inventaire-console';
import { FILTRES_LISTE_AGENCES, retourALaListe } from './retour-de-liste';
import { DUREE_URL_SIGNEE_KYC_MS, rafraichirAvantExpiration } from '@/lib/url-signee';

type Action = AgencyModerationAction;
type Tab = 'kyc' | 'subscription' | 'team' | 'properties' | 'transactions';

/**
 * P168.05 — les valeurs acceptées par `?tab=` ; le défaut `kyc` reste hors de l'URL. Exportée :
 * le lien « agence » du profil utilisateur mène à `?tab=team`, et se vérifie contre CETTE table.
 */
export const AGENCY_DETAIL_TABS = ['kyc', 'subscription', 'team', 'properties', 'transactions'] as const;

function isAgencyTab(value: string | null | undefined): value is Tab {
  return !!value && (AGENCY_DETAIL_TABS as readonly string[]).includes(value);
}

/**
 * La donnée porte la CLÉ, le rendu la résout (`superAdmin.agencyDetail.tabs.*`).
 *
 * TCK-3082 (ADR-0142 § 2) — **le geste avant le lien** : chaque onglet porte le geste de la route d'API qu'il lit.
 * Un onglet que le niveau ne lit pas n'est PAS rendu, et sa requête ne part pas. `admin/agencies/{id}/kyc` ne
 * déclare aucun geste (refus par défaut) : la sentinelle `super_admin`, pas `platform.kyc.view` ; `…/team` exige
 * `platform.users.view` (des données personnelles : `support`, pas `viewer`) ; le reste, `platform.agencies.view`.
 */
const TABS: { id: Tab; icon: typeof Users; geste: GesteDeConsole }[] = [
  { id: 'kyc', icon: ShieldCheck, geste: 'super_admin' },
  { id: 'subscription', icon: CreditCard, geste: 'platform.agencies.view' },
  { id: 'team', icon: Users, geste: 'platform.users.view' },
  { id: 'properties', icon: Home, geste: 'platform.agencies.view' },
  { id: 'transactions', icon: CreditCard, geste: 'platform.agencies.view' },
];

type ActionMeta = { title: string; description: string; phrase: string; label: string; destructive?: boolean };

/**
 * TCK-292 — fabrique plutôt que table figée. Les descriptions diffèrent VOLONTAIREMENT de celles
 * d'`AgencyModerationCard` (deux écrans, deux formulations) : ne pas fusionner les deux jeux.
 * La phrase de confirmation reste un jeton technique — elle est comparée à la frappe.
 */
function actionMeta(t: (key: string) => string): Record<Action, ActionMeta> {
  return {
    suspend: {
      title: t('actions.suspend.title'),
      description: t('actions.suspend.description'),
      phrase: 'SUSPENDRE',
      label: t('actions.suspend.label'),
      destructive: true,
    },
    reinstate: {
      title: t('actions.reinstate.title'),
      description: t('actions.reinstate.description'),
      phrase: 'LEVER',
      label: t('actions.reinstate.label'),
    },
  };
}

/** L'icône et le rendu de chaque transition : `suspend` est le seul geste rouge. */
const BOUTONS: Record<Action, { icon: typeof Ban; variant: 'default' | 'destructive' | 'outline' }> = {
  suspend: { icon: Ban, variant: 'destructive' },
  reinstate: { icon: RotateCcw, variant: 'default' },
};

/** TCK-292 — la donnée porte la CLÉ, le rendu la résout (`superAdmin.agencyStatus.*`). */
const STATUS_KEY: Record<AgencyStatus, string> = {
  active: 'active',
  inactive: 'inactive',
  suspended: 'suspended',
};

const STATUS_TONES: Record<AgencyStatus, StatusTone> = {
  active: 'success',
  inactive: 'neutral',
  suspended: 'danger',
};

export function AgencyDetailPage({ agencyId }: { agencyId: number }) {
  const t = useTranslations('superAdmin.agencyDetail');
  const router = useRouter();
  const searchParams = useSearchParams();
  const demande = searchParams.get('tab');
  // TCK-3082 — les onglets du niveau, dans l'ordre ; le défaut est le premier lisible (`super_admin` : KYC ;
  // `support` et `viewer` : Abonnement). Un `?tab=` hors du niveau retombe sur lui, sans erreur.
  const peut = useAutorisation();
  const onglets = TABS.filter((entry) => peut(entry.geste));
  const lisible = (tab: Tab) => onglets.some((entry) => entry.id === tab);
  const parDefaut: Tab = onglets[0]?.id ?? 'kyc';
  const activeTab: Tab = isAgencyTab(demande) && lisible(demande) ? demande : parDefaut;
  const setActiveTab = (next: Tab) => {
    const params = new URLSearchParams(searchParams.toString());
    if (next === 'kyc') {
      params.delete('tab');
    } else {
      params.set('tab', next);
    }
    const qs = params.toString();
    router.replace(qs ? `?${qs}` : '?');
  };
  const [detailQuery, healthQuery, teamQuery, propertiesQuery, kycQuery] = useQueries({
    queries: [
      {
        queryKey: ['super-admin', 'agency', agencyId],
        queryFn: () => fetchAdminAgencyDetail(agencyId),
      },
      {
        queryKey: ['super-admin', 'agency', agencyId, 'health'],
        queryFn: () => fetchAdminAgencyHealth(agencyId),
      },
      {
        queryKey: ['super-admin', 'agency', agencyId, 'team'],
        queryFn: () => fetchAdminAgencyTeam(agencyId),
        enabled: lisible('team'), // TCK-3082 — non-fuite : la requête d'un onglet refusé ne part pas.
      },
      {
        queryKey: ['super-admin', 'agency', agencyId, 'properties'],
        queryFn: () => fetchAdminAgencyProperties(agencyId),
      },
      {
        queryKey: ['super-admin', 'agency', agencyId, 'kyc'],
        queryFn: () => fetchAdminAgencyKyc(agencyId),
        enabled: lisible('kyc'), // TCK-3082
        // TCK-1024 — les pièces portent un `signed_url` de 15 min.
        ...rafraichirAvantExpiration(DUREE_URL_SIGNEE_KYC_MS),
      },
    ],
  });

  if (detailQuery.isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-36 rounded-xl" />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <Skeleton key={index} className="h-24 rounded-xl" />
          ))}
        </div>
      </div>
    );
  }

  if (detailQuery.isError || !detailQuery.data) {
    return (
      <div className="space-y-6">
        <BackToAgencies />
        <ErrorState message={t('loadError')} />
      </div>
    );
  }

  const agency = detailQuery.data.data;
  const health = healthQuery.data?.data;

  return (
    <div className="space-y-6">
      <BackToAgencies />
      <AgencyDetailHeader agency={agency} />
      <AgencyModerationActionsMenu agency={agency} />
      <AgencyHealthStrip health={health} loading={healthQuery.isLoading} />

      <Tabs value={activeTab} onValueChange={(value) => {
        if (isAgencyTab(value as string)) setActiveTab(value as Tab);
      }} className="gap-6">
        {/*
          Ruban défilant plutôt que retour à la ligne : à 390, « Transactions » partait seul sur une
          deuxième rangée. `flex-none` sur les onglets (le primitif les met en `flex-1`, qui les
          écraserait au lieu de faire défiler) ; `pb-2` garde le soulignement actif hors de la coupe.
        */}
        <TabsList
          variant="line"
          className="w-full max-w-full flex-nowrap justify-start overflow-x-auto pb-2 group-data-horizontal/tabs:h-auto sm:w-fit"
        >
          {onglets.map((entry) => {
            const Icon = entry.icon;
            return (
              <TabsTrigger key={entry.id} value={entry.id} className="flex-none">
                <Icon className="size-4" aria-hidden="true" />
                {t(`tabs.${entry.id}`)}
              </TabsTrigger>
            );
          })}
        </TabsList>

        {/*
          Panneaux montés à la demande : `AdminAgencySubscriptionPanel` et les onglets KYC/équipe
          déclenchent chacun leur requête au montage. `<TabsContent>` monte ses enfants même
          caché — sans ce garde, ouvrir la fiche agence lancerait les cinq requêtes d'un coup.
        */}
        <TabsContent value="kyc">
          {activeTab === 'kyc' ? (
            <AgencyKycTab dossier={kycQuery.data?.data} loading={kycQuery.isLoading} agencyId={agencyId} />
          ) : null}
        </TabsContent>
        <TabsContent value="subscription">
          {activeTab === 'subscription' ? <AdminAgencySubscriptionPanel agencyId={agencyId} /> : null}
        </TabsContent>
        <TabsContent value="team">
          {activeTab === 'team' ? (
            <AgencyTeamTab
              members={teamQuery.data?.data ?? []}
              total={teamQuery.data?.meta?.total}
              agencyId={agencyId}
              loading={teamQuery.isLoading}
              erreur={teamQuery.error}
              onRetry={() => void teamQuery.refetch()}
            />
          ) : null}
        </TabsContent>
        <TabsContent value="properties">
          {activeTab === 'properties' ? (
            <AgencyPropertiesTab
              properties={propertiesQuery.data?.data ?? []}
              total={propertiesQuery.data?.meta?.total}
              agencyId={agencyId}
              loading={propertiesQuery.isLoading}
            />
          ) : null}
        </TabsContent>
        <TabsContent value="transactions">
          {activeTab === 'transactions' ? (
            <AgencyTransactionsTab health={health} loading={healthQuery.isLoading} />
          ) : null}
        </TabsContent>
      </Tabs>
    </div>
  );
}

/** Seul écran de profondeur 2 de la console sans chemin de retour (critique du 2026-08-26). */
function BackToAgencies() {
  const t = useTranslations('superAdmin.agencyDetail');
  // TCK-1742 (P168.04) — le retour rend la liste quittée : sa requête arrive dans `?liste=`,
  // réduite aux filtres connus de la liste.
  const searchParams = useSearchParams();
  const href = retourALaListe('/super-admin/agencies', searchParams.get('liste'), FILTRES_LISTE_AGENCES);
  return (
    <Link
      href={href}
      className="-my-2 inline-flex min-h-10 items-center gap-1 rounded-md text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <ArrowLeft className="size-4" aria-hidden="true" />
      {t('backToList')}
    </Link>
  );
}

export function AgencyKycTab({ dossier, loading, agencyId }: { dossier?: KycDossier; loading: boolean; agencyId: number }) {
  const t = useTranslations('superAdmin.agencyDetail');
  if (loading) {
    return <Skeleton className="h-72 rounded-xl" />;
  }

  if (!dossier) {
    return <ErrorState message={t('kycLoadError')} />;
  }

  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_420px]">
      <KycDossierTimeline dossier={dossier} />
      <KycReviewPanel dossier={dossier} agencyId={agencyId} />
    </div>
  );
}

export function AgencyDetailHeader({ agency }: { agency: AdminAgencyDetail }) {
  const t = useTranslations('superAdmin.agencyDetail');
  const tStatus = useTranslations('superAdmin.agencyStatus');
  const fmt = useFormatteurs();
  const status = agency.status ?? 'inactive';
  const statusKey = STATUS_KEY[status];
  const address = [agency.address?.city, agency.address?.region, agency.address?.country]
    .filter(Boolean)
    .join(', ');

  return (
    <header className="rounded-xl bg-card p-5 ring-1 ring-border">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-4">
          <div className="flex size-16 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">
            {agency.logo_url ? (
              // TCK-1814 (P180.03) — par le loader (ADR-0029 §4) : `logo_url` est l'original.
              <Image
                src={agency.logo_url}
                alt=""
                width={64}
                height={64}
                sizes="64px"
                className="size-16 rounded-xl object-cover"
              />
            ) : (
              <Building2 className="size-7" aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-primary">
              {t('crossTenant')}
            </p>
            <h1 className="mt-1 text-balance font-display text-2xl font-bold tracking-tight text-foreground">
              {agency.name}
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              {/* Mêmes tons que la carte de la liste : l'agence active est verte ici ET là-bas. */}
              <StatusBadge
                tone={STATUS_TONES[status] ?? 'neutral'}
                label={statusKey ? tStatus(statusKey) : status}
              />
              {agency.is_verified ? (
                <StatusBadge
                  tone="info"
                  icon={<BadgeCheck className="size-3" aria-hidden="true" />}
                  label={t('verified')}
                />
              ) : (
                <Badge variant="outline">{t('notVerified')}</Badge>
              )}
              <span className="tabular-nums">{t('registeredOn', { date: fmt.date(agency.created_at) })}</span>
              {address ? <span>{address}</span> : null}
            </div>
          </div>
        </div>
        <Link className={buttonVariants({ variant: 'outline', size: 'sm' })} href={agency.public_url}>
          {t('publicProfile')}
          <ExternalLink className="size-4" aria-hidden="true" />
        </Link>
      </div>
      {/* TCK-600 — une agence suspendue l'affiche avec son motif et sa date (ADR-0048). */}
      {agency.suspension ? (
        <div data-testid="agency-suspension" className="mt-4 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
          <p className="font-semibold">
            {t('suspension.since', { date: fmt.date(agency.suspension.suspended_at) })}
          </p>
          {agency.suspension.reason ? (
            <p className="mt-1 text-pretty">{t('suspension.reason', { reason: agency.suspension.reason })}</p>
          ) : null}
        </div>
      ) : null}
    </header>
  );
}

export function AgencyModerationActionsMenu({ agency }: { agency: AdminAgencyDetail }) {
  const t = useTranslations('superAdmin.agencyDetail');
  const [pending, setPending] = useState<Action | null>(null);
  const queryClient = useQueryClient();
  const peut = useAutorisation();
  const mutation = useMutation({
    mutationFn: ({ action, reason }: { action: Action; reason: string }) =>
      postAgencyAction(agency.id, action, reason || undefined),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['super-admin', 'agencies'] }),
        queryClient.invalidateQueries({ queryKey: ['super-admin', 'agency', agency.id] }),
      ]);
      setPending(null);
    },
  });
  const metas = actionMeta(t);
  const meta = pending ? metas[pending] : null;
  // Mêmes règles que `AgencyModerationCard` (`transitionsDeModeration`), filtrées par niveau.
  const transitions = transitionsDeModeration(agency).filter((action) => peut(GESTE_DE_TRANSITION[action]));
  if (transitions.length === 0) return null;

  return (
    /*
     * UNE SURFACE SOMBRE SE DIT `dark`, PAS `bg-foreground text-background` — TCK-471.
     *
     * Le couple `bg-foreground text-background` RETOURNE DEUX PROPRIÉTÉS, il ne retourne pas les
     * jetons. Tout descendant qui repeint son propre fond continue de lire la palette CLAIRE tout
     * en HÉRITANT l'encre claire du conteneur : le bouton `variant="outline"` prend
     * `bg-background` (#fcf9f3) sans poser d'encre, hérite `text-background` (#fcf9f3) et rend
     * **1,00:1** — mesuré sur l'application servie le 2026-08-30, avant correction. Le bouton
     * occupait sa place, réagissait au survol, se cliquait, et son libellé n'existait pas.
     *
     * `dark` bascule les jetons pour TOUT le sous-arbre : c'est la forme déjà écrite par
     * `SuperAdminSidebar.tsx` et `SuperAdminTopbar.tsx`, dont le docblock dit l'essentiel — *« la
     * classe `dark` n'est PAS le mode sombre de l'utilisateur : c'est une surface sombre »*.
     * Le rendu de la SECTION est inchangé (`--background` sous `.dark` vaut exactement le
     * `--foreground` clair, #1f1812, et `--foreground` sous `.dark` vaut #fcf9f3).
     *
     * ⚠ Ce que ça change, et qui est le POINT et non un effet de bord : les deux autres boutons
     * passent aux jetons sombres — ceux qui sont accordés à une surface sombre. `Suspendre`
     * (`text-destructive` sur `bg-destructive/10`) était à **3,48:1**, sous le seuil AA, et
     * personne ne l'avait vu parce que personne ne mesurait que celui qu'on ne voit pas. Les
     * trois relevés, avant et après, sont dans le ticket.
     *
     * ⚠ `ConfirmActionDialog` passe par un PORTAIL : la portée ne l'atteint pas, il reste clair.
     *
     * La garde du MOTIF (et pas de cette ligne) : `scripts/check-heritage-encre.mjs` +
     * `__tests__/agency-detail-contrast.test.tsx`.
     */
    <section className="dark flex flex-wrap items-center justify-between gap-3 rounded-xl bg-background p-4 text-foreground">
      <div>
        <h2 className="font-display text-base font-semibold">{t('moderationTitle')}</h2>
        <p className="text-pretty text-sm text-foreground/70">{t('moderationSubtitle')}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {transitions.map((action) => {
          const { icon: Icon, variant } = BOUTONS[action];
          return (
            <Button key={action} size="sm" variant={variant} onClick={() => setPending(action)} disabled={mutation.isPending}>
              <Icon className="size-4" aria-hidden="true" />
              {metas[action].label}
            </Button>
          );
        })}
      </div>
      {meta ? (
        <ConfirmActionDialog
          open={pending !== null}
          onOpenChange={(open) => {
            if (!open) {
              setPending(null);
              mutation.reset();
            }
          }}
          title={meta.title}
          description={meta.description}
          confirmPhrase={meta.phrase}
          confirmLabel={meta.label}
          destructive={meta.destructive}
          pending={mutation.isPending}
          reason={pending && AVEC_MOTIF.has(pending) ? { label: t('reasonLabel') } : undefined}
          error={mutation.error}
          onConfirm={(reason) => pending && mutation.mutate({ action: pending, reason })}
        />
      ) : null}
    </section>
  );
}

export function AgencyHealthStrip({ health, loading }: { health?: AdminAgencyHealth; loading: boolean }) {
  const t = useTranslations('superAdmin.agencyDetail.health');
  const fmt = useFormatteurs();
  const items = [
    { label: t('activeProperties'), value: health?.active_properties, icon: Home },
    { label: t('inModeration'), value: health?.properties_in_moderation, icon: AlertTriangle },
    { label: t('transactions30d'), value: health?.transactions_30d, icon: CreditCard },
    { label: t('revenue30d'), value: health ? fmt.montant(health.revenue_30d) : undefined, icon: ArrowUpRight },
    { label: t('lastPayment'), value: fmt.date(health?.last_platform_payment_at), icon: Clock },
    { label: t('openComplaints'), value: health?.open_complaints, icon: AlertTriangle },
  ];

  return (
    // Trois colonnes au plus : à six, la tuile du revenu (« 181 623 872 F CFA ») se cassait
    // même à 1366, et `md:` n'offre que 464 px dans la coque à barre latérale (TCK-505).
    <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <StatCard
            key={item.label}
            label={item.label}
            icon={<Icon className="size-4" aria-hidden="true" />}
            loading={loading}
            value={item.value ?? 0}
          />
        );
      })}
    </section>
  );
}

/**
 * TCK-2007 (P171.04) — l'en-tête d'un aperçu de la fiche : le titre, le total que l'API rend
 * (`meta.total`) et un lien vers la liste entière de la console, filtrée sur l'agence. L'aperçu
 * reste court (10 membres, 8 biens) : sans total ni lien, 8 biens se lisaient comme le portefeuille.
 */
function EnTeteDApercu({
  titre,
  total,
  href,
  geste,
}: {
  readonly titre: string;
  readonly total?: number;
  readonly href: string;
  /** TCK-3082 — le geste de la page visée (inventaire TCK-3035) : sans lui, « Voir tout » n'est pas rendu. */
  readonly geste: GesteDeConsole;
}) {
  const t = useTranslations('superAdmin.agencyDetail');
  const peut = useAutorisation();
  return (
    <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
      <CardTitle>
        {titre}
        {typeof total === 'number' ? (
          <span className="ml-2 text-sm font-normal tabular-nums text-muted-foreground">{total}</span>
        ) : null}
      </CardTitle>
      {peut(geste) ? (
        <Link href={href} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
          {t('seeAll')}
        </Link>
      ) : null}
    </CardHeader>
  );
}

export function AgencyTeamTab({
  members,
  total,
  agencyId,
  loading,
  erreur = null,
  onRetry,
}: {
  members: AdminAgencyTeamMember[];
  total?: number;
  agencyId: number;
  loading: boolean;
  /**
   * TCK-3082 — l'erreur BRUTE de la lecture : un 403 rend « Réservé », une panne « momentanément indisponible ·
   * Réessayer » (`EtatDeLecture`, TCK-3037). « Aucun membre rattaché. » ne se dit que d'une liste RÉUSSIE et vide.
   */
  erreur?: unknown;
  onRetry?: () => void;
}) {
  const t = useTranslations('superAdmin.agencyDetail.team');
  return (
    <Card>
      <EnTeteDApercu
        titre={t('title')}
        total={total}
        href={`/super-admin/users?${new URLSearchParams({ agency: String(agencyId) }).toString()}`}
        geste="platform.users.view"
      />
      <CardContent className="space-y-3">
        <EtatDeLecture
          chargement={loading}
          erreur={erreur}
          onRetry={onRetry}
          lignesDeSquelette={1}
          classeDeLigne="h-24"
          vide={members.length === 0}
          etatVide={<p className="text-sm text-muted-foreground">{t('empty')}</p>}
        >
          {members.map((member) => (
            <div key={member.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-3">
              <div className="min-w-0">
                <p className="truncate font-medium text-foreground">{member.full_name || member.email}</p>
                <p className="truncate text-sm text-muted-foreground">{member.email}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {member.roles.map((role) => (
                  <Badge key={role} variant="secondary">{role}</Badge>
                ))}
              </div>
            </div>
          ))}
        </EtatDeLecture>
      </CardContent>
    </Card>
  );
}

export function AgencyPropertiesTab({
  properties,
  total,
  agencyId,
  loading,
}: {
  properties: AdminPropertyRow[];
  total?: number;
  agencyId: number;
  loading: boolean;
}) {
  const t = useTranslations('superAdmin.agencyDetail.properties');
  // TCK-351 — le statut par le dictionnaire du front : l'API n'émet plus `status_label`.
  const tStatut = useTranslations(ESPACES_DES_LIBELLES_DE_BIEN.status);
  const fmt = useFormatteurs();
  return (
    <Card>
      <EnTeteDApercu
        titre={t('title')}
        total={total}
        href={`/super-admin/properties?${new URLSearchParams({ 'filter[agency_id]': String(agencyId) }).toString()}`}
        geste="super_admin"
      />
      <CardContent className="space-y-3">
        {loading ? <Skeleton className="h-24" /> : null}
        {!loading && properties.length === 0 ? <p className="text-sm text-muted-foreground">{t('empty')}</p> : null}
        {properties.map((property) => (
          <div key={property.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-3">
            <div className="min-w-0">
              <p className="font-medium text-foreground">{property.title}</p>
              <p className="text-sm text-muted-foreground">
                {property.reference_number} · {libelleDeBien(tStatut, 'status', property.status) ?? '—'}
              </p>
            </div>
            <p className="font-semibold tabular-nums text-foreground">{fmt.montant(property.price, property.currency)}</p>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

export function AgencyTransactionsTab({ health, loading }: { health?: AdminAgencyHealth; loading: boolean }) {
  const t = useTranslations('superAdmin.agencyDetail.transactions');
  const fmt = useFormatteurs();
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('title')}</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3 lg:grid-cols-3">
        {loading ? (
          <Skeleton className="h-24 lg:col-span-3" />
        ) : (
          <>
            <StatCard label={t('count30d')} value={String(health?.transactions_30d ?? 0)} />
            <StatCard label={t('revenue30d')} value={fmt.montant(health?.revenue_30d ?? 0)} />
            <StatCard label={t('lastPayment')} value={fmt.date(health?.last_platform_payment_at)} />
          </>
        )}
      </CardContent>
    </Card>
  );
}
