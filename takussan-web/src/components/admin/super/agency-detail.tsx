'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, ExternalLink, MoreHorizontal } from 'lucide-react';
import { StatusBadge, type StatusTone } from '@/components/console';
import type { AgencyStatus } from '@/types/agency';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  fetchAdminAgencyDetail,
  fetchAdminAgencyHealth,
  fetchAdminAgencyProperties,
  fetchAdminAgencyTeam,
  postAgencyAction,
  type AgencyModerationAction,
} from '@/lib/queries/super-admin';
import {
  AdminAgencySubscriptionPanel,
  DialogueChangerDePlan,
  DialogueClore,
  useGestesDAbonnementRendus,
} from '@/components/billing/AdminAgencySubscriptionPanel';
import type { AdminAgencyDecision, AdminAgencyDetail, AdminAgencyKyc, AdminPropertyRow } from '@/types/super-admin';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { useMatchesMedia } from '@/hooks/useMatchesMedia';
import { DeclarerEnTete } from '@/components/layout/en-tete-de-la-coque';
import { ESPACES_DES_LIBELLES_DE_BIEN, libelleDeBien } from '@/lib/biens/libelles-de-bien';
import { ConfirmActionDialog } from './ConfirmActionDialog';
import { NommerUnAdministrateur } from './NommerUnAdministrateur';
import { AVEC_MOTIF, GESTE_DE_TRANSITION, transitionsDeModeration } from './agency-moderation';
import { useAutorisation } from '@/components/admin/super/briques/Geste';
import { EtatDeLecture } from '@/components/admin/super/briques/PageDeConsole';
import { usePlatformAbilities } from '@/components/admin/super/PlatformAbilitiesProvider';
import type { GesteDeConsole } from '@/lib/navigation/inventaire-console';
import type { PlatformLevel } from '@/lib/platform-abilities';
import { REQUETE_SOUS_MD } from '@/lib/seuils-d-ecran';
import { cn } from '@/lib/utils';
import { FILTRES_LISTE_AGENCES, retourALaListe } from './retour-de-liste';
import { POINT, TON_DU_KYC, joursEntre } from './agences/ListeDesAgences';
import {
  OngletApercu,
  OngletArgent,
  OngletEquipe,
  OngletHistorique,
  OngletKyc,
  lienOuvert,
} from './agences/fiche/OngletsDeLaFiche';

type Action = AgencyModerationAction;

/**
 * TCK-3084 (audit 09, chantier E ; décisions 1a et 2a) — **la fiche d'agence de la console** : un en-tête de décision
 * (KYC, plan, contact de l'admin, menu « ⋯ » des gestes graves), une bande « À décider » quand quelque chose attend
 * Takussan, et des onglets rendus selon le niveau, **Aperçu pour tous** et par défaut.
 *
 * Le geste avant le lien (ADR-0142 § 2, TCK-3082) : un onglet que le niveau ne lit pas n'est ni rendu ni requêté ;
 * chaque lien sortant passe par l'inventaire ; aucun bouton d'écriture hors `super_admin`. Retirés par décision :
 * « Vérifier », « Dévérifier », la bande sombre de modération, la décision KYC dans la fiche, l'onglet Transactions.
 */
export type OngletDeLaFiche = 'apercu' | 'kyc' | 'abonnement' | 'equipe' | 'biens' | 'argent' | 'historique';

/**
 * Chaque onglet porte le geste de la route d'API qu'il lit ; `sauf` écarte un niveau que le geste seul ne distingue
 * pas : le `support` (qui lit tout ce que lit le `viewer`) n'a pas d'onglet Abonnement — son plan se lit dans
 * l'en-tête (maquette, tranché à la rédaction). `…/kyc` et `…/money` ne déclarent aucun geste : la sentinelle.
 */
const ONGLETS: readonly { id: OngletDeLaFiche; geste: GesteDeConsole; sauf?: readonly PlatformLevel[] }[] = [
  { id: 'apercu', geste: 'platform.agencies.view' },
  { id: 'kyc', geste: 'super_admin' },
  { id: 'abonnement', geste: 'platform.agencies.view', sauf: ['support'] },
  { id: 'equipe', geste: 'platform.users.view' },
  { id: 'biens', geste: 'platform.agencies.view' },
  { id: 'argent', geste: 'super_admin' },
  { id: 'historique', geste: 'platform.agencies.view' },
];

