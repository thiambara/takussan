'use client';

import { useTranslations } from 'next-intl';

import { PageDeConsole } from '@/components/admin/super/briques';
import { ONGLETS_DE_PAGE } from '@/components/console/PageHeader';
import { useVueDansLUrl, valeurBornee } from '@/hooks/useVueDansLUrl';
import { cn } from '@/lib/utils';

import { ClassementAnnonceurs } from './ClassementAnnonceurs';
import { MarcheRadar } from './MarcheRadar';

export const ONGLETS_DE_L_OBSERVATOIRE = ['advertisers', 'market'] as const;
export type OngletDeLObservatoire = (typeof ONGLETS_DE_L_OBSERVATOIRE)[number];

/** Les clés de l'adresse propres à chaque onglet : changer d'onglet les retire (une vue ne survit pas à l'autre). */
const CLES_DES_ONGLETS = ['q', 'nature', 'page', 'since', 'type', 'contract', 'site'] as const;

/**
 * TCK-2393 (ADR-0083) — l'observatoire du Radar : le classement des annonceurs (l'outil commercial) et le marché (les
 * agrégats anonymes). TCK-3068 (audit 12, chantier F ; maquette `console-f12-observatoire` a) — la quatrième entrée
 * de la famille Radar, sous `PageDeConsole` : l'onglet et les filtres vivent dans l'adresse
 * (`?tab=advertisers|market&q=…&nature=…&since=…&type=…&contract=…&site=…&page=…`), et seul l'onglet actif est monté :
 * celui qu'on ne regarde pas ne fait aucune requête.
 *
 * ⚠ Aucune garde ICI : la garde de page serveur (`garderPageDeConsole`) et celle de la coque écartent l'opérateur sans
 * `platform.radar.operate` AVANT que ce composant ne monte — « Réservé », et aucune lecture.
 */
export function RadarObservatoire() {
  const t = useTranslations('superAdmin.pages.radar.observatory');
  const { params, remplacer } = useVueDansLUrl();
  const onglet: OngletDeLObservatoire = valeurBornee(params, 'tab', ONGLETS_DE_L_OBSERVATOIRE) ?? 'advertisers';

  const choisir = (suivant: OngletDeLObservatoire) => {
    if (suivant === onglet) return;
    remplacer({ tab: suivant === 'advertisers' ? null : suivant, ...Object.fromEntries(CLES_DES_ONGLETS.map((c) => [c, null])) });
  };

  const onglets = (
    <div
      role="tablist"
      aria-label={t('tabsAria')}
      data-testid="radar-observatoire-onglets"
      {...ONGLETS_DE_PAGE}
      className="-mx-4 flex gap-2 overflow-x-auto px-4 py-3 [scrollbar-width:none] max-md:bg-background md:mx-0 md:gap-6 md:border-b md:border-border md:px-0 md:py-0"
    >
      {ONGLETS_DE_L_OBSERVATOIRE.map((o) => {
        const actif = o === onglet;
        return (
          <button
            key={o}
            type="button"
            role="tab"
            id={`radar-observatoire-onglet-${o}`}
            aria-selected={actif}
            aria-controls="radar-observatoire-panneau"
            tabIndex={actif ? 0 : -1}
            onClick={() => choisir(o)}
            onKeyDown={(e) => {
              if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
              const autre = ONGLETS_DE_L_OBSERVATOIRE.find((x) => x !== o) ?? o;
              choisir(autre);
              document.getElementById(`radar-observatoire-onglet-${autre}`)?.focus();
            }}
            className={cn(
              // Maquette : puces au téléphone (l'onglet actif en encre pleine), onglets soulignés dès `md`.
              'relative inline-flex h-10 flex-none items-center rounded-full border px-4 text-sm font-medium whitespace-nowrap outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring md:h-auto md:rounded-sm md:border-0 md:px-0 md:pb-3 md:text-[0.875rem]',
              actif
                ? 'border-foreground bg-foreground text-background md:bg-transparent md:text-foreground md:after:absolute md:after:inset-x-0 md:after:-bottom-px md:after:h-0.5 md:after:bg-primary'
                : 'border-border bg-card text-foreground md:bg-transparent md:text-muted-foreground md:hover:text-foreground',
            )}
          >
            {t(`tabs.${o}`)}
          </button>
        );
      })}
    </div>
  );

  return (
    <PageDeConsole title={t('title')} description={t('subtitle')} sousNavigation={onglets}>
      <div id="radar-observatoire-panneau" role="tabpanel" aria-labelledby={`radar-observatoire-onglet-${onglet}`}>
        {onglet === 'advertisers' ? <ClassementAnnonceurs /> : <MarcheRadar />}
      </div>
    </PageDeConsole>
  );
}
