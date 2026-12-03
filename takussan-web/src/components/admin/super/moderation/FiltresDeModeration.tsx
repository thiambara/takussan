'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import { AgencyCombobox } from '@/components/admin/super/AgencyCombobox';
import { Button } from '@/components/ui/button';
import { PuceDeFiltre } from '@/components/ui/puce-de-filtre';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  ETATS_D_AVIS,
  PARAMETRES_DE_FILTRE,
  SOURCES_DE_BIEN,
  type FiltresDeModeration as Filtres,
} from '@/lib/queries/moderation-dossiers';

const TOUS = '__tous__';

/**
 * TCK-3052 — **les filtres en une rangée** : onglet Biens, « Source » (Toutes · Bien à valider · Signalé · Doublon) ;
 * onglet Avis, « État » (Tous · En attente · Signalé) ; puis l'agence (`AgencyCombobox`, recherche serveur, TCK-363),
 * « Signalés d'abord » ou « Suspects d'abord », et le tri « Le plus ancien d'abord ». Tout vit dans l'URL (partageable) ;
 * « Réinitialiser » vide l'URL, pagination comprise. `à droite` reçoit l'avertissement de retard et « Copier le lien ».
 */
export function FiltresDeModeration({ filtres, aDroite }: { readonly filtres: Filtres; readonly aDroite?: ReactNode }) {
  const t = useTranslations('superAdmin.moderation.filtres');
  const tBarre = useTranslations('console.filterBar');
  const router = useRouter();
  const searchParams = useSearchParams();
  const avis = filtres.onglet === 'review';

  const poser = (cle: string, valeur: string | null) => {
    const suite = new URLSearchParams(searchParams?.toString() ?? '');
    if (valeur === null || valeur === TOUS) suite.delete(cle);
    else suite.set(cle, valeur);
    suite.delete('page');
    suite.delete('dossier');
    router.replace(`?${suite.toString()}`);
  };

  const poses = PARAMETRES_DE_FILTRE.some((cle) => (searchParams?.get(cle) ?? '') !== '');
  const surPageInterieure = (searchParams?.get('page') ?? '1') !== '1';

  const puceActive = filtres.tri === (avis ? 'suspicious' : 'flagged');
  const tri = filtres.tri === '-oldest' ? '-oldest' : 'oldest';

  return (
    <div
      className="flex items-center gap-2 max-md:-mx-4 max-md:overflow-x-auto max-md:px-4 max-md:[scrollbar-width:none] md:flex-wrap"
      data-testid="moderation-filtres"
    >
      {avis ? (
        <ListeCompacte
          libelle={t('etat')}
          valeur={filtres.etat ?? TOUS}
          options={[{ value: TOUS, label: t('etats.tous') }, ...ETATS_D_AVIS.map((e) => ({ value: e, label: t(`etats.${e}`) }))]}
          onChange={(v) => poser('filter[status]', v)}
        />
      ) : (
        <ListeCompacte
          libelle={t('source')}
          valeur={filtres.source ?? TOUS}
          options={[{ value: TOUS, label: t('sources.toutes') }, ...SOURCES_DE_BIEN.map((s) => ({ value: s, label: t(`sources.${s}`) }))]}
          onChange={(v) => poser('filter[source]', v)}
        />
      )}
      <div className="w-48 flex-none">
        <AgencyCombobox
          value={filtres.agence ? String(filtres.agence) : ''}
          onChange={(suite) => poser('filter[agency_id]', suite || null)}
          label={t('agence')}
        />
      </div>
      <PuceDeFiltre taille="sm" active={puceActive} onClick={() => poser('sort', puceActive ? null : avis ? 'suspicious' : 'flagged')}>
        {avis ? t('suspectsDAbord') : t('signalesDAbord')}
      </PuceDeFiltre>
      <ListeCompacte
        libelle={t('tri')}
        sansLibelleVisible
        valeur={tri}
        options={[
          { value: 'oldest', label: t('tris.oldest') },
          { value: '-oldest', label: t('tris.newest') },
        ]}
        onChange={(v) => poser('sort', v === 'oldest' ? null : v)}
      />
      <Button type="button" variant="ghost" size="sm" onClick={() => router.replace('?')} disabled={!poses && !surPageInterieure}>
        {tBarre('reset')}
      </Button>
      {aDroite ? <div className="ml-auto flex flex-none items-center gap-2 text-[0.75rem]">{aDroite}</div> : null}
    </div>
  );
}

// TCK-3059 — exportée : le filtre « Motif » de l’onglet Conversations la reprend.
export function ListeCompacte({
  libelle,
  valeur,
  options,
  onChange,
  sansLibelleVisible = false,
}: {
  readonly libelle: string;
  readonly valeur: string;
  readonly options: readonly { readonly value: string; readonly label: string }[];
  readonly onChange: (valeur: string) => void;
  readonly sansLibelleVisible?: boolean;
}) {
  return (
    <Select value={valeur} onValueChange={(v) => onChange((v as string | null) ?? TOUS)} items={options}>
      <SelectTrigger size="sm" className="flex-none gap-1 bg-card" aria-label={libelle}>
        {sansLibelleVisible ? null : <span className="text-muted-foreground">{libelle} :</span>}
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