/**
 * P168.05 — les valeurs de l'ANCIEN `?tab=`, toujours acceptées (un lien partagé reste bon) et traduites vers
 * `?onglet=`. Exportée : le lien « agence » du profil utilisateur mène encore à `?tab=team`.
 */
export const AGENCY_DETAIL_TABS = ['kyc', 'subscription', 'team', 'properties', 'transactions'] as const;
const ANCIEN_ONGLET: Readonly<Record<(typeof AGENCY_DETAIL_TABS)[number], OngletDeLaFiche>> = {
  kyc: 'kyc',
  subscription: 'abonnement',
  team: 'equipe',
  properties: 'biens',
  // L'onglet Transactions est retiré : ses chiffres sont dans l'Aperçu.
  transactions: 'apercu',
};

function ongletDemande(params: { get: (cle: string) => string | null }): OngletDeLaFiche | null {
  const onglet = params.get('onglet');
  if (onglet && ONGLETS.some((o) => o.id === onglet)) return onglet as OngletDeLaFiche;
  const ancien = params.get('tab');
  if (ancien && ancien in ANCIEN_ONGLET) return ANCIEN_ONGLET[ancien as keyof typeof ANCIEN_ONGLET];
  return null;
}

type ActionMeta = { title: string; description: string; phrase: string; label: string; destructive?: boolean };

/** La phrase de confirmation reste un jeton technique : elle est comparée à la frappe. */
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
    reopen: {
      title: t('actions.reopen.title'),
      description: t('actions.reopen.description'),
      phrase: 'ROUVRIR',
      label: t('actions.reopen.label'),
    },
  };
}

const STATUS_TONES: Record<AgencyStatus, StatusTone> = {
  active: 'success',
  inactive: 'neutral',
  suspended: 'danger',
};

