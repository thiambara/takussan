'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { ArrowRight, Check, UserPlus, X } from 'lucide-react';

import { EtatDeLecture } from '@/components/admin/super/briques/PageDeConsole';
import { useAutorisation } from '@/components/admin/super/briques/Geste';
import { KycDossierTimeline } from '@/components/kyc/kyc-components';
import { Button, buttonVariants } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  fetchAdminAgencyHistory,
  fetchAdminAgencyKyc,
  fetchAdminAgencyMoney,
  fetchAdminAgencyRecentHistory,
} from '@/lib/queries/super-admin';
import { useMatchesMedia } from '@/hooks/useMatchesMedia';
import { direLeChiffre, montantsLus } from '@/lib/format/par-devise';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { gesteDeLaRoute, type Autorisation } from '@/lib/navigation/inventaire-console';
import { REQUETE_SOUS_MD } from '@/lib/seuils-d-ecran';
import { DUREE_URL_SIGNEE_KYC_MS, rafraichirAvantExpiration } from '@/lib/url-signee';
import { cn } from '@/lib/utils';
import type {
  AdminAgencyDetail,
  AdminAgencyHealth,
  AdminAgencyHistoryEvent,
  AdminAgencyTeamMember,
} from '@/types/super-admin';

/**
 * TCK-3084 (audit 09, chantier E ; décisions 1a et 2a) — les onglets de la fiche d'agence : Aperçu (pour tous), KYC en
 * lecture (un seul bouton vers la file), Équipe en table, Argent et Historique. Chaque onglet n'est monté — et sa
 * requête ne part — que lorsqu'il est l'onglet courant ET que le niveau le lit (`agency-detail.tsx`).
 */

/** « Le geste avant le lien » : un lien n'est rendu que si la page visée est ouverte au niveau (inventaire). */
export function lienOuvert(peut: Autorisation, href: string): boolean {
  const geste = gesteDeLaRoute(href);
  return geste !== null && peut(geste);
}

