'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { CloudOff, Copy, Megaphone, Pause, Pencil, Play, Plus, RotateCw } from 'lucide-react';

import { Geste, PageDeConsole } from '@/components/admin/super/briques';
import { PointDeSeverite } from '@/components/announcements/GlobalAnnouncementBanner';
import { StatusBadge } from '@/components/console';
import { DataTable, type DataTableColumn } from '@/components/console/DataTable';
import { Pagination } from '@/components/console/Pagination';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { useFormatteurs, VALEUR_ABSENTE } from '@/lib/format/useFormatteurs';
import { natureDeLErreurDeConsole } from '@/lib/nature-de-l-erreur';
import { GESTE_SUPER_ADMIN } from '@/lib/navigation/inventaire-console';
import { deactivateAdminAnnouncement, fetchAdminAnnouncements, resumeAdminAnnouncement } from '@/lib/queries/super-admin';
import { cn } from '@/lib/utils';
import type { Announcement } from '@/types/super-admin';

import { ComposeurDAnnonce, type OuvertureDuComposeur } from './annonces/ComposeurDAnnonce';
import { TONS_DES_ETATS } from './annonces/formulaire';
import { useResumeDuPublic } from './annonces/public';

/**
 * TCK-3055 (audit 11 § 7, chantiers C et F ; maquette `console-annonces` a) — **Console › Annonces** : la table pleine
 * largeur (État depuis `state`, Public, Période, Fermée par, Modifier · Dupliquer · Arrêter / Relancer), et le
 * composeur en tiroir (`annonces/ComposeurDAnnonce`).
 *
 *  · **panne ≠ vide** : une lecture en échec dit qu'un bandeau est peut-être en diffusion ; jamais « Aucune annonce »,
 *    et ni « Nouvelle annonce » ni le composeur à côté d'une panne ou d'un refus ;
 *  · **le geste avant le lien** : la page est gardée au serveur (`garderPageDeConsole`) ; chaque action passe par
 *    `<Geste geste="super_admin">` ;
 *  · 30 annonces par page (TCK-1751), sous `['super-admin', 'announcements']`, que toute écriture invalide — le point
 *    « en diffusion » de la colonne compris.
 */

const PAR_PAGE = 30;
const CLE_DES_ANNONCES = ['super-admin', 'announcements'] as const;

/** Clé du composeur : une ouverture neuve repart d'un formulaire neuf. */
type Composeur = OuvertureDuComposeur & { readonly cle: number };