export function AgencyDetailPage({ agencyId }: { agencyId: number }) {
  const t = useTranslations('superAdmin.ficheAgence');
  const router = useRouter();
  const searchParams = useSearchParams();
  const peut = useAutorisation();
  const { level } = usePlatformAbilities();
  const litLesPersonnes = peut('platform.users.view');
  // Fidélité TCK-3084 — au téléphone, la carte d'identité compacte de la maquette (`TelApercu`), pas l'en-tête du bureau.
  const telephone = useMatchesMedia(REQUETE_SOUS_MD);

  // Les onglets du niveau, dans l'ordre ; Aperçu par défaut pour tous (2a). Un onglet demandé hors du niveau retombe
  // sur Aperçu, sans erreur.
  const onglets = ONGLETS.filter((o) => peut(o.geste) && !(level && o.sauf?.includes(level)));
  const lisible = (id: OngletDeLaFiche) => onglets.some((o) => o.id === id);
  const demande = ongletDemande(searchParams);
  const actif: OngletDeLaFiche = demande && lisible(demande) ? demande : 'apercu';
  const changerDOnglet = (suivant: OngletDeLaFiche) => {
    const params = new URLSearchParams(searchParams.toString());
    params.delete('tab');
    if (suivant === 'apercu') params.delete('onglet');
    else params.set('onglet', suivant);
    const qs = params.toString();
    router.replace(qs ? `?${qs}` : '?');
  };

  const detail = useQuery({
    queryKey: ['super-admin', 'agency', agencyId],
    // Non-fuite : l'administrateur principal n'est pas demandé au niveau qui ne lit pas les personnes.
    queryFn: () => fetchAdminAgencyDetail(agencyId, { litLesPersonnes }),
  });
  const sante = useQuery({
    queryKey: ['super-admin', 'agency', agencyId, 'health'],
    queryFn: () => fetchAdminAgencyHealth(agencyId),
    enabled: actif === 'apercu',
  });
  // Équipe et Biens : lus pour leur compte dans l'onglet ; l'équipe, seulement au niveau qui la lit.
  const equipe = useQuery({
    queryKey: ['super-admin', 'agency', agencyId, 'team'],
    queryFn: () => fetchAdminAgencyTeam(agencyId),
    enabled: lisible('equipe'),
  });
  const biens = useQuery({
    queryKey: ['super-admin', 'agency', agencyId, 'properties'],
    queryFn: () => fetchAdminAgencyProperties(agencyId),
    enabled: lisible('biens'),
  });

  if (detail.isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-28 rounded-xl" />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <Skeleton key={index} className="h-20 rounded-xl" />
          ))}
        </div>
      </div>
    );
  }

  if (detail.isError || !detail.data) {
    // L'état gris de la console (« momentanément indisponible », « Réessayer »), avec le retour.
    return (
      <div className="space-y-6">
        <BackToAgencies />
        <EtatDeLecture chargement={false} erreur={detail.error ?? new Error('agence')} donnee={null} onRetry={() => void detail.refetch()}>
          {null}
        </EtatDeLecture>
      </div>
    );
  }

  const agency = detail.data.data;
  const compte = (n: number | undefined) =>
    // Maquette (`Onglets`) : une pastille de 18 px, primaire sur l'onglet actif.
    typeof n === 'number' ? (
      <span className="ml-0.5 inline-flex h-[1.125rem] min-w-[1.125rem] items-center justify-center rounded-full bg-foreground/7 px-1.5 text-legende font-semibold leading-none tabular-nums text-encre-douce group-data-active/onglet:bg-primary group-data-active/onglet:text-primary-foreground">
        {n}
      </span>
    ) : null;

  return (
    <div className="space-y-5">
      {telephone ? (
        <>
          {/* Coque gelée (2026-12-04, TCK-3084) — au téléphone, les gestes et « Profil public » passent derrière « ⋯ » de la
              barre de la coque (maquette `TelApercu` : la carte n'en porte aucun) ; la page déclare, la coque rend. */}
          <AgencyModerationActionsMenu agency={agency} forme="telephone" />
          <IdentiteDuTelephone agency={agency} />
        </>
      ) : (
        <div className="space-y-3">
          <BackToAgencies />
          <AgencyDetailHeader agency={agency} menu={<AgencyModerationActionsMenu agency={agency} />} />
        </div>
      )}
      <BandeADecider decisions={agency.pending_decisions ?? []} />

      <Tabs
        value={actif}
        onValueChange={(value) => {
          if (lisible(value as OngletDeLaFiche)) changerDOnglet(value as OngletDeLaFiche);
        }}
        className="gap-5"
      >
        {/* Ruban défilant au téléphone ; `flex-none` : le primitif met les onglets en `flex-1`. */}
        <TabsList
          variant="line"
          className="w-full max-w-full flex-nowrap justify-start overflow-x-auto pb-2 group-data-horizontal/tabs:h-auto sm:w-fit"
        >
          {onglets.map((o) => (
            <TabsTrigger key={o.id} value={o.id} className="group/onglet flex-none text-onglet">
              {t(`onglets.${o.id}`)}
              {o.id === 'equipe' ? compte(equipe.data?.meta?.total) : null}
              {o.id === 'biens' ? compte(biens.data?.meta?.total) : null}
            </TabsTrigger>
          ))}
        </TabsList>

        {/* Panneaux montés à la demande : `<TabsContent>` monte ses enfants même caché. */}
        <TabsContent value="apercu">
          {actif === 'apercu' ? (
            <OngletApercu agency={agency} health={sante.data?.data} chargementSante={sante.isLoading} versHistorique={() => changerDOnglet('historique')} />
          ) : null}
        </TabsContent>
        <TabsContent value="kyc">
          {actif === 'kyc' ? <OngletKyc agencyId={agencyId} dossierId={agency.kyc?.dossier_id} /> : null}
        </TabsContent>
        <TabsContent value="abonnement">
          {actif === 'abonnement' ? <AdminAgencySubscriptionPanel agencyId={agencyId} agencyName={agency.name} /> : null}
        </TabsContent>
        <TabsContent value="equipe">
          {actif === 'equipe' ? (
            <OngletEquipe
              agency={agency}
              membres={equipe.data?.data ?? []}
              total={equipe.data?.meta?.total}
              chargement={equipe.isLoading}
              erreur={equipe.error}
              donnee={equipe.data}
              onRetry={() => void equipe.refetch()}
            />
          ) : null}
        </TabsContent>
        <TabsContent value="biens">
          {actif === 'biens' ? (
            <AgencyPropertiesTab properties={biens.data?.data ?? []} total={biens.data?.meta?.total} agencyId={agencyId} loading={biens.isLoading} />
          ) : null}
        </TabsContent>
        <TabsContent value="argent">{actif === 'argent' ? <OngletArgent agencyId={agencyId} /> : null}</TabsContent>
        <TabsContent value="historique">{actif === 'historique' ? <OngletHistorique agencyId={agencyId} /> : null}</TabsContent>
      </Tabs>
    </div>
  );
}

