'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';

import { usePlatformAbilities } from '@/components/admin/super/PlatformAbilitiesProvider';
import { EtatDeLecture, PageDeConsole } from '@/components/admin/super/briques/PageDeConsole';
import { PastilleDeNiveau } from '@/components/admin/super/briques/PastilleDeNiveau';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useMatchesMedia } from '@/hooks/useMatchesMedia';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { fetchAdminReportMonth } from '@/lib/queries/super-admin';
import { REQUETE_SOUS_MD } from '@/lib/seuils-d-ecran';

import { BandeauDuMois } from './BandeauDuMois';
import { CohortHeatmap } from './CohortHeatmap';
import { FournisseurDExport, type ExportDeclare } from './ExportDuRapport';
import { FunnelChart } from './FunnelChart';
import { GrowthChart } from './GrowthChart';
import { moisCourant, moisDecale, useLibelleDeMois } from './mois';
import { ReportExportButton } from './ReportExportButton';
import { RevenueChart } from './RevenueChart';

type Tab = 'revenue' | 'growth' | 'cohorts' | 'funnel';

/** TCK-3047 — l'ordre de la maquette : Revenu · Croissance · Fidélité des agences · Parcours de location. */
const TABS: readonly Tab[] = ['revenue', 'growth', 'cohorts', 'funnel'];
/** L'onglet de défaut, hors de l'URL. */
const DEFAUT: Tab = 'revenue';

/**
 * Chaque panneau ne rend son graphique QUE lorsqu'il est actif.
 *
 * `<TabsContent>` monte ses enfants même caché, et les quatre graphiques déclenchent chacun leur
 * requête au montage : rendre les quatre en même temps ferait quatre appels réseau là où l'ancien
 * rendu conditionnel en faisait un. Le montage conditionnel préserve donc le comportement mesuré.
 */
const PANELS: Record<Tab, () => React.JSX.Element> = {
  revenue: RevenueChart,
  growth: GrowthChart,
  cohorts: CohortHeatmap,
  funnel: FunnelChart,
};

/** Les douze derniers mois, le courant en tête. */
const MOIS_PROPOSES = 12;

function isTab(value: string | undefined): value is Tab {
  return TABS.some((entry) => entry === value);
}

/**
 * TCK-3047 — **Rapports** : le rapport du mois en tête (revenu de la plateforme ventilé, encaissé, agences, biens),
 * puis quatre onglets. La même page pour les trois niveaux ; la pastille du niveau pour Lecture et Support.
 *
 * TCK-595 — `initialTab` vient de `?tab=` (lu par la page serveur) : la tuile de l'accueil mène à l'onglet des
 * revenus. Une valeur inconnue est ignorée. P168.05 — le changement d'onglet s'écrit dans `?tab=` par
 * `router.replace`, le défaut hors de l'URL : un rechargement rend l'onglet choisi. Le défaut est désormais Revenu
 * (premier onglet de la maquette) ; `?tab=growth` rouvre Croissance.
 */