export function AnnouncementsConsole() {
  const t = useTranslations('superAdmin.announcements');
  const tPage = useTranslations('superAdmin.pages.announcements');
  const fmt = useFormatteurs();
  const resumeDuPublic = useResumeDuPublic();
  const [page, setPage] = useState(1);
  const [composeur, setComposeur] = useState<Composeur | null>(null);

  const query = useQuery({
    queryKey: [...CLE_DES_ANNONCES, page],
    queryFn: () => fetchAdminAnnouncements({ page, perPage: PAR_PAGE }),
    staleTime: 30_000,
  });

  const ouvrir = (ouverture: OuvertureDuComposeur) => setComposeur({ ...ouverture, cle: Date.now() });
  const erreur = query.error;
  const reservee = erreur !== null && natureDeLErreurDeConsole(erreur) === 'reservee';
  const lisible = !query.isPending && erreur === null;
  const annonces = query.data?.data ?? [];

  const periode = (a: Announcement): string => {
    if (a.state === 'stopped' && a.stopped_at) {
      return t('periode.arretee', { date: `${fmt.jourMois(a.stopped_at)} ${fmt.heure(a.stopped_at)}` });
    }
    if (a.state === 'draft') return VALEUR_ABSENTE;
    return a.ends_at
      ? t('periode.du', { debut: fmt.jourMois(a.starts_at), fin: fmt.jourMois(a.ends_at) })
      : t('periode.depuis', { debut: fmt.jourMois(a.starts_at) });
  };

  const fermeePar = (a: Announcement) => (a.dismissals_count ? t('fermeePar', { count: a.dismissals_count }) : VALEUR_ABSENTE);

  const columns: DataTableColumn<Announcement>[] = [
    {
      id: 'titre',
      header: t('colonnes.titre'),
      className: 'min-w-0 max-w-0 w-full',
      cell: (a) => (
        <span className="flex min-w-0 items-center gap-2">
          <PointDeSeverite severity={a.severity} />
          <span className="sr-only">{t(`severities.${a.severity}`)}</span>
          <span className="truncate font-medium">{a.title.fr}</span>
        </span>
      ),
    },
    { id: 'etat', header: t('colonnes.etat'), className: 'w-[6.5rem] whitespace-nowrap', cell: (a) => <EtatDeLAnnonce annonce={a} /> },
    {
      id: 'public',
      header: t('colonnes.public'),
      className: 'w-[12.5rem] text-encre-douce',
      cell: (a) => {
        const resume = resumeDuPublic(a.segment);
        return <span className="block max-w-[12.5rem] truncate" title={resume}>{resume}</span>;
      },
    },
    {
      id: 'periode',
      header: t('colonnes.periode'),
      className: 'w-[9.5rem] whitespace-nowrap tabular-nums text-muted-foreground',
      cell: periode,
    },
    {
      id: 'fermee',
      header: t('colonnes.fermeePar'),
      className: 'w-[7.5rem] whitespace-nowrap tabular-nums text-muted-foreground',
      cell: fermeePar,
    },
    {
      id: 'actions',
      header: t('colonnes.actions'),
      headerSrOnly: true,
      align: 'end',
      className: 'w-[12.5rem]',
      cell: (a) => <ActionsDeLAnnonce annonce={a} surModifier={() => ouvrir({ mode: 'modifier', annonce: a })} surDupliquer={() => ouvrir({ mode: 'dupliquer', annonce: a })} />,
    },
  ];

  // Pendant le chargement aussi (maquette « Chargement ») ; jamais à côté d'une panne ou d'un refus.
  const nouvelle = erreur === null ? (
    <Geste geste={GESTE_SUPER_ADMIN}>
      <Button type="button" className="max-md:h-12 max-md:w-full" onClick={() => ouvrir({ mode: 'nouvelle' })}>
        <Plus className="size-4 stroke-2 max-md:hidden" aria-hidden="true" />
        {t('nouvelle')}
      </Button>
    </Geste>
  ) : null;

  return (
    <PageDeConsole
      title={tPage('title')}
      description={tPage('subtitle')}
      actions={
        // CLO-11 — au téléphone, le même bouton descend en bas de l'écran, au-dessus des onglets (maquette
        // `console-annonces`, précédent : `RadarAdvertiserCard`) : un seul bouton, deux places.
        nouvelle ? (
          <span className="max-md:fixed max-md:inset-x-0 max-md:bottom-[var(--barre-onglets-hauteur)] max-md:z-20 max-md:border-t max-md:border-border max-md:bg-card max-md:px-4 max-md:py-3 max-md:*:w-full">
            {nouvelle}
          </span>
        ) : null
      }
      lecture={reservee ? { chargement: false, erreur, donnee: null } : undefined}
    >

      {query.isPending ? (
        <SqueletteDesAnnonces />
      ) : erreur !== null ? (
        <PanneDesAnnonces surReessayer={() => void query.refetch()} />
      ) : annonces.length === 0 ? (
        <div className="flex flex-col items-center rounded-xl border border-border bg-card px-6 py-14 text-center" data-testid="annonces-vides">
          <span className="inline-flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <Megaphone className="size-6" strokeWidth={1.75} aria-hidden="true" />
          </span>
          <p className="mt-4 text-action font-semibold">{t('vide.titre')}</p>
          <p className="mt-1 max-w-md text-ui text-muted-foreground">{t('vide.detail')}</p>
          {nouvelle ? <div className="mt-5 max-md:hidden">{nouvelle}</div> : null}
        </div>
      ) : (
        <div className="max-md:pb-20">
          <DataTable
            caption={t('tableCaption')}
            columns={columns}
            rows={annonces}
            rowKey={(a) => a.id}
            density="compact"
            rowProps={(a) => ({ 'data-etat': a.state ?? undefined, className: a.state === 'stopped' ? 'text-encre-douce' : undefined })}
            carteMobile={(a) => (
              <div>
                <div className="flex items-center gap-2">
                  <PointDeSeverite severity={a.severity} />
                  <EtatDeLAnnonce annonce={a} />
                </div>
                <p className="mt-1.5 text-[0.9375rem] leading-snug font-semibold">{a.title.fr}</p>
                <p className="mt-0.5 text-ui text-muted-foreground">
                  {resumeDuPublic(a.segment)} · {periode(a)}
                </p>
                <div className="mt-2">
                  <ActionsDeLAnnonce annonce={a} surModifier={() => ouvrir({ mode: 'modifier', annonce: a })} surDupliquer={() => ouvrir({ mode: 'dupliquer', annonce: a })} />
                </div>
              </div>
            )}
            data-testid="table-des-annonces"
          />
          <p className="mt-2 text-legende text-muted-foreground">{t('noteBrouillon')}</p>
          <Pagination className="mt-4" page={page} lastPage={query.data?.meta?.last_page ?? 1} onChange={setPage} />
        </div>
      )}

      {composeur && lisible ? (
        <ComposeurDAnnonce key={composeur.cle} ouverture={composeur} surFermer={() => setComposeur(null)} />
      ) : null}
    </PageDeConsole>
  );
}

function EtatDeLAnnonce({ annonce }: { readonly annonce: Announcement }) {
  const t = useTranslations('superAdmin.announcements');
  if (!annonce.state) return <span className="text-muted-foreground">{VALEUR_ABSENTE}</span>;
  return <StatusBadge tone={TONS_DES_ETATS[annonce.state]} label={t(`etats.${annonce.state}`)} />;
}