/** Seul écran de profondeur 2 de la console sans chemin de retour (critique du 2026-08-26). */
/** TCK-1742 (P168.04) — le retour rend la liste quittée : sa requête arrive dans `?liste=`. */
function useRetourAuxAgences(): string {
  const searchParams = useSearchParams();
  return retourALaListe('/super-admin/agencies', searchParams.get('liste'), FILTRES_LISTE_AGENCES);
}

function BackToAgencies() {
  const t = useTranslations('superAdmin.agencyDetail');
  const href = useRetourAuxAgences();
  return (
    <Link
      href={href}
      className="-my-2 inline-flex min-h-10 items-center gap-1 rounded-md text-ui font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <ArrowLeft className="size-3.5 stroke-2" aria-hidden="true" />
      {t('backToList')}
    </Link>
  );
}

/** La pastille KYC de l'en-tête : les tons de la liste des agences (TCK-3083), la phrase préfixée de « KYC ». */
function PastilleKycDeLaFiche({ kyc, court = false }: { readonly kyc?: AdminAgencyKyc; readonly court?: boolean }) {
  const t = useTranslations('superAdmin.ficheAgence.kyc.pastille');
  const fmt = useFormatteurs();
  const [maintenant] = useState(() => Date.now());
  if (!kyc) return null;
  const instant = (v: string | null | undefined) => (v ? new Date(v).getTime() : null);
  const expire = instant(kyc.expires_at);
  const soumis = instant(kyc.submitted_at);
  const date = (v: string) => fmt.date(v, { day: 'numeric', month: 'long', year: 'numeric' });
  let texte: string;
  switch (kyc.state) {
    case 'submitted':
      texte = t('soumis', { jours: soumis === null ? 0 : joursEntre(soumis, maintenant) });
      break;
    case 'expiring':
      texte = expire === null ? t('verifie') : t('expire', { jours: joursEntre(maintenant, expire) });
      break;
    case 'verified':
      // Téléphone (`TelApercu`) : « KYC vérifié · 12 mars 2027 », la forme courte qui tient à côté des gestes.
      texte = kyc.expires_at ? t(court ? 'verifieCourt' : 'verifieJusquAu', { date: date(kyc.expires_at) }) : t('verifie');
      break;
    case 'missing':
    case 'pending':
      texte = t('aCompleter');
      break;
    case 'rejected':
      texte = t('rejete');
      break;
    default:
      texte = t('nonVerifie');
  }
  const ton = TON_DU_KYC[kyc.state] ?? 'neutral';
  return (
    <StatusBadge
      tone={ton}
      label={texte}
      data-testid="kyc-de-la-fiche"
      icon={<span className={cn('inline-block size-1.5 flex-none rounded-full', POINT[ton])} aria-hidden="true" />}
    />
  );
}

/** Les initiales d'une agence, à défaut de logo : « Dakar Immo » → « DI ». */
function initiales(nom: string): string {
  return nom
    .split(/\s+/u)
    .filter(Boolean)
    .slice(0, 2)
    .map((mot) => mot[0]?.toLocaleUpperCase('fr'))
    .join('');
}