export function ReportingShell({ initialTab }: { readonly initialTab?: string } = {}) {
  const t = useTranslations('reporting');
  const tPage = useTranslations('superAdmin.pages.reports');
  const telephone = useMatchesMedia(REQUETE_SOUS_MD);
  const fmt = useFormatteurs();
  const libelleDeMois = useLibelleDeMois();
  const { level } = usePlatformAbilities();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [tab, setTabState] = useState<Tab>(isTab(initialTab) ? initialTab : DEFAUT);
  const [courant] = useState(() => moisCourant());
  const [mois, setMois] = useState(courant);
  const [comparer, setComparer] = useState(false);
  const [exportDeclare, setExportDeclare] = useState<ExportDeclare | null>(null);

  const lecture = useQuery({
    queryKey: ['super-admin', 'reports', 'month', mois],
    queryFn: () => fetchAdminReportMonth(mois === courant ? undefined : mois),
  });
  const rapport = lecture.data?.data;

  const setTab = (next: Tab) => {
    setTabState(next);
    const params = new URLSearchParams(searchParams.toString());
    if (next === DEFAUT) {
      params.delete('tab');
    } else {
      params.set('tab', next);
    }
    const qs = params.toString();
    router.replace(qs ? `?${qs}` : '?');
  };

  const moisProposes = Array.from({ length: MOIS_PROPOSES }, (_, i) => {
    const cle = moisDecale(courant, -i);
    return { value: cle, label: libelleDeMois(cle, 'long') };
  });
  const moisPrecedent = libelleDeMois(moisDecale(mois, -1), 'long').replace(/\s\d{4}$/, '').toLocaleLowerCase();

  const sousTitre = (
    <span className="flex flex-wrap items-center gap-2">
      {rapport ? tPage('subtitle', { heure: fmt.heure(rapport.generated_at) }) : tPage('subtitleLoading')}
      {level && level !== 'super_admin' ? <PastilleDeNiveau niveau={level} /> : null}
    </span>
  );

  const choixDuMois = (
    <Select value={mois} onValueChange={(value) => value && setMois(value)} items={moisProposes}>
      <SelectTrigger className="data-[size=default]:h-9 max-md:data-[size=default]:h-8" aria-label={t('month.label')}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {moisProposes.map((option) => (
          <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  const actions = (
    <>
      {choixDuMois}
      <label className="inline-flex h-[2rem] items-center gap-2 rounded-md border border-border bg-card px-2.5 text-ui max-md:hidden">
        <Switch checked={comparer} onCheckedChange={setComparer} />
        {t('month.compare', { mois: moisPrecedent })}
      </label>
      {/* Clôture 2026-12-04 — la maquette du téléphone n'a pas « Exporter » (un fichier se lit depuis un ordinateur). */}
      {exportDeclare ? (
        <span className="contents max-md:hidden">
          <ReportExportButton report={exportDeclare.report} params={exportDeclare.params} />
        </span>
      ) : null}
    </>
  );

  // L'en-tête en objet : la garde `aucun-title-porteur-de-donnee` (TCK-361) lit tout attribut `title` de ce dossier
  // comme une infobulle native ; celui-ci est le titre de la page, pas une infobulle.
  // Au téléphone (maquette `console-f10-rapports`), ni sous-titre, ni actions, ni sous-navigation : le mois et
  // l'heure de mise à jour passent sur une ligne en tête du contenu.
  const entete = telephone ? { title: tPage('title') } : { title: tPage('title'), description: sousTitre, actions };

  return (
    // Maquette `console-f10-rapports` : 14,4 px (×0,9) de la sous-navigation au bandeau du mois, et non 18.
    <PageDeConsole {...entete} sousNavigation={!telephone} className="md:space-y-4">
      {telephone ? (
        <div className="flex items-center justify-between gap-3" data-testid="rapports-ligne-du-mois">
          {choixDuMois}
          <span className="flex items-center gap-2 text-ui text-muted-foreground tabular-nums">
            {rapport ? tPage('aJour', { heure: fmt.heure(rapport.generated_at) }) : null}
            {level && level !== 'super_admin' ? <PastilleDeNiveau niveau={level} /> : null}
          </span>
        </div>
      ) : null}
      <EtatDeLecture
        chargement={lecture.isLoading}
        erreur={lecture.error}
        donnee={lecture.data}
        onRetry={() => void lecture.refetch()}
        quoi="compte"
        lignesDeSquelette={1}
        classeDeLigne="h-36 rounded-xl"
      >
        {rapport ? <BandeauDuMois mois={rapport} comparer={comparer} /> : <Skeleton className="h-36 rounded-xl" />}
      </EtatDeLecture>

      <FournisseurDExport declarer={setExportDeclare}>
        <Tabs
          value={tab}
          onValueChange={(value) => {
            if (isTab(value as string)) setTab(value as Tab);
          }}
          className="mt-6 gap-4"
        >
          <TabsList
            variant="line"
            aria-label={t('tabsAria')}
            className="sticky top-0 z-10 w-full justify-start overflow-x-auto bg-background group-data-horizontal/tabs:h-auto md:static md:w-fit md:bg-transparent"
          >
            {TABS.map((entry) => (
              <TabsTrigger key={entry} value={entry} className="flex-none text-onglet">
                {t(`tabs.${entry}`)}
              </TabsTrigger>
            ))}
          </TabsList>

          {TABS.map((entry) => {
            const Panel = PANELS[entry];
            return (
              <TabsContent key={entry} value={entry}>
                {tab === entry ? <Panel /> : null}
              </TabsContent>
            );
          })}
        </Tabs>
      </FournisseurDExport>
    </PageDeConsole>
  );
}