/**
 * Les gestes d'une ligne. « Arrêter » sur une annonce en diffusion ou programmée ; « Relancer » sur une annonce
 * arrêtée seulement (l'API refuse les autres, 409) — sans ouvrir le tiroir. Un refus se dit sous la ligne (P228.04).
 */
function ActionsDeLAnnonce({
  annonce,
  surModifier,
  surDupliquer,
}: {
  readonly annonce: Announcement;
  readonly surModifier: () => void;
  readonly surDupliquer: () => void;
}) {
  const t = useTranslations('superAdmin.announcements.actions');
  const messageErreur = useMessageErreurApi();
  const queryClient = useQueryClient();
  const surSucces = () => {
    void queryClient.invalidateQueries({ queryKey: CLE_DES_ANNONCES });
    void queryClient.invalidateQueries({ queryKey: ['announcements', 'active'] });
  };
  const arret = useMutation({ mutationFn: () => deactivateAdminAnnouncement(annonce.id), onSuccess: surSucces });
  const relance = useMutation({ mutationFn: () => resumeAdminAnnouncement(annonce.id), onSuccess: surSucces });
  const echec = arret.error ?? relance.error;
  const titre = annonce.title.fr;

  return (
    <Geste geste={GESTE_SUPER_ADMIN}>
      <div className="flex flex-nowrap items-center justify-end gap-1 whitespace-nowrap text-legende font-medium text-encre-douce">
        <Button type="button" variant="ghost" size="sm" className="text-detail" onClick={surModifier} aria-label={t('modifierLigne', { title: titre })}>
          <Pencil className="size-3.5 stroke-2" aria-hidden="true" />
          {t('modifier')}
        </Button>
        <Button type="button" variant="ghost" size="icon-sm" onClick={surDupliquer} aria-label={t('dupliquerLigne', { title: titre })} title={t('dupliquer')}>
          <Copy className="size-3.5 stroke-2" aria-hidden="true" />
        </Button>
        {annonce.state === 'live' || annonce.state === 'scheduled' ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-detail text-destructive hover:text-destructive"
            disabled={arret.isPending}
            onClick={() => arret.mutate()}
            aria-label={t('arreterLigne', { title: titre })}
          >
            <Pause className="size-3.5 stroke-2" aria-hidden="true" />
            {t('arreter')}
          </Button>
        ) : annonce.state === 'stopped' ? (
          <Button type="button" variant="ghost" size="sm" className="text-detail" disabled={relance.isPending} onClick={() => relance.mutate()} aria-label={t('relancerLigne', { title: titre })}>
            <Play className="size-3.5 stroke-2" aria-hidden="true" />
            {t('relancer')}
          </Button>
        ) : null}
      </div>
      {echec ? (
        <p role="alert" className="mt-1 text-end text-legende whitespace-normal text-destructive">
          {messageErreur(echec)}
        </p>
      ) : null}
    </Geste>
  );
}

/** Le chargement : des lignes de 40 px à la forme des colonnes (maquette, « Chargement »). */
function SqueletteDesAnnonces() {
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card" data-testid="annonces-chargement" aria-hidden="true">
      {Array.from({ length: 5 }, (_, i) => (
        <div key={i} className={cn('flex h-10 items-center gap-5 px-4', i > 0 && 'border-t border-border')}>
          <Skeleton className="size-2 rounded-full" />
          <Skeleton className="h-2 flex-1" />
          <Skeleton className="h-2 w-20" />
          <Skeleton className="h-2 w-40" />
          <Skeleton className="h-2 w-28" />
          <Skeleton className="h-2 w-40" />
        </div>
      ))}
    </div>
  );
}

/** Panne ≠ vide : gris, la raison de ne pas conclure, et « Réessayer ». Jamais le message brut de l'API. */
function PanneDesAnnonces({ surReessayer }: { readonly surReessayer: () => void }) {
  const t = useTranslations('superAdmin.announcements.panne');
  return (
    <div role="status" data-testid="annonces-en-panne" className="flex flex-col items-center rounded-xl border border-border bg-muted/50 px-6 py-14 text-center">
      <span className="inline-flex size-11 items-center justify-center rounded-full bg-card text-muted-foreground">
        <CloudOff className="size-5" strokeWidth={1.75} aria-hidden="true" />
      </span>
      <p className="mt-3 max-w-md text-[0.9375rem] font-semibold">{t('titre')}</p>
      <p className="mt-1 max-w-md text-ui text-muted-foreground">{t('detail')}</p>
      <Button type="button" variant="outline" className="mt-4" onClick={surReessayer}>
        <RotateCw className="size-3.5 stroke-2" aria-hidden="true" />
        {t('reessayer')}
      </Button>
    </div>
  );
}
