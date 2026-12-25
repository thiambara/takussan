'use client';

import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { LectureIndisponible } from '@/components/admin/super/briques/LectureIndisponible';
import { PastilleDeNiveau } from '@/components/admin/super/briques/PastilleDeNiveau';
import { usePlatformAbilities } from '@/components/admin/super/PlatformAbilitiesProvider';
import { useAuth } from '@/context/AuthContext';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { optionsAccueilConsole } from '@/lib/queries/accueil-console-cles';

import { ActionsDeLEquipe } from './ActionsDeLEquipe';
import { ATraiter } from './ATraiter';
import { BandeauSante } from './BandeauSante';
import { CarteRapports, CeMois, CeMoisTelephone, LigneRapportsTelephone } from './CeMois';
import { useLienPermis } from './liens';

/**
 * TCK-3038 (ADR-0142 § 6) — l'accueil de la console, approche A de la maquette `console-accueil` : en cinq secondes,
 * si la plateforme va bien (bandeau), ce qui attend le geste de l'opérateur du plus urgent au moins urgent (« À
 * traiter »), comment va le mois (« Ce mois »), et ce que l'équipe vient de faire.
 *
 * UNE lecture (`GET /api/admin/console/home`), amorcée par la page serveur. Chaque section n'est rendue que si l'API
 * l'a rendue (elle OMET ce que le niveau ne porte pas), et chaque lien passe par l'inventaire (`useLienPermis`) :
 * rien ne mène à un refus. L'ordre « ce qui attend avant les chiffres » (TCK-360) est tenu.
 */
export function AccueilDeConsole() {
  const t = useTranslations('superAdmin.accueil');
  const f = useFormatteurs();
  const { user } = useAuth();
  const { level } = usePlatformAbilities();
  const lecture = useQuery(optionsAccueilConsole);
  const accueil = lecture.data;
  const chargement = lecture.isPending;
  const prenom = typeof user?.first_name === 'string' && user.first_name.trim() !== '' ? user.first_name.trim() : null;

  const lienRapports = useLienPermis('/super-admin/reports');
  const [maintenant] = useState(() => new Date());

  return (
    <div className="mx-auto max-w-[1280px] space-y-5 md:space-y-6" data-testid="accueil-console">
      <div className="flex flex-wrap items-end gap-x-4 gap-y-0.5 max-md:mb-2.5">
        <h1 className="font-display text-affiche-22 font-semibold leading-normal tracking-[-0.025em] md:text-affiche-26 md:leading-[1.15]">
          {prenom ? t('salut', { prenom }) : t('salutSansNom')}
        </h1>
        <p className="flex items-center gap-1 pb-0.5 text-ui text-muted-foreground md:gap-2">
          <span>{f.date(maintenant, { dateStyle: undefined, weekday: 'long', day: 'numeric', month: 'long' })}</span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">{accueil ? t('aJour', { heure: f.heure(accueil.generated_at) }) : t('miseAJour')}</span>
          {level ? <PastilleDeNiveau niveau={level} className="max-md:hidden" /> : null}
        </p>
      </div>

      {lecture.isError && !accueil ? (
        <LectureIndisponible onRetry={() => void lecture.refetch()} />
      ) : (
        <>
          <BandeauSante accueil={accueil} chargement={chargement} />

          {accueil && accueil.queues === undefined ? (
            // Le `viewer` : aucune file ne relève de ses gestes — à leur place, les rapports qu'il vient lire.
            <div className="grid items-start gap-6 xl:grid-cols-3">
              {accueil.month ? (
                <div className="xl:col-span-2">
                  <CeMois mois={accueil.month} deuxColonnes className="max-md:hidden" />
                  <CeMoisTelephone mois={accueil.month} className="md:hidden" />
                  {/* Au téléphone (maquette a-4), les rapports tiennent en une ligne sous « Ce mois ». */}
                  {lienRapports ? <LigneRapportsTelephone href={lienRapports} className="mt-3 md:hidden" /> : null}
                </div>
              ) : null}
              {lienRapports ? <CarteRapports href={lienRapports} className="max-md:hidden" /> : null}
            </div>
          ) : (
            <>
              <div className="grid items-start gap-6 xl:grid-cols-3">
                <div className="min-w-0 xl:col-span-2">
                  <ATraiter files={accueil?.queues} chargement={chargement} generatedAt={accueil?.generated_at} onRetry={() => void lecture.refetch()} />
                </div>
                {chargement || accueil?.month ? (
                  <div className="min-w-0">
                    <CeMois mois={accueil?.month} chargement={chargement} className="max-md:hidden" />
                    {accueil?.month ? <CeMoisTelephone mois={accueil.month} className="md:hidden" /> : null}
                  </div>
                ) : null}
              </div>
              {accueil?.team_actions ? <ActionsDeLEquipe actions={accueil.team_actions} /> : null}
            </>
          )}
        </>
      )}
    </div>
  );
}
