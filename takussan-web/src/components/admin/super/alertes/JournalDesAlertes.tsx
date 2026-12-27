'use client';

import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, CircleCheckBig, CircleX, Mail, TriangleAlert } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { EtatDeLecture, Geste, PageDeConsole, useAutorisation, usePeutAgir } from '@/components/admin/super/briques';
import { DataTable, type DataTableColumn } from '@/components/console/DataTable';
import { Button, buttonVariants } from '@/components/ui/button';
import { PanneauDroit } from '@/components/ui/panneau-droit';
import { PuceDeFiltre, RangeeDePuces } from '@/components/ui/puce-de-filtre';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useMatchesMedia } from '@/hooks/useMatchesMedia';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import type { ApiError } from '@/lib/api';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import {
  FAMILLES_D_ALERTE,
  clesDesAlertes,
  fetchJournalDesAlertes,
  marquerAlerteVue,
  marquerToutesLesAlertesVues,
  type AlerteDeclenchee,
  type FamilleDAlerte,
  type PageDAlertes,
} from '@/lib/queries/alertes';
import { cn } from '@/lib/utils';

import { OngletsDesAlertes, useCompteAVoir, useReglesSiSuperAdmin } from './EnTeteDesAlertes';
import {
  useDetailDAlerte,
  useLibelleDestinataire,
  useLibelleEvenement,
  useLibelleFamille,
  useLienDAlerte,
  useQuand,
  useRaisonDEchec,
} from './libelles';

/** Le geste de `POST admin/alert-triggers/{id}/acknowledge` et `…/acknowledge-all` : aucun déclaré, `super_admin`. */
const GESTE_ACQUITTER = 'super_admin' as const;

/**
 * Les familles qu'un niveau RECOIT, pour les puces : l'API réduit le journal (exploitation pour tous, Radar au
 * geste du Radar, argent et sécurité au `super_admin`) sans dire lesquelles ; la puce d'une famille se juge donc
 * par le geste qui la fait lire — la même règle que `AlertTriggerService::visibleFamilies()`, jamais la matrice.
 */
const GESTE_DE_LA_FAMILLE = {
  exploitation: 'platform.health.view',
  radar: 'platform.radar.operate',
  argent: 'super_admin',
  securite: 'super_admin',
} as const satisfies Record<FamilleDAlerte, string>;

type FiltreDEtat = 'to_see' | 'all';

function useMarquerVue() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: marquerAlerteVue,
    // La ligne passe « Vu », la pastille de la colonne et l'onglet baissent : tout est sous `alert-triggers`.
    onSuccess: () => client.invalidateQueries({ queryKey: clesDesAlertes.racine }),
  });
}

function EtatDAlerte({ alerte }: { readonly alerte: AlerteDeclenchee }) {
  const t = useTranslations('superAdmin.alerts.state');
  const { heure } = useFormatteurs();
  if (alerte.state === 'resolved') {
    return (
      <span className="inline-flex h-[1.375rem] items-center gap-1 rounded-full bg-success/12 px-2 text-detail font-medium whitespace-nowrap text-success">
        <Check className="size-3 stroke-2" aria-hidden="true" />
        {t('resolvedAt', { heure: heure(alerte.resolved_at) })}
      </span>
    );
  }
  if (alerte.state === 'seen') {
    const titre = alerte.acknowledged_by
      ? t('seenBy', { nom: alerte.acknowledged_by.name, heure: heure(alerte.acknowledged_at) })
      : t('seenAt', { heure: heure(alerte.acknowledged_at) });
    return (
      <Tooltip>
        <TooltipTrigger
          render={<button type="button" />}
          className="inline-flex h-[1.375rem] items-center gap-1 rounded-full bg-muted px-2 text-detail text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring"
        >
          <Check className="size-3 stroke-2" aria-hidden="true" />
          {t('seen')}
          <span className="sr-only">{` — ${titre}`}</span>
        </TooltipTrigger>
        <TooltipContent>{titre}</TooltipContent>
      </Tooltip>
    );
  }
  return (
    <span className="inline-flex h-[1.375rem] items-center gap-1 rounded-full bg-warning/15 px-2 text-detail font-semibold whitespace-nowrap text-warning">
      <span className="size-1.5 rounded-full bg-warning" aria-hidden="true" />
      {t('toSee')}
    </span>
  );
}

