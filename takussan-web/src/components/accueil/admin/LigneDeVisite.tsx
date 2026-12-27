'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { CalendarClock } from 'lucide-react';

import { LienTonal, RangeeAFaire } from '@/components/accueil/pieces';
import { gesteDeRangee, gesteDiscret, RangeeDuPanneau } from './PanneauAFaire';
import { ConfirmerALHeure } from '@/components/visits/par-le-temps/cartes';
import { nomDuVisiteur, useHeuresProposees, type HeureProposee } from '@/components/visits/par-le-temps/pieces';
import { Button, buttonVariants } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { estUnRefus, titreEtQuartier } from '@/lib/accueil/a-faire';
import { ApiError } from '@/lib/api';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { nomAffichable } from '@/lib/identite';
import { jourADakar } from '@/lib/journee/journee';
import { useConfirmerDepuisLAccueil } from '@/lib/queries/accueil';
import { cn } from '@/lib/utils';
import { heureDeVisitePassee } from '@/lib/visites/heure-passee';
import { jourEnClair } from '@/lib/visites/planification';
import type { PropertyVisit } from '@/types/visit';

/** « Confirmer 10:30 » et son chevron au pointeur grossier : 44 px chacun. */
const PILULE_TACTILE = 'pointer-coarse:h-controle-action pointer-coarse:[&>*]:min-w-controle pointer-coarse:[&>*]:justify-center';

/**
 * TCK-2624 — une visite à confirmer, en rangée du bureau : l'heure et le jour, « Villa contemporaine ·
 * Almadies », le visiteur et l'agent, puis « Autre créneau » et « Confirmer ».
 *
 * Le geste est celui de la liste des visites (TCK-2587) : une visite à heure fixée se confirme à son
 * heure ; une TRANCHE se confirme à une heure libre de son agent (`ConfirmerALHeure`), et « Autre
 * créneau » ouvre la fiche sur le choix de l'heure. Un refus de l'API (403) retire le geste : la
 * rangée mène à la visite. Tout autre échec (créneau pris) se dit, la rangée reste.
 *
 * TCK-3763 — l'heure fixée passée, il ne reste qu'« Autre créneau ».
 *
 * TCK-2869 — l'accueil du bailleur monte la même visite (`pour="bailleur"`) : « Proposée par Sokhna Sène ·
 * visiteur : Pape Gueye » (maquette `app-accueil` e2, bureau). TCK-3852 — il garde sa rangée, où l'heure et
 * le jour ouvrent le titre ; chez l'admin, ils ouvrent la rangée du panneau. `tete` : le seul bouton plein.
 */