export function AgencyDetailHeader({ agency, menu }: { agency: AdminAgencyDetail; menu?: React.ReactNode }) {
  const t = useTranslations('superAdmin.ficheAgence.entete');
  const tStatus = useTranslations('superAdmin.agencyStatus');
  const tDetail = useTranslations('superAdmin.agencyDetail');
  const fmt = useFormatteurs();
  const peut = useAutorisation();
  const status = agency.status ?? 'inactive';
  const ville = agency.address?.city;
  const plan = agency.plan;
  const commission = plan?.fee_pct_effective ? fmt.pourcentage(Number(plan.fee_pct_effective) / 100, { maximumFractionDigits: 2 }) : null;
  const lignePlan = plan
    ? plan.status === 'trialing'
      ? [plan.trial_ends_at ? t('essaiJusquAu', { date: fmt.jourMois(plan.trial_ends_at) }) : t('essai'), commission].filter(Boolean).join(' · ')
      : [plan.label ?? plan.code, commission, plan.current_period_end ? t('renouvellement', { date: fmt.jourMois(plan.current_period_end) }) : null]
          .filter(Boolean)
          .join(' · ')
    : t('sansPlan');
  const admin = agency.primary_admin;
  const ficheAdmin = admin ? `/super-admin/users/${admin.id}` : null;

  return (
    <header className="space-y-3">
      <div className="flex flex-wrap items-start gap-3 sm:flex-nowrap sm:gap-4">
        <div className="flex size-11 flex-none items-center justify-center overflow-hidden rounded-lg bg-primary/10 text-base font-semibold text-primary sm:size-13">
          {agency.logo_url ? (
            // TCK-1814 (P180.03) — par le loader (ADR-0029 §4) : `logo_url` est l'original.
            <Image src={agency.logo_url} alt="" width={52} height={52} sizes="52px" className="size-full object-cover" />
          ) : (
            <span aria-hidden="true">{initiales(agency.name)}</span>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
            <h1 className="text-balance font-display text-2xl font-semibold tracking-[-0.02em] text-foreground">{agency.name}</h1>
            {ville ? <span className="text-corps text-muted-foreground">· {ville}</span> : null}
            <StatusBadge tone={STATUS_TONES[status] ?? 'neutral'} label={tStatus(status)} />
            <PastilleKycDeLaFiche kyc={agency.kyc} />
          </div>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-ui text-muted-foreground">
            <span className="font-medium text-foreground" data-testid="plan-de-l-agence">{lignePlan}</span>
            {/* Non-fuite : la ligne de contact n'existe que si `primary_admin` est SERVI (`platform.users.view`). */}
            {admin ? (
              <span className="contents" data-testid="contact-de-l-admin">
                <span aria-hidden="true">·</span>
                <span>
                  {t('admin')}{' '}
                  {ficheAdmin && lienOuvert(peut, ficheAdmin) ? (
                    <Link href={ficheAdmin} className="font-medium text-primary hover:underline">{admin.full_name}</Link>
                  ) : (
                    <span className="font-medium text-foreground">{admin.full_name}</span>
                  )}
                </span>
                {admin.phone ? <span className="tabular-nums">{admin.phone}</span> : null}
                {admin.email ? <span className="break-all">{admin.email}</span> : null}
              </span>
            ) : null}
          </p>
        </div>
        <div className="flex flex-none items-center gap-2">
          {/* Maquette (`BoutonConsole`) : 32 px, `px-3`, 13 px. */}
          <Link className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'h-[2rem] px-3 text-ui')} href={agency.public_url}>
            {tDetail('publicProfile')}
            <ExternalLink className="size-3.5 stroke-2" aria-hidden="true" />
          </Link>
          {menu}
        </div>
      </div>
      {/* TCK-600 (ADR-0048) — une agence suspendue l'affiche avec son motif et sa date. */}
      {agency.suspension ? (
        <div data-testid="agency-suspension" className="rounded-lg border border-destructive/25 bg-destructive/[0.06] px-3.5 py-2.5 text-sm leading-snug">
          <p className="font-semibold">{t('suspendueDepuis', { date: fmt.jourMois(agency.suspension.suspended_at) })}</p>
          {agency.suspension.reason ? <p className="mt-0.5 text-pretty">{t('motif', { motif: agency.suspension.reason })}</p> : null}
        </div>
      ) : null}
    </header>
  );
}

/**
 * Fidélité TCK-3084 (téléphone, maquette `TelApercu`) — la carte d'identité compacte : monogramme de 44 px, le nom,
 * « Dakar · Pro · 3 % » (ville, plan, commission), les pastilles d'état et de KYC, le menu « ⋯ » ; puis la carte
 * « Admin » (nom, téléphone, e-mail). Le nom et la flèche de retour sont DÉCLARÉS à la barre de la coque
 * (`DeclarerEnTete`), pas dessinés ici. Mêmes gardes que l'en-tête du bureau : la carte « Admin » n'existe que si
 * `primary_admin` est SERVI (`platform.users.view`), et le nom n'est un lien que si la fiche est ouverte au niveau.
 */