/** Une boîte titrée de la fiche (« Derniers événements », « Identité »). */
function Boite({ titre, action, children, className }: { readonly titre: ReactNode; readonly action?: ReactNode; readonly children: ReactNode; readonly className?: string }) {
  return (
    <section className={cn('min-w-0 rounded-xl border border-border bg-card', className)}>
      <div className="flex h-[3rem] items-center gap-2 border-b border-border px-4">
        <h2 className="min-w-0 flex-1 truncate text-corps leading-normal font-semibold">{titre}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function Chiffre({ libelle, valeur, chargement }: { readonly libelle: string; readonly valeur: ReactNode; readonly chargement: boolean }) {
  return (
    // Fidélité TCK-3084 (téléphone, `TelApercu`) : carte de 13 × 11 px, libellé 12 en graisse normale, chiffre 17/600.
    <div className="min-w-0 rounded-xl border border-border bg-card px-4 py-3 max-md:px-3 max-md:py-2.5">
      <p className="truncate text-detail font-medium text-muted-foreground max-md:font-normal max-md:leading-normal">{libelle}</p>
      {chargement ? (
        <Skeleton className="mt-1.5 h-6 w-20" />
      ) : (
        <p className="mt-1 truncate font-display text-affiche-22 font-semibold leading-tight tracking-titre tabular-nums max-md:mt-0.5 max-md:text-titre-court max-md:leading-normal max-md:tracking-normal">
          {valeur}
        </p>
      )}
    </div>
  );
}

/* ──────────────────────────────────────────── Aperçu ──────────────────────────────────────────── */

export function OngletApercu({
  agency,
  health,
  chargementSante,
  versHistorique,
}: {
  readonly agency: AdminAgencyDetail;
  readonly health?: AdminAgencyHealth;
  readonly chargementSante: boolean;
  readonly versHistorique: () => void;
}) {
  const t = useTranslations('superAdmin.ficheAgence.apercu');
  const fmt = useFormatteurs();
  // Fidélité TCK-3084 — au téléphone (`TelApercu`), « Derniers événements » est un libellé en capitales au-dessus
  // d'une carte liste de trois lignes (l'événement, puis sa date) ; « Tout l'historique » est l'onglet Historique.
  const telephone = useMatchesMedia(REQUETE_SOUS_MD);
  const derniers = useQuery({
    queryKey: ['super-admin', 'agency', agency.id, 'history', 'recent'],
    queryFn: () => fetchAdminAgencyRecentHistory(agency.id),
  });
  const tuiles = [
    { libelle: t('biensActifs'), valeur: health?.active_properties },
    { libelle: t('enModeration'), valeur: health?.properties_in_moderation },
    { libelle: t('transactions30j'), valeur: health?.transactions_30d },
    { libelle: t('revenu30j'), valeur: health ? direLeChiffre(health.revenue_30d, montantsLus(health, 'revenue_30d'), fmt.montant) : undefined },
    { libelle: t('dernierPaiement'), valeur: fmt.date(health?.last_platform_payment_at) },
    { libelle: t('plaintesOuvertes'), valeur: health?.open_complaints },
  ];
  return (
    <div className="space-y-5">
      {/* Trois colonnes au plus : à six, la tuile du revenu se cassait même à 1366 (TCK-505). */}
      <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-3" data-testid="sante-de-l-agence">
        {tuiles.map((c) => (
          <Chiffre key={c.libelle} libelle={c.libelle} valeur={c.valeur ?? 0} chargement={chargementSante} />
        ))}
      </div>
      {telephone ? (
        <section data-testid="derniers-evenements-telephone">
          <h2 className="mb-1.5 text-detail leading-normal font-semibold uppercase tracking-[0.06em] text-muted-foreground">{t('derniersEvenements')}</h2>
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <EtatDeLecture
              chargement={derniers.isLoading}
              erreur={derniers.error}
              donnee={derniers.data}
              onRetry={() => void derniers.refetch()}
              lignesDeSquelette={3}
              classeDeLigne="mx-3.5 my-2.5 h-10"
              vide={(derniers.data?.data ?? []).length === 0}
              etatVide={<p className="px-3.5 py-3 text-ui text-muted-foreground">{t('aucunEvenement')}</p>}
            >
              <ul className="divide-y divide-border">
                {(derniers.data?.data ?? []).slice(0, 3).map((e, i) => (
                  <LigneDEvenement key={`${e.event}-${e.at}-${i}`} evenement={e} empilee />
                ))}
              </ul>
            </EtatDeLecture>
          </div>
        </section>
      ) : null}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        {telephone ? null : (
        <Boite
          titre={t('derniersEvenements')}
          action={
            <button type="button" onClick={versHistorique} className="text-ui leading-normal font-medium text-primary hover:underline">
              {t('toutLHistorique')}
            </button>
          }
        >
          <EtatDeLecture
            chargement={derniers.isLoading}
            erreur={derniers.error}
            donnee={derniers.data}
            onRetry={() => void derniers.refetch()}
            lignesDeSquelette={3}
            classeDeLigne="mx-4 my-2 h-8"
            vide={(derniers.data?.data ?? []).length === 0}
            etatVide={<p className="px-4 py-3 text-sm text-muted-foreground">{t('aucunEvenement')}</p>}
          >
            <ul className="divide-y divide-border">
              {(derniers.data?.data ?? []).map((e, i) => (
                <LigneDEvenement key={`${e.event}-${e.at}-${i}`} evenement={e} />
              ))}
            </ul>
          </EtatDeLecture>
        </Boite>
        )}
        <Identite agency={agency} />
      </div>
    </div>
  );
}

/** Raison sociale, RCCM, NINEA masqué — en clair, sur demande, au seul niveau à qui l'API le sert. */
function Identite({ agency }: { readonly agency: AdminAgencyDetail }) {
  const t = useTranslations('superAdmin.ficheAgence.identite');
  const fmt = useFormatteurs();
  const [enClair, setEnClair] = useState(false);
  const legal = agency.legal;
  // Non-fuite : le NINEA en clair n'est rendu que s'il est SERVI (clé présente, `super_admin`).
  const ninea = legal?.ninea ?? null;
  const lignes: [string, ReactNode][] = [
    [t('raisonSociale'), legal?.legal_name || '—'],
    [t('rccm'), legal?.rccm || '—'],
    [
      t('ninea'),
      legal?.ninea_masked ? (
        <span className="inline-flex flex-wrap items-center gap-x-2">
          <span>{enClair && ninea ? ninea : legal.ninea_masked}</span>
          {ninea && !enClair ? (
            <button type="button" className="text-ui font-medium text-primary hover:underline" onClick={() => setEnClair(true)}>
              {t('afficher')}
            </button>
          ) : null}
        </span>
      ) : (
        '—'
      ),
    ],
    [t('inscrite'), fmt.date(agency.created_at)],
  ];
  return (
    <Boite titre={t('titre')}>
      <dl className="space-y-2 px-4 py-3 text-ui leading-normal">
        {lignes.map(([l, v]) => (
          <div key={l} className="flex gap-3">
            <dt className="w-[6.5rem] flex-none text-muted-foreground">{l}</dt>
            <dd className="min-w-0 flex-1 break-words tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
    </Boite>
  );
}

/** Une ligne de la frise : la date, l'événement (son auteur s'il est servi), son détail. */
function LigneDEvenement({ evenement, empilee = false }: { readonly evenement: AdminAgencyHistoryEvent; readonly empilee?: boolean }) {
  const t = useTranslations('superAdmin.ficheAgence.evenements');
  const fmt = useFormatteurs();
  const libelle = t.has(`types.${evenement.event}`) ? t(`types.${evenement.event}`) : t('types.autre');
  const auteur = evenement.causer?.name;
  const detail = evenement.detail?.reason
    ? t('motif', { motif: evenement.detail.reason })
    : evenement.detail?.expires_at
      ? t('echeance', { date: fmt.date(evenement.detail.expires_at) })
      : null;
  if (empilee) {
    // Téléphone (`TelApercu`) : l'événement à 14/500, puis la date (et le détail) à 13, sur une ligne de 60 px.
    return (
      <li className="px-3.5 py-2.5">
        <p className="truncate text-onglet font-medium leading-snug">{auteur ? t('parAuteur', { evenement: libelle, auteur }) : libelle}</p>
        <p className="truncate text-ui text-muted-foreground tabular-nums">{[fmt.jourMois(evenement.at), detail].filter(Boolean).join(' · ')}</p>
      </li>
    );
  }
  return (
    <li className="flex gap-4 px-4 py-2.5 text-ui leading-normal">
      <span className="w-[3.5rem] flex-none tabular-nums text-muted-foreground">{fmt.jourMois(evenement.at)}</span>
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{auteur ? t('parAuteur', { evenement: libelle, auteur }) : libelle}</span>
        {detail ? <span className="block text-pretty text-muted-foreground">{detail}</span> : null}
      </span>
    </li>
  );
}

/* ──────────────────────────────────────────── KYC (lecture) ──────────────────────────────────────────── */

/**
 * Décision 1a — la fiche ne décide plus le KYC : la frise du dossier en lecture, et UN bouton vers la file, où se
 * trouve la seule forme de décision (TCK-3085).
 */
export function OngletKyc({ agencyId, dossierId }: { readonly agencyId: number; readonly dossierId?: number | null }) {
  const t = useTranslations('superAdmin.ficheAgence.kyc');
  const peut = useAutorisation();
  const kyc = useQuery({
    queryKey: ['super-admin', 'agency', agencyId, 'kyc'],
    queryFn: () => fetchAdminAgencyKyc(agencyId),
    // TCK-1024 — la réponse porte des `signed_url` de 15 min.
    ...rafraichirAvantExpiration(DUREE_URL_SIGNEE_KYC_MS),
  });
  const id = kyc.data?.data?.id ?? dossierId ?? null;
  const href = id ? `/super-admin/kyc?dossier=${id}` : '/super-admin/kyc';
  return (
    <EtatDeLecture
      chargement={kyc.isLoading}
      erreur={kyc.error}
      donnee={kyc.data}
      onRetry={() => void kyc.refetch()}
      lignesDeSquelette={1}
      classeDeLigne="h-56 rounded-xl"
      vide={!kyc.data?.data}
      etatVide={<p className="text-sm text-muted-foreground">{t('aucunDossier')}</p>}
    >
      <div className="space-y-3">
        {kyc.data?.data ? <KycDossierTimeline dossier={kyc.data.data} /> : null}
        {lienOuvert(peut, href) ? (
          <Link href={href} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
            {t('examiner')}
            <ArrowRight className="size-4 stroke-2" aria-hidden="true" />
          </Link>
        ) : null}
      </div>
    </EtatDeLecture>
  );
}

/* ──────────────────────────────────────────── Équipe ──────────────────────────────────────────── */

const ROLES_D_AGENCE = ['agency_admin', 'agent', 'owner'] as const;

export function OngletEquipe({
  agency,
  membres,
  total,
  chargement,
  erreur,
  donnee,
  onRetry,
}: {
  readonly agency: AdminAgencyDetail;
  readonly membres: readonly AdminAgencyTeamMember[];
  readonly total?: number;
  readonly chargement: boolean;
  readonly erreur: unknown;
  readonly donnee: unknown;
  readonly onRetry: () => void;
}) {
  const t = useTranslations('superAdmin.ficheAgence.equipe');
  const fmt = useFormatteurs();
  const peut = useAutorisation();
  const versLaListe = `/super-admin/users?${new URLSearchParams({ agency: String(agency.id) }).toString()}`;
  const fiches = lienOuvert(peut, '/super-admin/users/1');
  const role = (m: AdminAgencyTeamMember) => {
    const r = ROLES_D_AGENCE.find((cle) => m.roles.includes(cle));
    return r ? t(`roles.${r}`) : '—';
  };
  const sansAgent = membres.length > 0 && !membres.some((m) => m.roles.includes('agent'));
  const admin = agency.primary_admin?.full_name ?? membres.find((m) => m.roles.includes('agency_admin'))?.full_name ?? '';
  return (
    <EtatDeLecture
      chargement={chargement}
      erreur={erreur}
      donnee={donnee}
      onRetry={onRetry}
      lignesDeSquelette={4}
      vide={membres.length === 0}
      etatVide={<p className="text-sm text-muted-foreground">{t('vide')}</p>}
    >
      <div className="space-y-3">
        {typeof total === 'number' ? (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted-foreground">{t('compte', { total, affiches: membres.length })}</span>
            {lienOuvert(peut, versLaListe) && total > membres.length ? (
              <Link href={versLaListe} className="ml-auto font-medium text-primary hover:underline">
                {t('voirTous', { total })}
              </Link>
            ) : null}
          </div>
        ) : null}
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          {/* Maquette (`Table`) : en-têtes de 11 px en capitales sur 36 px, lignes de 40 px, 13 px. */}
          <table className="w-full min-w-[40rem] text-ui [&_td]:px-3 [&_td:first-child]:pl-4 [&_td:last-child]:pr-4 [&_th]:px-3 [&_th:first-child]:pl-4 [&_th:last-child]:pr-4">
            <thead>
              <tr className="h-[2.25rem] border-b border-border text-left text-legende font-semibold tracking-[0.05em] text-muted-foreground uppercase">
                <th scope="col" className="w-[30%] font-semibold">{t('colonnes.nom')}</th>
                <th scope="col" className="w-[18%] font-semibold">{t('colonnes.role')}</th>
                <th scope="col" className="w-[22%] font-semibold">{t('colonnes.connexion')}</th>
                <th scope="col" className="w-[30%] font-semibold">{t('colonnes.deuxFacteurs')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {membres.map((m) => (
                <tr key={m.id} className="h-[2.5rem]">
                  <td className="py-1.5">
                    {fiches ? (
                      <Link href={`/super-admin/users/${m.id}`} className="font-medium text-primary hover:underline">
                        {m.full_name || m.email}
                      </Link>
                    ) : (
                      <span className="font-medium">{m.full_name || m.email}</span>
                    )}
                  </td>
                  <td className="py-1.5">{role(m)}</td>
                  <td className="py-1.5 tabular-nums text-muted-foreground">{m.last_login_at ? fmt.jourMois(m.last_login_at) : t('jamais')}</td>
                  <td className="py-1.5">
                    {m.two_factor_enabled ? (
                      <span className="inline-flex items-center gap-1 text-success">
                        <Check className="size-3.5 stroke-2" aria-hidden="true" />
                        {t('active')}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-warning">
                        <X className="size-3.5 stroke-2" aria-hidden="true" />
                        {t('nonConfiguree')}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {sansAgent ? (
          <div className="flex flex-col items-center rounded-xl border border-dashed border-border px-6 py-10 text-center">
            <UserPlus className="size-6 text-muted-foreground" strokeWidth={1.6} aria-hidden="true" />
            <p className="mt-3 text-corps font-semibold">{t('aucunAgent')}</p>
            <p className="mt-1 max-w-md text-pretty text-ui text-muted-foreground">{t('aucunAgentAide', { admin })}</p>
          </div>
        ) : fiches ? (
          <p className="text-detail text-muted-foreground">{t('aide')}</p>
        ) : null}
      </div>
    </EtatDeLecture>
  );
}

/* ──────────────────────────────────────────── Argent ──────────────────────────────────────────── */

export function OngletArgent({ agencyId }: { readonly agencyId: number }) {
  const t = useTranslations('superAdmin.ficheAgence.argent');
  const fmt = useFormatteurs();
  const peut = useAutorisation();
  const argent = useQuery({ queryKey: ['super-admin', 'agency', agencyId, 'money'], queryFn: () => fetchAdminAgencyMoney(agencyId) });
  const m = argent.data?.data;
  // TCK-3246 (P268.09) — dans la devise de l'agence, chaque autre devise à la suite.
  const montant = <K extends string>(bloc: Readonly<Record<K, string | number>>, cle: K) =>
    direLeChiffre(Number(bloc[cle]), montantsLus({ ...bloc, currency: m?.currency }, cle), fmt.montant);
  const liens = [
    { href: '/super-admin/payments', libelle: t('liens.paiements') },
    { href: '/super-admin/payouts', libelle: t('liens.reversements') },
    { href: `/super-admin/credits/${agencyId}`, libelle: t('liens.credits') },
    { href: `/super-admin/integrations?agence=${agencyId}`, libelle: t('liens.integrations') },
  ].filter((l) => lienOuvert(peut, l.href));
  return (
    <EtatDeLecture chargement={argent.isLoading} erreur={argent.error} donnee={argent.data} onRetry={() => void argent.refetch()} lignesDeSquelette={1} classeDeLigne="h-24 rounded-xl">
      {m ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
            <Chiffre libelle={t('paiements30j', { count: m.payments_30d.count })} valeur={montant(m.payments_30d, 'amount')} chargement={false} />
            <Chiffre libelle={t('reversementsEnAttente')} valeur={montant(m.payouts, 'pending_amount')} chargement={false} />
            <Chiffre libelle={t('dernierReversement')} valeur={fmt.date(m.payouts.last_paid_at)} chargement={false} />
            <Chiffre libelle={t('credits')} valeur={fmt.nombre(m.credits_balance)} chargement={false} />
          </div>
          <p className="text-sm text-muted-foreground">{t('misesEnAvant', { count: m.active_boosts })}</p>
          {liens.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {liens.map((l) => (
                <Link key={l.href} href={l.href} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
                  {l.libelle}
                </Link>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </EtatDeLecture>
  );
}

/* ──────────────────────────────────────────── Historique ──────────────────────────────────────────── */

export function OngletHistorique({ agencyId }: { readonly agencyId: number }) {
  const t = useTranslations('superAdmin.ficheAgence.historique');
  const [page, setPage] = useState(1);
  const frise = useQuery({
    queryKey: ['super-admin', 'agency', agencyId, 'history', page],
    queryFn: () => fetchAdminAgencyHistory(agencyId, { page }),
  });
  const meta = frise.data?.meta;
  return (
    <EtatDeLecture
      chargement={frise.isLoading}
      erreur={frise.error}
      donnee={frise.data}
      onRetry={() => void frise.refetch()}
      lignesDeSquelette={5}
      vide={(frise.data?.data ?? []).length === 0}
      etatVide={<p className="text-sm text-muted-foreground">{t('vide')}</p>}
    >
      <div className="space-y-3">
        <ul className="divide-y divide-border rounded-xl border border-border bg-card">
          {(frise.data?.data ?? []).map((e, i) => (
            <LigneDEvenement key={`${e.event}-${e.at}-${i}`} evenement={e} />
          ))}
        </ul>
        {meta && meta.last_page > 1 ? (
          <div className="flex items-center justify-between gap-2 text-sm">
            <span className="tabular-nums text-muted-foreground">{t('page', { page: meta.current_page, pages: meta.last_page })}</span>
            <div className="flex gap-2">
              <Button type="button" variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                {t('precedente')}
              </Button>
              <Button type="button" variant="outline" size="sm" disabled={page >= meta.last_page} onClick={() => setPage((p) => p + 1)}>
                {t('suivante')}
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </EtatDeLecture>
  );
}
