'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { ChevronDown, ChevronRight, Timer } from 'lucide-react';

import { Geste } from '@/components/admin/super/briques/Geste';
import { EmptyState } from '@/components/feedback';
import { PuceDeFiltre } from '@/components/ui/puce-de-filtre';
import { useMatchesMedia } from '@/hooks/useMatchesMedia';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { StatusBadge, type StatusTone } from '@/components/console';
import { GESTE_SUPER_ADMIN } from '@/lib/navigation/inventaire-console';
import { optionsDeLaSante } from '@/lib/queries/super-admin-sante';
import { cn } from '@/lib/utils';
import type { JobDomain, ScheduledTask } from '@/types/super-admin';
// TCK-3073 — par son fichier : l'état de lecture de la console (« Réservé », ou gris avec « Réessayer »).
import { EtatDeLecture } from './briques/PageDeConsole';
import { REQUETE_TELEPHONE } from './sante/EnTeteDeLaSante';
import { commandeDeTache, useLibellesDeSante } from './sante/libelles';
import { NomTechnique, Pastille, type TonDeSante } from './sante/pieces';

/**
 * TCK-3072 (décision 4a de l'audit 13) — l'onglet **Planificateur** : « à l'heure, en retard, en échec ».
 *
 *  · un compte en tête (« 72 tâches · 1 en retard · 1 en échec · 70 à l'heure », `meta` de TCK-3071) ;
 *  · les filtres « À regarder » (en retard, en échec, jamais lancée — le défaut quand `late + failed > 0`), « Toutes »
 *    et un par domaine ;
 *  · Tâche (nom lisible), Domaine, Cadence (l'expression cron en petit pour `kind: cron`), Dernière, Prochaine
 *    (« — (en retard de 6 h) »), État ; une ligne dépliée montre les sept derniers passages, la durée moyenne sur 7 jours
 *    (« — » sans mesure, TCK-801) et le nom technique.
 *
 * Une lecture en échec n'est jamais « aucune tâche » ; vide, c'est un état vide, pas une panne. Relecture à 30 s.
 */

const A_REGARDER: ReadonlySet<string> = new Set(['late', 'failed', 'never_run']);
const RANG: Record<string, number> = { failed: 0, late: 1, never_run: 2, running: 3, on_time: 4, retired: 6 };

/** Les échecs d'abord (TCK-3073, décision 4c) : Échouée, En retard, Jamais lancée, En cours, À l'heure, Retirée en dernier (TCK-3446) ; puis le nom. */
export function trierEchecsDAbord(tasks: readonly ScheduledTask[], nom: (t: ScheduledTask) => string = (t) => t.task): ScheduledTask[] {
  return [...tasks].sort((a, b) => (RANG[a.state] ?? 5) - (RANG[b.state] ?? 5) || nom(a).localeCompare(nom(b)));
}

/**
 * TCK-383 — le ton d'une issue de passage. Un statut inconnu (ligne écrite avant que le vocabulaire existe) garde sa
 * valeur BRUTE : la remplacer par « — » effacerait l'information au lieu de l'avouer.
 */
const TONS_DES_PASSAGES: Record<string, StatusTone> = {
  finished: 'success',
  failed: 'danger',
  running: 'info',
  skipped: 'neutral',
};
const SIGNES: Record<string, string> = { finished: '✓', failed: '✗', running: '…', skipped: '–' };

type Filtre = 'a-regarder' | 'toutes' | JobDomain;

