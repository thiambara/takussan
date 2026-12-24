'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Newspaper, Plus } from 'lucide-react';

import { LectureIndisponible, PageDeConsole } from '@/components/admin/super/briques';
import { EmptyState } from '@/components/feedback';
import { Button } from '@/components/ui/button';
import { RADAR_LISTING_STAGES } from '@/types/radar';

import { estVueParDefaut } from './annonces/vue';
import { BandeauDuRadar } from './BandeauDuRadar';
import { RadarIntakeSheet } from './RadarIntakeSheet';
import { RadarWorkList, useAnnoncesDuRadar } from './RadarWorkList';

/**
 * TCK-2386 (ADR-0077) — l'écran des annonces du Radar ; TCK-3065 (audit 12, chantier C ; maquette
 * `console-f12-annonces` a) — dans `PageDeConsole` : « Annonces », « + Saisir des annonces », le parcours en
 * compteurs-filtres sous l'en-tête (plus de `NavigationDuRadar` : la colonne porte les espaces du Radar, décision 2a),
 * puis la liste. Au téléphone, « Saisir des annonces » en bouton plein au bas de l'écran.
 *
 * ⚠ Aucune garde ICI : la garde de page serveur (`garderPageDeConsole`, `page.tsx`) et celle de la coque écartent
 * l'opérateur sans `platform.radar.operate` AVANT que ce composant ne monte — c'est elle que l'ablation d'AC7 éprouve.
 * Un geste retiré en cours de route rend « Réservé » par la lecture (`PageDeConsole`, 403).
 */
export function RadarConsole() {
  const t = useTranslations('superAdmin.pages.radar');
  const [saisie, setSaisie] = useState(false);
  const annonces = useAnnoncesDuRadar();
  const { liste, tableau, vue } = annonces;

  const compteurs = tableau.data?.data;
  // Rien du tout au Radar : le vide d'accueil, sans bandeau ni filtres (maquette, état « Vide »).
  const aucuneAnnonce =
    compteurs !== undefined && estVueParDefaut(vue) && RADAR_LISTING_STAGES.every((s) => (compteurs.stages[s] ?? 0) === 0);
  const enPanne = liste.isError;

  const bouton = (
    <Button type="button" onClick={() => setSaisie(true)}>
      <Plus className="size-4" aria-hidden="true" />
      {t('openIntake')}
    </Button>
  );

  const bandeau = tableau.isError ? (
    <LectureIndisponible quoi="compte" onRetry={() => void tableau.refetch()} />
  ) : (
    <BandeauDuRadar compteurs={compteurs} chargement={tableau.isPending} filtre={vue.filtre} onFiltre={(filtre) => annonces.changer({ filtre })} />
  );

  return (
    <>
      <PageDeConsole
        title={t('annonces.title')}
        description={t('subtitle')}
        actions={<div className="max-md:hidden">{bouton}</div>}
        sousNavigation={enPanne || aucuneAnnonce ? undefined : bandeau}
        className="max-md:pb-24"
        lecture={{
          chargement: liste.isPending || tableau.isPending,
          erreur: liste.error,
          donnee: liste.data,
          panne: 'radar',
          onRetry: () => {
            void liste.refetch();
            void tableau.refetch();
          },
          vide: aucuneAnnonce && liste.isSuccess && liste.data.data.length === 0,
          etatVide: (
            <EmptyState
              icon={<Newspaper className="size-6" aria-hidden="true" />}
              title={t('empty.title')}
              description={t('empty.description')}
              action={bouton}
            />
          ),
          lignesDeSquelette: 6,
          classeDeLigne: 'h-10',
        }}
      >
        <RadarWorkList annonces={annonces} />
      </PageDeConsole>
      <div className="fixed inset-x-0 bottom-[var(--barre-onglets-hauteur)] z-20 border-t border-border bg-card px-4 py-3 md:hidden">
        <Button type="button" className="h-11 w-full" onClick={() => setSaisie(true)} data-testid="radar-saisir-telephone">
          <Plus className="size-4" aria-hidden="true" />
          {t('openIntake')}
        </Button>
      </div>
      <RadarIntakeSheet open={saisie} onOpenChange={setSaisie} />
    </>
  );
}
