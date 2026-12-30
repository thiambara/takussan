'use client';

import { useTranslations } from 'next-intl';

import { usePeutAgir } from '@/components/admin/super/briques/Geste';

import { useSourcesDeLaCollecte } from './lectures';
import { LigneDuSite } from './LigneDuSite';
import { PassagesDeLaCollecte } from './PassagesDeLaCollecte';
import { SyntheseDeLaCollecte } from './SyntheseDeLaCollecte';
import { PageDeLaCollecte } from './TeteDeLaCollecte';

const ID_NOTE_OPERATEUR = 'radar-collecte-note-operateur';

/**
 * TCK-2392 (ADR-0077 §10) — l'onglet « Sites » de Collecte ; TCK-3067 (audit 12, chantier E, maquette
 * `console-f12-collecte` a) — sous la tête commune (état du mécanisme, trois onglets) : la synthèse des 7 derniers jours,
 * une ligne par site (dépliable sur ses réglages au `super_admin`), puis la table des passages.
 *
 * ⚠ Aucune garde ICI : la garde de page serveur (`garderPageDeConsole`) et celle de la coque écartent l'opérateur sans
 * `platform.radar.operate` AVANT que ce composant ne monte (AC2). Allumer, régler et lancer : `platform.radar.publish`.
 *
 * ADR-0080 — allumer un site fait de l'opérateur celui au nom duquel l'IA est appelée : la note le dit AVANT le geste,
 * et « Allumer » la désigne (`aria-describedby`).
 */
export function RadarCollecte() {
  const t = useTranslations('superAdmin.pages.radar.crawl');
  const tC = useTranslations('superAdmin.pages.radar.collecte.sites');
  const regle = usePeutAgir('platform.radar.publish');
  const sources = useSourcesDeLaCollecte();

  return (
    <PageDeLaCollecte
      onglet="sites"
      lecture={{
        chargement: sources.isPending,
        erreur: sources.error,
        donnee: sources.data,
        onRetry: () => void sources.refetch(),
        lignesDeSquelette: 3,
        classeDeLigne: 'h-14',
      }}
    >
      <div className="space-y-6">
        <SyntheseDeLaCollecte />

        <section aria-labelledby="radar-collecte-sites" className="space-y-2">
          <h2 id="radar-collecte-sites" className="text-detail font-semibold tracking-[0.06em] text-muted-foreground uppercase">
            {t('sourcesHeading')}
          </h2>
          <ul className="rounded-xl border border-border bg-card" aria-label={tC('listLabel')}>
            {(sources.data?.data ?? []).map((source) => (
              <LigneDuSite key={source.site} source={source} idNoteOperateur={ID_NOTE_OPERATEUR} />
            ))}
          </ul>
          {regle ? (
            <p id={ID_NOTE_OPERATEUR} className="text-detail text-pretty text-muted-foreground" data-testid="radar-collecte-note-operateur">
              {t('offNote')}
            </p>
          ) : null}
        </section>

        <PassagesDeLaCollecte />
      </div>
    </PageDeLaCollecte>
  );
}
