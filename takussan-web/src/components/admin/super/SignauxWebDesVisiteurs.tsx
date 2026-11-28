'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Gauge } from 'lucide-react';

import { StatusBadge, type StatusTone } from '@/components/console';
import { DataTable, type DataTableColumn } from '@/components/console/DataTable';
import { EmptyState } from '@/components/feedback';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import {
  CLES_SIGNAUX_WEB,
  fetchSignauxWeb,
  type LigneDeSignauxWeb,
  type NoteDeSignal,
} from '@/lib/queries/super-admin-web-vitals';

/**
 * TCK-3025 (ADR-0141 § 6) — ce que vivent les visiteurs du site public : une ligne par gabarit,
 * LCP / INP / CLS en 75ᵉ centile avec leur note, au téléphone et au bureau, sur 7 ou 28 jours.
 * Un tableau dense, pas de graphique au premier lot (direction du ticket).
 */

/** L'ordre des gabarits : celui du parcours d'un visiteur. Un gabarit inconnu suit, sous sa valeur brute. */
const GABARITS = ['home', 'list', 'property', 'place', 'guide', 'index', 'agency', 'agent', 'other'];
const METRIQUES = ['LCP', 'INP', 'CLS'] as const;
const APPAREILS = ['mobile', 'desktop'] as const;
const FENETRES = [7, 28] as const;
type Fenetre = (typeof FENETRES)[number];

const TONS: Record<NoteDeSignal, StatusTone> = {
  good: 'success',
  'needs-improvement': 'attention',
  poor: 'danger',
};

interface Ligne {
  readonly template: string;
  readonly cellules: ReadonlyMap<string, LigneDeSignauxWeb>;
}

function regrouper(rows: readonly LigneDeSignauxWeb[]): Ligne[] {
  const parGabarit = new Map<string, Map<string, LigneDeSignauxWeb>>();
  for (const row of rows) {
    const cellules = parGabarit.get(row.template) ?? new Map<string, LigneDeSignauxWeb>();
    cellules.set(`${row.metric}:${row.device}`, row);
    parGabarit.set(row.template, cellules);
  }
  const rang = (g: string) => (GABARITS.includes(g) ? GABARITS.indexOf(g) : GABARITS.length);
  return [...parGabarit.entries()]
    .sort(([a], [b]) => rang(a) - rang(b) || a.localeCompare(b))
    .map(([template, cellules]) => ({ template, cellules }));
}

export function SignauxWebDesVisiteursTable() {
  const t = useTranslations('superAdmin.webVitals');
  const fmt = useFormatteurs();
  const [fenetre, setFenetre] = useState<Fenetre>(28);
  const query = useQuery({ queryKey: CLES_SIGNAUX_WEB.tout, queryFn: fetchSignauxWeb });

  const lignes = regrouper(query.data?.data.rows ?? []);

  function valeur(metric: string, v: number): string {
    if (metric === 'CLS') return fmt.nombre(v, { maximumFractionDigits: 2, minimumFractionDigits: 2 });
    return v >= 1000
      ? t('secondes', { valeur: fmt.nombre(v / 1000, { maximumFractionDigits: 1, minimumFractionDigits: 1 }) })
      : t('millisecondes', { valeur: fmt.nombre(Math.round(v)) });
  }

  function cellule(ligne: Ligne, metric: string, device: string) {
    const row = ligne.cellules.get(`${metric}:${device}`);
    const p75 = row ? (fenetre === 7 ? row.p75_7d : row.p75_28d) : null;
    const note = row ? (fenetre === 7 ? row.rating_7d : row.rating_28d) : null;
    const echantillons = row ? (fenetre === 7 ? row.samples_7d : row.samples_28d) : 0;
    if (p75 === null) return <span className="text-muted-foreground">—</span>;

    return (
      <div className="flex flex-col items-start gap-1" data-testid={`p75-${ligne.template}-${metric}-${device}`}>
        <span className="font-medium tabular-nums text-foreground">{valeur(metric, p75)}</span>
        {note ? <StatusBadge label={t(`note.${note}`)} tone={TONS[note]} /> : null}
        <span className="text-xs text-muted-foreground tabular-nums">
          {t('echantillons', { nombre: echantillons })}
        </span>
      </div>
    );
  }

  const columns: DataTableColumn<Ligne>[] = [
    {
      id: 'template',
      header: t('colGabarit'),
      className: 'min-w-36 align-top',
      cell: (ligne) => (
        <span className="font-medium text-foreground">
          {t.has(`gabarit.${ligne.template}`) ? t(`gabarit.${ligne.template}`) : ligne.template}
        </span>
      ),
    },
    ...METRIQUES.flatMap((metric) =>
      APPAREILS.map(
        (device): DataTableColumn<Ligne> => ({
          id: `${metric}-${device}`,
          header: t('colonne', { metrique: metric, appareil: t(`appareil.${device}`) }),
          className: 'min-w-28 align-top whitespace-nowrap',
          cell: (ligne) => cellule(ligne, metric, device),
        }),
      ),
    ),
  ];

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-prose text-sm text-muted-foreground">{t('explication')}</p>
        <div className="flex gap-2" role="group" aria-label={t('fenetre')}>
          {FENETRES.map((jours) => (
            <Button
              key={jours}
              type="button"
              size="sm"
              variant={fenetre === jours ? 'default' : 'outline'}
              aria-pressed={fenetre === jours}
              onClick={() => setFenetre(jours)}
            >
              {t('jours', { jours })}
            </Button>
          ))}
        </div>
      </div>
      <div className="overflow-x-auto">
        <DataTable
          caption={t('legende', { jours: fenetre })}
          columns={columns}
          rows={lignes}
          rowKey={(ligne) => ligne.template}
          emptyState={
            query.isLoading ? (
              <div className="space-y-2 p-4" aria-busy="true">
                <Skeleton className="h-6 w-full" />
                <Skeleton className="h-6 w-full" />
                <Skeleton className="h-6 w-2/3" />
              </div>
            ) : (
              <EmptyState
                className="border-0"
                icon={<Gauge className="size-8" aria-hidden="true" />}
                title={query.isError ? t('erreur') : t('vide_titre')}
                description={query.isError ? undefined : t('vide_description')}
              />
            )
          }
        />
      </div>
    </section>
  );
}