function BoutonMarquerVu({ alerte, tactile }: { readonly alerte: AlerteDeclenchee; readonly tactile?: boolean }) {
  const t = useTranslations('superAdmin.alerts');
  const marquer = useMarquerVue();
  const messageErreur = useMessageErreurApi();
  if (alerte.state !== 'to_see') return null;
  return (
    <Geste geste={GESTE_ACQUITTER}>
      <span className={cn('inline-flex flex-col items-end gap-1', tactile && 'flex-1 basis-0')}>
        <Button
          type="button"
          variant={tactile ? 'default' : 'outline'}
          size={tactile ? 'lg' : 'sm'}
          // Au bureau, le bouton « petit » de la maquette (28 px, `px-2.5`, 12 px) : un geste de ligne, sous le `sm` de la console.
          className={cn(tactile ? 'h-11 w-full text-[0.9375rem]' : 'h-[1.75rem] px-2.5 text-detail')}
          disabled={marquer.isPending}
          onClick={(e) => {
            e.stopPropagation();
            marquer.mutate(alerte.id);
          }}
        >
          {t('markSeen')}
        </Button>
        {marquer.isError ? (
          <span role="alert" className="text-xs text-destructive">
            {messageErreur(marquer.error)}
          </span>
        ) : null}
      </span>
    </Geste>
  );
}

function LienDObjet({ alerte, tactile }: { readonly alerte: AlerteDeclenchee; readonly tactile?: boolean }) {
  const lien = useLienDAlerte()(alerte);
  if (!lien) return null;
  return tactile ? (
    <Link href={lien.href} className={cn(buttonVariants({ variant: 'outline', size: 'lg' }), 'h-11 flex-1 basis-0 text-[0.9375rem]')}>
      {lien.libelle}
    </Link>
  ) : (
    <Link
      href={lien.href}
      onClick={(e) => e.stopPropagation()}
      className="rounded-sm text-xs font-medium whitespace-nowrap text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring"
    >
      {lien.libelle} ›
    </Link>
  );
}

/** « ops@takussan.sn, Slack » — les destinataires, sans doublon, jamais une URL. */
function usePrevenus() {
  const destinataire = useLibelleDestinataire();
  return (alerte: AlerteDeclenchee) => [...new Set((alerte.deliveries ?? []).map(destinataire))];
}