function IdentiteDuTelephone({ agency }: { readonly agency: AdminAgencyDetail }) {
  const t = useTranslations('superAdmin.ficheAgence.entete');
  const tStatus = useTranslations('superAdmin.agencyStatus');
  const fmt = useFormatteurs();
  const peut = useAutorisation();
  const status = agency.status ?? 'inactive';
  const plan = agency.plan;
  const commission = plan?.fee_pct_effective ? fmt.pourcentage(Number(plan.fee_pct_effective) / 100, { maximumFractionDigits: 2 }) : null;
  const lePlan = plan ? (plan.status === 'trialing' ? t('essai') : plan.label ?? plan.code) : t('sansPlan');
  const ligne = [agency.address?.city, lePlan, commission].filter(Boolean).join(' · ');
  const admin = agency.primary_admin;
  const ficheAdmin = admin ? `/super-admin/users/${admin.id}` : null;

  return (
    <header className="space-y-4">
      {/* La barre du haut est celle de la coque : « ← Dakar Immo », déclarée avec les gestes (`AgencyModerationActionsMenu`
          `forme="telephone"`). Coque gelée (2026-12-04, ADR-0142) — la barre porte le nom dans un `span` : le `<h1>` de la
          page est ici, lu et non vu. */}
      <h1 className="sr-only">{agency.name}</h1>
      <div className="flex items-start gap-3" data-testid="identite-telephone">
        <div className="flex size-11 flex-none items-center justify-center overflow-hidden rounded-lg bg-primary/10 text-base font-semibold text-primary">
          {agency.logo_url ? (
            <Image src={agency.logo_url} alt="" width={44} height={44} sizes="44px" className="size-full object-cover" />
          ) : (
            <span aria-hidden="true">{initiales(agency.name)}</span>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-corps" data-testid="ligne-de-l-agence">{ligne}</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            <StatusBadge tone={STATUS_TONES[status] ?? 'neutral'} label={tStatus(status)} />
            <PastilleKycDeLaFiche kyc={agency.kyc} court />
          </div>
        </div>
      </div>
      {admin ? (
        <div className="rounded-xl border border-border bg-card px-3.5 py-3 text-onglet" data-testid="contact-de-l-admin">
          <p className="text-muted-foreground">{t('adminCarte')}</p>
          {ficheAdmin && lienOuvert(peut, ficheAdmin) ? (
            <Link href={ficheAdmin} className="block font-semibold text-primary hover:underline">{admin.full_name}</Link>
          ) : (
            <p className="font-semibold text-foreground">{admin.full_name}</p>
          )}
          {admin.phone ? <p className="tabular-nums">{admin.phone}</p> : null}
          {admin.email ? <p className="truncate">{admin.email}</p> : null}
        </div>
      ) : null}
      {agency.suspension ? (
        <div data-testid="agency-suspension" className="rounded-lg border border-destructive/25 bg-destructive/[0.06] px-3.5 py-2.5 text-sm leading-snug">
          <p className="font-semibold">{t('suspendueDepuis', { date: fmt.jourMois(agency.suspension.suspended_at) })}</p>
          {agency.suspension.reason ? <p className="mt-0.5 text-pretty">{t('motif', { motif: agency.suspension.reason })}</p> : null}
        </div>
      ) : null}
    </header>
  );
}

/**
 * La bande « À décider » : une ligne par élément de `pending_decisions` (déjà filtré par geste par l'API), et le geste
 * qui y répond — rendu seulement si la page visée est ouverte au niveau. Absente quand rien n'attend.
 */
function BandeADecider({ decisions }: { readonly decisions: readonly AdminAgencyDecision[] }) {
  const t = useTranslations('superAdmin.ficheAgence.aDecider');
  const peut = useAutorisation();
  const [maintenant] = useState(() => Date.now());
  if (decisions.length === 0) return null;
  const jours = (iso: string | null, versLeFutur = false) => {
    if (!iso) return 0;
    const instant = new Date(iso).getTime();
    return versLeFutur ? joursEntre(maintenant, instant) : joursEntre(instant, maintenant);
  };
  const ligne = (d: AdminAgencyDecision) => {
    switch (d.kind) {
      case 'kyc_submitted':
        return { phrase: t('kycSoumis', { jours: jours(d.since) }), verbe: t('examiner'), href: `/super-admin/kyc?dossier=${d.target.id}` };
      case 'kyc_expiring':
        return { phrase: t('kycExpire', { jours: jours(d.due_at, true) }), verbe: t('voirDossier'), href: `/super-admin/kyc?dossier=${d.target.id}` };
      case 'upgrade_pending':
        return { phrase: t('passage', { jours: jours(d.since) }), verbe: t('ouvrirDemande'), href: `/super-admin/agency-upgrade-requests/${d.target.id}` };
    }
  };
  return (
    <div className="space-y-2" data-testid="bande-a-decider">
      {decisions.map((d) => {
        const { phrase, verbe, href } = ligne(d);
        return (
          <div
            key={`${d.kind}-${d.target.id}`}
            className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-warning/35 bg-warning/[0.09] py-2.5 pl-4 pr-2.5"
          >
            <span className="inline-flex h-[1.375rem] flex-none items-center rounded-full bg-warning px-2 text-legende font-semibold uppercase tracking-[0.05em] text-foreground">
              {t('etiquette')}
            </span>
            <p className="min-w-0 flex-1 font-semibold leading-snug">{phrase}</p>
            {lienOuvert(peut, href) ? (
              <Link href={href} className={cn(buttonVariants({ size: 'sm' }), 'h-[2rem] flex-none px-3 text-ui')}>
                {verbe}
                <ArrowRight className="size-3.5 stroke-2" aria-hidden="true" />
              </Link>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

/**
 * Le menu « ⋯ » des gestes graves (`super_admin`, chacun filtré par SON geste) : suspendre ou lever (phrase et motif,
 * TCK-600), changer de plan et clore l'abonnement (récapitulatif puis second facteur, TCK-3070) — ces deux derniers
 * absents au téléphone. Aucun geste lisible : pas de bouton du tout.
 */
export function AgencyModerationActionsMenu({ agency, forme }: { agency: AdminAgencyDetail; readonly forme?: 'telephone' }) {
  const t = useTranslations('superAdmin.agencyDetail');
  const retour = useRetourAuxAgences();
  const tMenu = useTranslations('superAdmin.ficheAgence.menu');
  const [pending, setPending] = useState<Action | null>(null);
  const [abonnement, setAbonnement] = useState<'plan' | 'clore' | null>(null);
  const [nommer, setNommer] = useState(false);
  const queryClient = useQueryClient();
  const peut = useAutorisation();
  const gestesDAbonnement = useGestesDAbonnementRendus();
  const mutation = useMutation({
    mutationFn: ({ action, reason }: { action: Action; reason: string }) => postAgencyAction(agency.id, action, reason || undefined),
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
  const transitions = transitionsDeModeration(agency).filter((action) => peut(GESTE_DE_TRANSITION[action]));
  const telephone = forme === 'telephone';
  // TCK-3738 — la clé n'est servie qu'au `super_admin` ; l'agence se rouvre d'abord.
  const sansAdministrateur = agency.without_administrator === true && agency.status === 'active' && peut('super_admin');
  if (!telephone && transitions.length === 0 && !sansAdministrateur && !gestesDAbonnement) return null;

  const element = 'flex-col items-start gap-0.5 py-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring';
  // Coque gelée (2026-12-04, TCK-3084) — au téléphone, les mêmes gestes en LIGNES, déclarées à la barre de la coque :
  // « ⋯ » les ouvre dans sa feuille du bas (puis « Menu de la console »), un geste choisi la ferme et ouvre ici son
  // dialogue. « Profil public », absent de la maquette, y est gardé : seule sortie vers la vitrine de l'agence.
  const ligne = 'flex min-h-11 w-full flex-col items-start justify-center gap-0.5 rounded-lg px-2 py-2 text-left text-corps hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring';
  const lignesDuTelephone = (
    <>
      {transitions.map((action) => (
        <button key={action} type="button" className={ligne} onClick={() => setPending(action)} data-geste={action}>
          <span className="font-medium">{tMenu(`${action}`)}</span>
          <span className="text-ui text-muted-foreground">{tMenu(`${action}Aide`)}</span>
        </button>
      ))}
      {sansAdministrateur ? (
        <button type="button" className={ligne} onClick={() => setNommer(true)}>
          <span className="font-medium">{tMenu('nommer')}</span>
          <span className="text-ui text-muted-foreground">{tMenu('nommerAide')}</span>
        </button>
      ) : null}
      {gestesDAbonnement ? (
        <>
          <button type="button" className={ligne} onClick={() => setAbonnement('plan')}>
            <span className="font-medium">{tMenu('changerPlan')}</span>
          </button>
          <button type="button" className={ligne} onClick={() => setAbonnement('clore')}>
            <span className="font-medium text-destructive">{tMenu('clore')}</span>
            <span className="text-ui text-muted-foreground">{tMenu('cloreAide')}</span>
          </button>
        </>
      ) : null}
      <Link href={agency.public_url} className={cn(ligne, 'flex-row items-center justify-start gap-3')}>
        <ExternalLink className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.6} aria-hidden="true" />
        {t('publicProfile')}
      </Link>
    </>
  );
  return (
    <>
      {telephone ? (
        <DeclarerEnTete forme="detail" titre={agency.name} repli={retour} actions={lignesDuTelephone} />
      ) : (
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={tMenu('aria')}
          className={cn(buttonVariants({ variant: 'outline', size: 'icon-sm' }), 'size-[2rem]')}
          data-testid="menu-de-l-agence"
        >
          <MoreHorizontal className="size-4 stroke-2" aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-72">
          {transitions.map((action) => (
            <DropdownMenuItem key={action} className={element} onClick={() => setPending(action)}>
              <span className="font-medium">{tMenu(`${action}`)}</span>
              <span className="text-detail text-muted-foreground">{tMenu(`${action}Aide`)}</span>
            </DropdownMenuItem>
          ))}
          {sansAdministrateur ? (
            <DropdownMenuItem className={element} onClick={() => setNommer(true)}>
              <span className="font-medium">{tMenu('nommer')}</span>
              <span className="text-detail text-muted-foreground">{tMenu('nommerAide')}</span>
            </DropdownMenuItem>
          ) : null}
          {gestesDAbonnement ? (
            <>
              <DropdownMenuItem className={element} onClick={() => setAbonnement('plan')}>
                <span className="font-medium">{tMenu('changerPlan')}</span>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem className={element} onClick={() => setAbonnement('clore')}>
                <span className="font-medium text-destructive">{tMenu('clore')}</span>
                <span className="text-detail text-muted-foreground">{tMenu('cloreAide')}</span>
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      )}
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
          reason={pending && AVEC_MOTIF.has(pending) ? { label: t(pending === 'reopen' ? 'reasonLabelInterne' : 'reasonLabel') } : undefined}
          error={mutation.error}
          onConfirm={(reason) => pending && mutation.mutate({ action: pending, reason })}
        />
      ) : null}
      {nommer ? <NommerUnAdministrateur agencyId={agency.id} surFermeture={() => setNommer(false)} /> : null}
      {gestesDAbonnement ? (
        <>
          <DialogueChangerDePlan agencyId={agency.id} agencyName={agency.name} ouvert={abonnement === 'plan'} surChangementOuvert={(o) => setAbonnement(o ? 'plan' : null)} />
          <DialogueClore agencyId={agency.id} agencyName={agency.name} ouvert={abonnement === 'clore'} surChangementOuvert={(o) => setAbonnement(o ? 'clore' : null)} />
        </>
      ) : null}
    </>
  );
}

/**
 * TCK-2007 (P171.04) — l'aperçu des biens : 8 biens, le total que l'API rend et « Voir tout » vers la liste de la
 * console filtrée sur l'agence — rendu seulement si la page visée est ouverte au niveau (TCK-3082).
 */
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
  const tDetail = useTranslations('superAdmin.agencyDetail');
  // TCK-351 — le statut par le dictionnaire du front : l'API n'émet plus `status_label`.
  const tStatut = useTranslations(ESPACES_DES_LIBELLES_DE_BIEN.status);
  const fmt = useFormatteurs();
  const peut = useAutorisation();
  const href = `/super-admin/properties?${new URLSearchParams({ 'filter[agency_id]': String(agencyId) }).toString()}`;
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle>
          {t('title')}
          {typeof total === 'number' ? <span className="ml-2 text-sm font-normal tabular-nums text-muted-foreground">{total}</span> : null}
        </CardTitle>
        {lienOuvert(peut, href) ? (
          <Link href={href} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
            {tDetail('seeAll')}
          </Link>
        ) : null}
      </CardHeader>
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
