'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Timer } from 'lucide-react';
import { StatusBadge, type StatusTone } from '@/components/console';
import { DataTable, type DataTableColumn } from '@/components/console/DataTable';
import { EmptyState } from '@/components/feedback';
import { PuceDeFiltre } from '@/components/ui/puce-de-filtre';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { fetchScheduler } from '@/lib/queries/super-admin';
import type { ScheduledTask } from '@/types/super-admin';
// TCK-3073 — par son fichier : l'état de lecture de la console (« Réservé », ou gris avec « Réessayer »).
import { EtatDeLecture } from './briques/PageDeConsole';

/**
 * TCK-383 — le TON de chaque issue, et le repli qui compte autant que les quatre autres.
 *
 * Un statut inconnu (ligne écrite avant que le vocabulaire existe, ou statut ajouté côté API sans
 * que cet écran le sache) tombe en `neutral` et affiche sa valeur BRUTE. Le remplacer par « — »
 * effacerait l'information au lieu de l'avouer : c'est exactement le geste qui a fait passer
 * `finished` pour une mesure pendant trois mois.
 */
const TONS: Record<string, StatusTone> = {
  finished: 'success',
  failed: 'danger',
  skipped: 'neutral',
  running: 'info',
};

/**
 * Le scheduler Laravel nomme une commande par sa ligne de shell complète
 * (`'/opt/homebrew/…/php' 'artisan' invitations:expire`) : le chemin du binaire PHP est un
 * détail de la machine qui écrasait la colonne sur mobile. Seule la commande artisan est
 * rendue ; toute autre forme (classe de job, closure) reste affichée telle quelle.
 */
function libelleTache(tache: string): string {
  const artisan = /^'[^']*php[^']*' 'artisan' (.+)$/.exec(tache);
  return artisan ? `artisan ${artisan[1]}` : tache;
}

/**
 * TCK-3073 (décision 4c de l'audit 13) — **les échecs d'abord** : Échouée, En cours, Ignorée, Terminée, puis un statut
 * inconnu ou absent ; à rang égal, le nom. Une tâche en échec se lit en tête, sans trier ni chercher.
 */
const RANG: Record<string, number> = { failed: 0, running: 1, skipped: 2, finished: 3 };
const RANG_INCONNU = 4;

function rang(task: ScheduledTask): number {
  return task.last_status ? (RANG[task.last_status] ?? RANG_INCONNU) : RANG_INCONNU + 1;
}

export function trierEchecsDAbord(tasks: readonly ScheduledTask[]): ScheduledTask[] {
  return [...tasks].sort((a, b) => rang(a) - rang(b) || libelleTache(a.task).localeCompare(libelleTache(b.task)));
}

type Filtre = 'toutes' | 'echec';

export function ScheduledTaskTable() {
  const t = useTranslations('superAdmin.scheduler');
  const fmt = useFormatteurs();
  const [filtre, setFiltre] = useState<Filtre>('toutes');
  const query = useQuery({
    queryKey: ['super-admin', 'scheduler'],
    queryFn: fetchScheduler,
    refetchInterval: 30_000,
  });

  const toutes = trierEchecsDAbord(query.data?.data ?? []);
  const enEchec = toutes.filter((task) => task.last_status === 'failed');
  const tasks = filtre === 'echec' ? enEchec : toutes;

  const statut = (task: ScheduledTask) =>
    task.last_status ? (
      <StatusBadge
        label={t.has(`status.${task.last_status}`) ? t(`status.${task.last_status}`) : task.last_status}
        tone={TONS[task.last_status] ?? 'neutral'}
        data-testid="scheduler-status"
      />
    ) : (
      <span className="text-muted-foreground">{t('statusUnknown')}</span>
    );
  // `!== null` et non la véracité : une tâche mesurée à 0 ms rendait « — », c'est-à-dire « jamais mesurée ». Le
  // tiret dit l'ABSENCE de mesure, et rien d'autre (TCK-801).
  const duree = (task: ScheduledTask) =>
    task.average_duration_ms !== null ? t('durationMs', { ms: fmt.nombre(task.average_duration_ms) }) : '—';

  // TCK-3073 — Tâche · Statut · Dernière exécution · Durée moyenne sur 7 jours : le statut en 2ᵉ position.
  const columns: DataTableColumn<ScheduledTask>[] = [
    {
      id: 'task',
      header: t('colTask'),
      className: 'min-w-56 font-mono text-xs break-all text-foreground',
      cell: (task) => libelleTache(task.task),
    },
    { id: 'status', header: t('colStatus'), cell: statut },
    {
      id: 'lastRun',
      header: t('colLastRun'),
      className: 'whitespace-nowrap text-muted-foreground tabular-nums',
      cell: (task) => fmt.dateTime(task.last_run_at),
    },
    {
      id: 'avgDuration',
      header: t('colAvgDuration'),
      className: 'whitespace-nowrap text-muted-foreground tabular-nums',
      cell: duree,
    },
  ];

  const vide = toutes.length === 0;

  return (
    <section className="space-y-4">
      {/* TCK-3073 — une lecture en échec n'est jamais « aucune tâche » : gris, « Réessayer » (ou « Réservé » sur un
          refus de niveau). Une relecture en échec n'efface pas une table déjà lue. */}
      <EtatDeLecture
        chargement={query.isPending}
        erreur={query.data ? null : query.error}
        onRetry={() => void query.refetch()}
        lignesDeSquelette={3}
        classeDeLigne="h-8"
        vide={vide}
        etatVide={
          <EmptyState
            icon={<Timer className="size-8" aria-hidden="true" />}
            title={t('empty_title')}
            description={t('empty_description')}
          />
        }
      >
        <div className="space-y-3">
          <div role="group" aria-label={t('filtre.libelle')} className="flex flex-wrap gap-2">
            <PuceDeFiltre taille="sm" active={filtre === 'toutes'} onClick={() => setFiltre('toutes')}>
              {t('filtre.toutes')}
            </PuceDeFiltre>
            <PuceDeFiltre taille="sm" active={filtre === 'echec'} onClick={() => setFiltre('echec')}>
              {t('filtre.enEchec', { count: enEchec.length })}
            </PuceDeFiltre>
          </div>
          <DataTable
            caption={t('tableCaption')}
            columns={columns}
            rows={tasks}
            rowKey={(task) => task.task}
            // TCK-3073 — au téléphone, une ligne : le nom tronqué AVANT la pastille, la pastille à droite et toujours
            // visible ; la dernière exécution et la durée en dessous.
            carteMobile={(task) => (
              <div className="space-y-1" data-testid="scheduler-carte">
                <div className="flex items-center gap-3">
                  <span className="min-w-0 flex-1 truncate font-mono text-xs text-foreground" title={libelleTache(task.task)}>
                    {libelleTache(task.task)}
                  </span>
                  <span className="shrink-0">{statut(task)}</span>
                </div>
                <p className="text-xs text-muted-foreground tabular-nums">
                  {fmt.dateTime(task.last_run_at)} · {duree(task)}
                </p>
              </div>
            )}
            emptyState={
              <EmptyState
                className="border-0"
                icon={<Timer className="size-8" aria-hidden="true" />}
                title={t('aucuneEnEchec')}
              />
            }
          />
        </div>
      </EtatDeLecture>
    </section>
  );
}