export function ScheduledTaskTable() {
  const t = useTranslations('superAdmin.sante.planificateur');
  const tStatut = useTranslations('superAdmin.scheduler');
  const fmt = useFormatteurs();
  const lib = useLibellesDeSante();
  const telephone = useMatchesMedia(REQUETE_TELEPHONE);
  const query = useQuery(optionsDeLaSante.planificateur());
  const [choix, setChoix] = useState<Filtre | null>(null);
  const [ouvertes, setOuvertes] = useState<ReadonlySet<string> | null>(null);

  const nom = (x: ScheduledTask) => lib.tache(x.key, x.task);
  const toutes = trierEchecsDAbord(query.data?.data ?? [], nom);
  const meta = query.data?.meta;
  const aRegarder = toutes.filter((x) => A_REGARDER.has(x.state) && x.enabled !== false);
  // « À regarder » est le filtre par défaut quand quelque chose est en retard ou en échec.
  const filtre: Filtre = choix ?? (meta && meta.late + meta.failed > 0 ? 'a-regarder' : 'toutes');
  const lignes = filtre === 'a-regarder' ? aRegarder : filtre === 'toutes' ? toutes : toutes.filter((x) => x.domain === filtre);
  const domaines = [...new Set(toutes.map((x) => x.domain).filter((d): d is JobDomain => d !== null))];
  // Une ligne en échec est dépliée d'emblée sous « À regarder » (la maquette) ; l'opérateur décide ensuite.
  const ouvertesEffectives = ouvertes ?? new Set(filtre === 'a-regarder' ? aRegarder.filter((x) => x.state === 'failed').slice(0, 1).map((x) => x.task) : []);
  const basculer = (cle: string) => {
    const n = new Set(ouvertesEffectives);
    if (n.has(cle)) n.delete(cle);
    else n.add(cle);
    setOuvertes(n);
  };

  const genere = new Date();
  const quand = (iso: string | null) => {
    if (!iso) return '—';
    const d = new Date(iso);
    return d.toDateString() === genere.toDateString() ? fmt.heure(iso) : `${fmt.jourMois(iso)} ${fmt.heure(iso)}`;
  };

  const etat = (x: ScheduledTask) => {
    if (x.enabled === false) return <Pastille ton="neutre">{t('etat.desactivee')}</Pastille>;
    const tons: Record<string, TonDeSante> = { on_time: 'succes', late: 'alerte', failed: 'danger', running: 'neutre', never_run: 'neutre', retired: 'neutre' };
    const ton = tons[x.state] ?? 'neutre';
    const libelle =
      x.state === 'late'
        ? t('etat.enRetardDe', { duree: lib.ecart(x.late_since, new Date().toISOString()) ?? '—' })
        : t.has(`etat.${x.state}`)
          ? t(`etat.${x.state}`)
          : x.state;
    return (
      <Pastille ton={ton} point={x.state === 'late' || x.state === 'failed'} data-testid="etat-planifie">
        {libelle}
      </Pastille>
    );
  };

  const prochaine = (x: ScheduledTask) =>
    x.state === 'late' ? t('prochaine.enRetard', { duree: lib.ecart(x.late_since, new Date().toISOString()) ?? '—' }) : quand(x.next_due_at);

  // TCK-3446 — une tâche retirée garde son dernier statut : l'échec se dit près de la date, plus dans l'état.
  const derniere = (x: ScheduledTask) =>
    x.state === 'failed' || (x.state === 'retired' && x.last_status === 'failed') ? t('derniereEchec', { quand: quand(x.last_run_at) }) : quand(x.last_run_at);

  const cadence = (x: ScheduledTask) => {
    const texte = lib.cadence(x.cadence);
    return (
      <span className="block min-w-0">
        <span className="block truncate">{texte ?? (x.expression ? t('cadence.cron') : '—')}</span>
        {x.cadence?.kind === 'cron' && x.expression ? <NomTechnique data-testid="expression-cron">{x.expression}</NomTechnique> : null}
      </span>
    );
  };

  const duree = (x: ScheduledTask) => (x.average_duration_ms !== null ? t('dureeMs', { ms: fmt.nombre(x.average_duration_ms) }) : '—');

  const passages = (x: ScheduledTask) => (
    <span className="inline-flex gap-1" data-testid="passages">
      {x.recent_runs.slice(0, 7).map((p, i) => {
        const statut = tStatut.has(`status.${p.status}`) ? tStatut(`status.${p.status}`) : p.status;
        return (
          <span key={i} title={`${quand(p.started_at)} · ${statut}`} data-statut={p.status}>
            <StatusBadge
              tone={TONS_DES_PASSAGES[p.status] ?? 'neutral'}
              className="size-[1.125rem] min-w-0 justify-center rounded-[0.25rem] border-transparent p-0 text-[0.6875rem] font-bold"
              label={
                <>
                  <span aria-hidden="true">{SIGNES[p.status] ?? '?'}</span>
                  <span className="sr-only">{statut}</span>
                </>
              }
            />
          </span>
        );
      })}
    </span>
  );

  const compte = meta ? (
    <p className={cn('text-[0.9375rem] text-foreground', telephone && 'px-4 pt-4')} data-testid="compte-du-planificateur">
      <strong className="font-semibold">{t('compte.total', { count: meta.total })}</strong>
      {meta.late > 0 ? (
        <>
          <span className="text-muted-foreground"> · </span>
          <span className="font-semibold text-warning">{t('compte.enRetard', { count: meta.late })}</span>
        </>
      ) : null}
      {meta.failed > 0 ? (
        <>
          <span className="text-muted-foreground"> · </span>
          <span className="font-semibold text-destructive">{t('compte.enEchec', { count: meta.failed })}</span>
        </>
      ) : null}
      <span className="text-muted-foreground"> · {t('compte.aLHeure', { count: meta.on_time })}</span>
    </p>
  ) : null;

  const filtres = (
    <div role="group" aria-label={t('filtres.libelle')} className={cn('flex gap-2 overflow-x-auto [scrollbar-width:none]', telephone && 'px-4')}>
      <PuceDeFiltre taille="sm" active={filtre === 'a-regarder'} onClick={() => setChoix('a-regarder')}>
        {t('filtres.aRegarder')}
        <span className="tabular-nums opacity-70">{aRegarder.length}</span>
      </PuceDeFiltre>
      <PuceDeFiltre taille="sm" active={filtre === 'toutes'} onClick={() => setChoix('toutes')}>
        {t('filtres.toutes')}
      </PuceDeFiltre>
      {domaines.map((d) => (
        <PuceDeFiltre key={d} taille="sm" active={filtre === d} onClick={() => setChoix(d)}>
          {t(`domaines.${d}`)}
        </PuceDeFiltre>
      ))}
    </div>
  );

  const note =
    filtre === 'a-regarder' && meta ? (
      <p className={cn('text-xs text-muted-foreground', telephone && 'px-4 pb-4 text-[0.8125rem]')}>{t('noteARegarder', { count: meta.on_time })}</p>
    ) : null;

  const vide = toutes.length === 0;

  return (
    <section className={cn('space-y-4', telephone && '-mx-4 space-y-3')}>
      <EtatDeLecture
        chargement={query.isPending}
        erreur={query.data ? null : query.error}
        donnee={query.data}
        onRetry={() => void query.refetch()}
        lignesDeSquelette={4}
        classeDeLigne="h-11"
        vide={vide}
        etatVide={
          <EmptyState
            icon={<Timer className="size-8" aria-hidden="true" />}
            title={tStatut('empty_title')}
            description={tStatut('empty_description')}
          />
        }
      >
        <div className={cn('space-y-4', telephone && 'space-y-3')}>
          {compte}
          {meta?.catalogue_stale ? (
            <p className={cn('text-[0.8125rem] text-muted-foreground', telephone && 'px-4')}>
              {meta.catalogue_at ? t('catalogueAncien', { heure: quand(meta.catalogue_at) }) : t('catalogueAbsent')}
            </p>
          ) : null}
          {filtres}
          {lignes.length === 0 ? (
            <p className="rounded-xl border border-border bg-card px-4 py-6 text-center text-[0.8125rem] text-muted-foreground">{t('aucuneARegarder')}</p>
          ) : telephone ? (
            <ul className="divide-y divide-border border-y border-border bg-card" data-testid="lignes-du-planificateur">
              {lignes.map((x) => (
                <li key={x.task} data-testid="ligne-planifiee" className="flex min-h-14 items-center gap-3 px-4 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[0.9375rem] font-semibold text-foreground">{nom(x)}</span>
                    <span className="block text-[0.8125rem] leading-snug text-muted-foreground">
                      {lib.cadence(x.cadence) ?? x.expression ?? '—'} · {t('derniereLe', { quand: quand(x.last_run_at) })}
                    </span>
                  </span>
                  <span className="flex-none">{etat(x)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-border bg-card">
              <table className="w-full min-w-[56.25rem] table-fixed text-[0.8125rem]" data-testid="lignes-du-planificateur">
                <caption className="sr-only">{t('legende')}</caption>
                <thead>
                  <tr className="h-10 border-b border-border text-left text-[0.6875rem] tracking-[0.05em] text-muted-foreground uppercase [&>th]:font-semibold">
                    <th scope="col" className="px-3 pl-4">{t('colonnes.tache')}</th>
                    <th scope="col" className="w-[7.5rem] px-3">{t('colonnes.domaine')}</th>
                    <th scope="col" className="w-[10.625rem] px-3">{t('colonnes.cadence')}</th>
                    <th scope="col" className="w-[7.5rem] px-3">{t('colonnes.derniere')}</th>
                    <th scope="col" className="w-[8.75rem] px-3">{t('colonnes.prochaine')}</th>
                    <th scope="col" className="w-[9.375rem] px-3 pr-4">{t('colonnes.etat')}</th>
                  </tr>
                </thead>
                <tbody>
                  {lignes.map((x) => {
                    const ouverte = ouvertesEffectives.has(x.task);
                    return (
                      <LignePlanifiee
                        key={x.task}
                        ouverte={ouverte}
                        surBasculer={() => basculer(x.task)}
                        cellules={
                          <>
                            <td className="px-3 pl-4">
                              <span className="flex items-center gap-2">
                                <ChevronDown className={cn('size-4 flex-none text-muted-foreground transition-transform', !ouverte && '-rotate-90')} aria-hidden="true" />
                                <span className="min-w-0 truncate font-medium text-foreground">{nom(x)}</span>
                              </span>
                            </td>
                            <td className="truncate px-3 text-muted-foreground">{x.domain ? t(`domaines.${x.domain}`) : '—'}</td>
                            <td className="px-3 text-foreground">{cadence(x)}</td>
                            <td data-etat={x.state} className="truncate px-3 text-foreground tabular-nums data-[etat=failed]:text-destructive">
                              {derniere(x)}
                            </td>
                            <td data-testid="prochaine" data-etat={x.state} className="truncate px-3 text-foreground tabular-nums data-[etat=late]:text-warning">
                              {prochaine(x)}
                            </td>
                            <td className="px-3 pr-4">{etat(x)}</td>
                          </>
                        }
                        detail={
                          <div className="flex flex-wrap items-center gap-x-8 gap-y-2">
                            <span className="flex items-center gap-2">
                              <span className="text-muted-foreground">{t('detail.passages')}</span>
                              {x.recent_runs.length ? passages(x) : <span className="text-muted-foreground">—</span>}
                            </span>
                            <span>
                              <span className="text-muted-foreground">{t('detail.dureeMoyenne')} </span>
                              <span className="tabular-nums" data-testid="duree-moyenne">{duree(x)}</span>
                            </span>
                            <span className="min-w-0 truncate font-mono text-xs text-muted-foreground">{commandeDeTache(x.task)}</span>
                            {x.state === 'failed' ? (
                              <Geste geste={GESTE_SUPER_ADMIN}>
                                <Link href="/super-admin/system/jobs" className="flex items-center gap-0.5 font-medium text-primary hover:underline">
                                  {t('detail.voirLesEchecs')}
                                  <ChevronRight className="size-3.5" aria-hidden="true" />
                                </Link>
                              </Geste>
                            ) : null}
                          </div>
                        }
                      />
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {note}
        </div>
      </EtatDeLecture>
    </section>
  );
}

function LignePlanifiee({
  ouverte,
  surBasculer,
  cellules,
  detail,
}: {
  readonly ouverte: boolean;
  readonly surBasculer: () => void;
  readonly cellules: ReactNode;
  readonly detail: ReactNode;
}) {
  return (
    <>
      <tr
        data-testid="ligne-planifiee"
        aria-expanded={ouverte}
        tabIndex={0}
        onClick={surBasculer}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            surBasculer();
          }
        }}
        className={cn('h-11 cursor-pointer border-b border-border outline-none hover:bg-muted/40 focus-visible:bg-muted/50', ouverte && 'bg-primary/[0.04]')}
      >
        {cellules}
      </tr>
      {ouverte ? (
        <tr className="bg-muted/30" data-testid="detail-planifie">
          <td colSpan={6} className="border-b border-border py-3 pr-4 pl-[2.875rem] text-[0.8125rem]">
            {detail}
          </td>
        </tr>
      ) : null}
    </>
  );
}