/** Une alerte ouverte : panneau droit au bureau, plein écran au téléphone (`PanneauDroit`). */
function PanneauDAlerte({ alerte, onFermer }: { readonly alerte: AlerteDeclenchee | null; readonly onFermer: () => void }) {
  const t = useTranslations('superAdmin.alerts');
  const libelle = useLibelleEvenement();
  const famille = useLibelleFamille();
  const detail = useDetailDAlerte();
  const destinataire = useLibelleDestinataire();
  const raison = useRaisonDEchec();
  const { dateTime, heure } = useFormatteurs();
  const lien = useLienDAlerte();
  const cible = alerte ? lien(alerte) : null;

  return (
    <PanneauDroit
      open={alerte !== null}
      onOpenChange={(ouvert) => {
        if (!ouvert) onFermer();
      }}
      titre={alerte ? libelle(alerte.event) : ''}
      data-testid="panneau-alerte"
    >
      {alerte ? (
        // Maquette a-1 : 14 px dans le panneau (en rem : hors de l'échelle de densité), têtes de section 12 au bureau, 13 au
        // téléphone ; au bureau, les prévenus et l'historique en lignes de texte, au téléphone en listes.
        <div className="space-y-5 text-[0.875rem]">
          <div className="flex flex-wrap items-center gap-2">
            <EtatDAlerte alerte={alerte} />
            <p className="text-muted-foreground">
              {dateTime(alerte.triggered_at)} · {famille(alerte.family)}
            </p>
          </div>
          <div className="rounded-lg bg-muted/60 p-4">
            <p className="font-semibold">{detail(alerte)}</p>
          </div>
          {cible ? (
            <Link href={cible.href} className={cn(buttonVariants({ variant: 'default' }), 'w-full max-md:h-11')}>
              {cible.libelle}
            </Link>
          ) : null}
          <section>
            <h3 className="mb-2 text-ui font-medium text-muted-foreground md:mb-1 md:text-detail">{t('panel.deliveries')}</h3>
            {(alerte.deliveries ?? []).length === 0 ? (
              <p className="text-muted-foreground">{t('panel.noDeliveries')}</p>
            ) : (
              <>
              {(alerte.deliveries ?? []).every((envoi) => envoi.status === 'sent') ? (
                <p className="max-md:hidden">{(alerte.deliveries ?? []).map(destinataire).join(' · ')}</p>
              ) : null}
              <ul
                className={cn(
                  'divide-y divide-border rounded-xl border border-border bg-card',
                  (alerte.deliveries ?? []).every((envoi) => envoi.status === 'sent') && 'md:hidden',
                )}
                data-testid="envois-de-l-alerte"
              >
                {(alerte.deliveries ?? []).map((envoi, i) => (
                  <li key={i} className="flex min-h-11 items-start gap-2 px-4 py-2.5">
                    {envoi.channel === 'email' ? (
                      <Mail className="mt-0.5 size-4 flex-none text-muted-foreground" aria-hidden="true" />
                    ) : (
                      <span className="mt-0.5 w-4 flex-none text-center font-bold text-muted-foreground" aria-hidden="true">
                        #
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{destinataire(envoi)}</span>
                      {envoi.status === 'failed' ? (
                        <span className="block text-xs text-destructive">{raison(envoi.error_code, envoi.channel)}</span>
                      ) : envoi.status === 'pending' ? (
                        <span className="block text-xs text-muted-foreground">{t('panel.pending')}</span>
                      ) : null}
                    </span>
                    {envoi.status === 'sent' ? (
                      <span className="inline-flex flex-none items-center gap-1 text-xs text-success">
                        <Check className="size-4" aria-hidden="true" />
                        {t('panel.sent')}
                      </span>
                    ) : envoi.status === 'failed' ? (
                      <span className="inline-flex flex-none items-center gap-1 text-xs text-destructive">
                        <CircleX className="size-4" aria-hidden="true" />
                        {t('panel.refused')}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
              </>
            )}
          </section>
          <section>
            <h3 className="mb-2 text-ui font-medium text-muted-foreground md:mb-1 md:text-detail">{t('panel.history')}</h3>
            <ol className="space-y-2 md:space-y-0">
              {alerte.resolved_at ? (
                <li className="flex gap-2 md:gap-1">
                  <span className="w-11 flex-none tabular-nums text-muted-foreground md:w-auto md:after:content-['_·']">{heure(alerte.resolved_at)}</span>
                  {t('panel.resolved')}
                </li>
              ) : null}
              {alerte.acknowledged_at ? (
                <li className="flex gap-2 md:gap-1">
                  <span className="w-11 flex-none tabular-nums text-muted-foreground md:w-auto md:after:content-['_·']">{heure(alerte.acknowledged_at)}</span>
                  {alerte.acknowledged_by ? t('panel.seenBy', { nom: alerte.acknowledged_by.name }) : t('state.seen')}
                </li>
              ) : null}
              <li className="flex gap-2 md:gap-1">
                <span className="w-11 flex-none tabular-nums text-muted-foreground md:w-auto md:after:content-['_·']">{heure(alerte.triggered_at)}</span>
                {t('panel.sentTo', { count: (alerte.deliveries ?? []).filter((e) => e.status === 'sent').length })}
              </li>
            </ol>
          </section>
          <BoutonMarquerVu alerte={alerte} tactile />
        </div>
      ) : null}
    </PanneauDroit>
  );
}

function CarteDAlerte({ alerte, onOuvrir }: { readonly alerte: AlerteDeclenchee; readonly onOuvrir: () => void }) {
  const t = useTranslations('superAdmin.alerts');
  const libelle = useLibelleEvenement();
  const quand = useQuand();
  const detail = useDetailDAlerte();
  const prevenus = usePrevenus()(alerte);
  const aVoir = alerte.state === 'to_see';
  return (
    <article
      className={cn('rounded-xl border bg-card p-4', aVoir ? 'border-warning/40' : 'border-border')}
      data-testid="carte-alerte"
      data-etat={alerte.state}
    >
      <button type="button" onClick={onOuvrir} className="flex w-full items-start gap-2.5 rounded-sm text-left outline-none focus-visible:ring-3 focus-visible:ring-ring">
        {aVoir ? (
          <TriangleAlert className="mt-0.5 size-4 flex-none text-warning" strokeWidth={1.75} aria-hidden="true" />
        ) : (
          <Check className="mt-0.5 size-4 flex-none stroke-2 text-muted-foreground" aria-hidden="true" />
        )}
        <span className="min-w-0 flex-1">
          <span className="block text-[0.9375rem] leading-snug font-semibold">{libelle(alerte.event)}</span>
          <span className="mt-0.5 block text-[0.8125rem] text-muted-foreground">
            {quand(alerte.triggered_at)} · {detail(alerte)}
          </span>
          {prevenus.length > 0 ? (
            <span className="mt-1 block text-xs leading-normal text-muted-foreground">{t('notifiedList', { liste: prevenus.join(', ') })}</span>
          ) : null}
        </span>
      </button>
      {aVoir ? (
        <div className="mt-3 flex gap-2">
          <LienDObjet alerte={alerte} tactile />
          <BoutonMarquerVu alerte={alerte} tactile />
        </div>
      ) : null}
    </article>
  );
}

function TableDesAlertes({ alertes, onOuvrir }: { readonly alertes: readonly AlerteDeclenchee[]; readonly onOuvrir: (a: AlerteDeclenchee) => void }) {
  const t = useTranslations('superAdmin.alerts');
  const libelle = useLibelleEvenement();
  const famille = useLibelleFamille();
  const quand = useQuand();
  const detail = useDetailDAlerte();
  const prevenus = usePrevenus();
  const agit = usePeutAgir(GESTE_ACQUITTER);

  const colonnes: DataTableColumn<AlerteDeclenchee>[] = [
    // Largeurs de la maquette a-0 (`colgroup` 108 · 22 % · reste · 190 · 84 · 196 ou 150), en rem : hors de l'échelle de
    // densité ; la table est `table-fixed`, comme la maquette.
    { id: 'quand', header: t('cols.when'), className: 'w-[6.75rem] whitespace-nowrap tabular-nums text-muted-foreground', cell: (a) => quand(a.triggered_at) },
    {
      id: 'evenement',
      header: t('cols.event'),
      className: 'w-[22%]',
      cell: (a) => (
        <button type="button" onClick={() => onOuvrir(a)} className="block max-w-full rounded-sm text-left outline-none focus-visible:ring-3 focus-visible:ring-ring">
          <span className="block truncate font-semibold text-foreground">{libelle(a.event)}</span>
          <span className="block text-legende text-muted-foreground">{famille(a.family)}</span>
        </button>
      ),
    },
    { id: 'detail', header: t('cols.detail'), className: 'max-w-0 truncate text-encre-douce', cell: (a) => detail(a) },
    { id: 'prevenus', header: t('cols.notified'), className: 'w-[11.875rem] max-w-[11.875rem] truncate text-muted-foreground', cell: (a) => prevenus(a).join(', ') || '—' },
    { id: 'etat', header: t('cols.state'), className: 'w-[5.25rem]', cell: (a) => <EtatDAlerte alerte={a} /> },
    {
      id: 'actions',
      header: t('cols.actions'),
      headerSrOnly: true,
      align: 'end',
      className: agit ? 'w-[12.25rem]' : 'w-[9.375rem]',
      cell: (a) => (
        <span className="inline-flex items-center justify-end gap-3">
          <LienDObjet alerte={a} />
          <BoutonMarquerVu alerte={a} />
        </span>
      ),
    },
  ];

  return (
    <DataTable
      caption={t('journalCaption')}
      columns={colonnes}
      rows={alertes}
      rowKey={(a) => a.id}
      rowProps={(a) => ({ 'data-testid': `alerte-${a.id}`, 'data-etat': a.state, className: 'data-[etat=to_see]:bg-warning/5' })}
      colonneLibre={9.5}
      className="[&_table]:table-fixed"
      data-testid="journal-des-alertes"
    />
  );
}

/**
 * TCK-3039 (ADR-0142 § 7) — l'onglet « Déclenchées » de la page « Alertes » : ce qui a sonné, sur quoi, qui a été
 * prévenu, si c'est vu ou réglé. Lu à tout niveau qui porte `platform.health.view`, réduit par l'API à ce que le
 * niveau reçoit. « Marquer vu » et « Tout marquer vu » au `super_admin` seul. Au téléphone, des cartes.
 */
export function JournalDesAlertes() {
  const t = useTranslations('superAdmin.alerts');
  const tPage = useTranslations('superAdmin.pages.alerts');
  const famille = useLibelleFamille();
  const peut = usePeutAgirFamille();
  const superAdmin = usePeutAgir('super_admin');
  const telephone = useMatchesMedia('(width < 48rem)');
  const [etat, setEtat] = useState<FiltreDEtat>('all');
  const [filtreFamille, setFiltreFamille] = useState<FamilleDAlerte | null>(null);
  const [ouverte, setOuverte] = useState<number | null>(null);
  const client = useQueryClient();
  const messageErreur = useMessageErreurApi();

  const filtres = { etat: etat === 'to_see' ? ('to_see' as const) : null, famille: filtreFamille };
  const journal = useQuery<PageDAlertes, ApiError>({ queryKey: clesDesAlertes.journal(filtres), queryFn: () => fetchJournalDesAlertes(filtres), staleTime: 15_000 });
  const toutes = useQuery<PageDAlertes, ApiError>({
    queryKey: clesDesAlertes.journal({ famille: filtreFamille, parPage: 1 }),
    queryFn: () => fetchJournalDesAlertes({ famille: filtreFamille, parPage: 1 }),
    staleTime: 15_000,
  });
  const aVoir = useCompteAVoir().data;
  const regles = useReglesSiSuperAdmin().data?.data.length;
  const toutVu = useMutation({
    mutationFn: marquerToutesLesAlertesVues,
    onSuccess: () => client.invalidateQueries({ queryKey: clesDesAlertes.racine }),
  });

  const alertes = journal.data?.data ?? [];
  const alerteOuverte = alertes.find((a) => a.id === ouverte) ?? null;
  const familles = FAMILLES_D_ALERTE.filter((f) => peut(f));
  const rienNASonne = !journal.isPending && !journal.error && alertes.length === 0 && etat === 'all' && filtreFamille === null;

  return (
    <PageDeConsole
      title={tPage('title')}
      description={superAdmin ? tPage('subtitle') : tPage('subtitleReadOnly')}
      // Au téléphone, aucune action d'en-tête (maquette a-0) : un conteneur d'actions vide y laissait 12 px.
      actions={
        telephone ? undefined : (
        <Geste geste={GESTE_ACQUITTER}>
          <span className="inline-flex flex-col items-end gap-1 max-md:hidden">
            <Button type="button" variant="outline" disabled={toutVu.isPending || aVoir === 0} onClick={() => toutVu.mutate()}>
              {t('markAllSeen')}
            </Button>
            {toutVu.isError ? (
              <span role="alert" className="text-xs text-destructive">
                {messageErreur(toutVu.error)}
              </span>
            ) : null}
          </span>
        </Geste>
        )
      }
      sousNavigation={<OngletsDesAlertes />}
    >
      {rienNASonne ? (
        // Maquette a-6 : au bureau, une carte (pastille 48, titre 16 px, phrase 13) ; au téléphone, sans carte (icône
        // 32 au trait 1,5, titre 15 px). Tailles en rem : hors de l'échelle de densité, comme la maquette.
        telephone ? (
          <div className="-mx-4 px-6 py-16 text-center" data-testid="rien-n-a-sonne">
            <CircleCheckBig className="mx-auto size-8 text-success" strokeWidth={1.5} aria-hidden="true" />
            <p className="mt-3 text-[0.9375rem] font-semibold">{t('empty.title')}</p>
          </div>
        ) : (
          <div className="flex flex-col items-center rounded-xl border border-border bg-card px-6 py-16 text-center" data-testid="rien-n-a-sonne">
            <span className="inline-flex size-12 items-center justify-center rounded-full bg-success/12 text-success">
              <CircleCheckBig className="size-6" strokeWidth={1.75} aria-hidden="true" />
            </span>
            <p className="mt-4 text-[1rem] font-semibold">{t('empty.title')}</p>
            {regles !== undefined ? <p className="mt-1 text-ui text-muted-foreground">{t('empty.rulesWatching', { count: regles })}</p> : null}
          </div>
        )
      ) : (
        <div className="space-y-3">
          {/* Au téléphone, pas de puces (maquette a-0) : la liste se range d’elle-même en « À voir » puis « Vues ». */}
          <RangeeDePuces aria-label={t('filtersAria')} className="-mx-4 items-center px-4 max-md:hidden md:mx-0 md:flex-wrap md:px-0">
            <PuceDeFiltre taille="sm" active={etat === 'to_see'} compte={aVoir} onClick={() => setEtat('to_see')}>
              {t('filters.toSee')}
            </PuceDeFiltre>
            <PuceDeFiltre taille="sm" active={etat === 'all'} compte={toutes.data?.meta.total} onClick={() => setEtat('all')}>
              {t('filters.all')}
            </PuceDeFiltre>
            {familles.length > 1 ? (
              <>
                <span className="mx-2 h-5 w-px flex-none self-center bg-border" aria-hidden="true" />
                {familles.map((f) => (
                  <PuceDeFiltre key={f} taille="sm" active={filtreFamille === f} onClick={() => setFiltreFamille((c) => (c === f ? null : f))}>
                    {famille(f)}
                  </PuceDeFiltre>
                ))}
              </>
            ) : null}
            <span className="ml-auto flex-none self-center pl-2 text-detail whitespace-nowrap text-muted-foreground">{t('filters.since')}</span>
          </RangeeDePuces>

          {journal.isPending || journal.error ? (
            <EtatDeLecture
              chargement={journal.isPending}
              erreur={journal.error}
              donnee={journal.data}
              onRetry={() => void journal.refetch()}
              classeDeLigne={telephone ? 'h-28 rounded-xl' : 'h-13'}
            >
              {null}
            </EtatDeLecture>
          ) : alertes.length === 0 ? (
            <p className="rounded-xl border border-border bg-card px-6 py-10 text-center text-sm text-muted-foreground">{t('empty.filtered')}</p>
          ) : telephone ? (
            <ListeTelephone alertes={alertes} onOuvrir={(a) => setOuverte(a.id)} />
          ) : (
            <TableDesAlertes alertes={alertes} onOuvrir={(a) => setOuverte(a.id)} />
          )}
        </div>
      )}
      <PanneauDAlerte alerte={alerteOuverte} onFermer={() => setOuverte(null)} />
    </PageDeConsole>
  );
}

function ListeTelephone({ alertes, onOuvrir }: { readonly alertes: readonly AlerteDeclenchee[]; readonly onOuvrir: (a: AlerteDeclenchee) => void }) {
  const t = useTranslations('superAdmin.alerts');
  const aVoir = alertes.filter((a) => a.state === 'to_see');
  const autres = alertes.filter((a) => a.state !== 'to_see');
  return (
    <div className="space-y-3" data-testid="journal-des-alertes-telephone">
      {aVoir.length > 0 ? <p className="text-sm font-medium text-muted-foreground">{t('phone.toSee', { n: aVoir.length })}</p> : null}
      {aVoir.map((a) => (
        <CarteDAlerte key={a.id} alerte={a} onOuvrir={() => onOuvrir(a)} />
      ))}
      {autres.length > 0 ? <p className="pt-3 text-sm font-medium text-muted-foreground">{t('phone.seen', { n: autres.length })}</p> : null}
      {autres.map((a) => (
        <CarteDAlerte key={a.id} alerte={a} onOuvrir={() => onOuvrir(a)} />
      ))}
    </div>
  );
}

/** Le niveau reçoit-il cette famille ? (voir {@link GESTE_DE_LA_FAMILLE}) */
function usePeutAgirFamille() {
  const peut = useAutorisation();
  return (f: FamilleDAlerte) => peut(GESTE_DE_LA_FAMILLE[f]);
}