export function LigneDeVisite({
  v,
  refusee,
  onRefus,
  pour = 'admin',
  tete = false,
}: {
  readonly v: PropertyVisit;
  readonly refusee: boolean;
  readonly onRefus: () => void;
  readonly pour?: 'admin' | 'bailleur';
  readonly tete?: boolean;
}) {
  const t = useTranslations('accueil.admin.visites');
  const tBailleur = useTranslations('accueil.bailleur.visite');
  const tTemps = useTranslations('visits.parLeTemps');
  const tVisits = useTranslations('visits');
  const tPlanning = useTranslations('visitPlanning');
  const f = useFormatteurs();
  const toast = useToast();
  const confirmer = useConfirmerDepuisLAccueil();
  const tranche = v.status === 'scheduled' ? (v.preferred_window ?? null) : null;
  const proposees = useHeuresProposees(v, (iso) => f.heure(iso), !refusee && tranche !== null);

  const jour = v.scheduled_at ? jourEnClair(jourADakar(new Date(v.scheduled_at)), f.locale) : null;
  const quand = tranche ? tTemps(`tranches.${tranche}`) : f.heure(v.scheduled_at);
  const bien = titreEtQuartier(v.property?.title, v.property?.address?.neighborhood, tVisits('fallbackTitle', { id: String(v.id) }));
  const nomDuVisiteurServi = nomDuVisiteur(v);
  const visiteur = nomDuVisiteurServi ?? tTemps('visiteur');
  const agent = v.agent ? nomAffichable(v.agent) : null;
  let detail = agent ? t('detailAvecAgent', { visiteur, agent }) : visiteur;
  // TCK-2869 — le bailleur lit qui a proposé la visite ; le visiteur seulement si l'API le lui nomme
  // (`visitor_display` réduit, TCK-2717 : nul sur une visite à fiche).
  if (pour === 'bailleur' && agent) {
    detail = nomDuVisiteurServi
      ? tBailleur('proposeeParAvecVisiteur', { agent, visiteur: nomDuVisiteurServi })
      : tBailleur('proposeePar', { agent });
  }

  // P336.01 (TCK-3914) — par la promesse, pas par les rappels de `mutate` : la relecture retire la rangée, et
  // les rappels d'un composant démonté ne jouent pas (même mécanisme que P243.01).
  const onConfirmer = async (_: PropertyVisit, heure: HeureProposee) => {
    try {
      const r = await confirmer.mutateAsync({ id: v.id, expected_scheduled_at: v.scheduled_at, ...(heure.start ? { scheduled_at: heure.start } : {}) });
      toast.add({ title: t('confirmee', { quand: `${jour ?? ''} ${heure.label}`.trim() }), type: 'success' });
      if (r.sms_sent === false) toast.add({ title: tPlanning('smsWithheld.title'), description: tPlanning('smsWithheld.description'), type: 'warning' });
    } catch (e) {
      if (estUnRefus(e)) {
        onRefus();
        toast.add({ title: t('refusee'), type: 'error' });
        return;
      }
      toast.add({ title: (e instanceof ApiError && e.displayMessage) || tTemps('erreurGeste'), type: 'error' });
    }
  };

  const auPanneau = pour === 'admin';
  const tonal = auPanneau ? gesteDeRangee() : 'h-8 px-3 text-ui font-semibold';

  const gestes = refusee ? (
    // Le seul geste qui reste prend la place du bouton tonal (maquette : « Voir » d'une rangée).
    <LienTonal href={`/app/visits/${v.id}`} className={tonal}>
      {t('voir')}
    </LienTonal>
  ) : (
    <>
      <Link href={`/app/visits/${v.id}?heure=autre`} className={auPanneau ? gesteDiscret : cn(buttonVariants({ variant: 'ghost', size: 'sm' }), 'px-2')}>
        {t('autreCreneau')}
      </Link>
      {tranche ? (
        <ConfirmerALHeure
          v={v}
          proposees={proposees.heures}
          etat={proposees.etat}
          enCours={confirmer.isPending}
          onConfirmer={(visite, heure) => void onConfirmer(visite, heure)}
          taille="table"
          className={auPanneau ? cn(PILULE_TACTILE, tete && 'border-transparent bg-primary text-primary-foreground') : undefined}
          classeDUneHeure={auPanneau ? 'pointer-coarse:min-h-controle' : undefined}
        />
      ) : heureDeVisitePassee(v) ? null : (
        <Button
          variant={tete ? 'default' : 'secondary'}
          className={auPanneau ? gesteDeRangee(tete) : tonal}
          disabled={confirmer.isPending || !v.scheduled_at}
          onClick={() => void onConfirmer(v, { start: null, label: f.heure(v.scheduled_at) })}
        >
          {t('confirmer')}
        </Button>
      )}
    </>
  );

  return auPanneau ? (
    <RangeeDuPanneau icone={CalendarClock} quand={quand} suite={jour} titre={bien} detail={detail} gestes={gestes} />
  ) : (
    <RangeeAFaire icone={CalendarClock} titre={t('titre', { jour: jour ?? '', quand, bien })} detail={detail} gestes={gestes} />
  );
}
