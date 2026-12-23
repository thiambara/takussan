'use client';

import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';

import { usePeutAgir } from '@/components/admin/super/briques/Geste';
import { SousNavigation } from '@/components/admin/super/briques/SousNavigation';
import type { ApiError } from '@/lib/api';
import { fetchRadarDashboard, radarKeys } from '@/lib/queries/radar';
import type { RadarDashboardResponse } from '@/types/radar';

/**
 * Les cinq espaces du Radar, dans l'ordre de TCK-2461 / TCK-2469 : des ADRESSES de l'inventaire, dont la
 * `SousNavigation` lit libellé et geste. « Collecte » est une entrée (courante sur ses onglets, révisions comprises),
 * « Cibles » un onglet de Collecte (ADR-0142 § 4 amendé, audit 12 décision 2a) — le regroupement visuel en « Collecte
 * à trois onglets » revient à la famille 12.
 */
const ESPACES_DU_RADAR = [
  '/super-admin/radar',
  '/super-admin/radar/advertisers',
  '/super-admin/radar/targets',
  '/super-admin/radar/collecte',
  '/super-admin/radar/observatory',
] as const;

/**
 * TCK-3037 — la navigation du Radar, sur la brique `SousNavigation` (elle remplace `RadarNav`, TCK-2461) : les cinq
 * espaces d'un clic, l'espace courant marqué, et la pastille des relances dues sur « Annonceurs » — même lecture que
 * les compteurs de la liste de travail, partie seulement si l'opérateur porte le geste du Radar.
 */
export function NavigationDuRadar() {
  const tRadar = useTranslations('superAdmin.pages.radar');
  const tNav = useTranslations('superAdmin.pages.radar.nav');
  const autorise = usePeutAgir('platform.radar.operate');
  const tableau = useQuery<RadarDashboardResponse, ApiError>({
    queryKey: radarKeys.dashboard(),
    queryFn: fetchRadarDashboard,
    staleTime: 10_000,
    enabled: autorise,
  });
  const relancesDues = tableau.data?.data.follow_ups_due ?? 0;

  const pastille =
    relancesDues > 0 ? (
      <span
        className="rounded-full bg-primary px-1.5 text-xs font-semibold text-primary-foreground tabular-nums"
        title={tRadar('followUpsDue', { count: relancesDues })}
        data-testid="radar-relances-dues"
      >
        <span aria-hidden="true">{relancesDues}</span>
        <span className="sr-only">{tRadar('followUpsDue', { count: relancesDues })}</span>
      </span>
    ) : null;

  return (
    <SousNavigation
      onglets={ESPACES_DU_RADAR}
      aria={tNav('aria')}
      pastilles={{ '/super-admin/radar/advertisers': pastille }}
    />
  );
}
