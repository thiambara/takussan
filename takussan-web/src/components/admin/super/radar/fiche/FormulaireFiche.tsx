'use client';

import { useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { useTranslations } from 'next-intl';

import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { cn } from '@/lib/utils';
import { RADAR_PROPERTY_TYPES, type RadarExtracted, type RadarListingDetail } from '@/types/radar';
import { ChampFiche } from './ChampFiche';
import type { SurPassage } from './passage';
import { ChampQuartier } from './ChampQuartier';
import { ChampChoix, ChampListe, ChampNombre } from './controles';
import { PanneauNature } from './PanneauNature';
import { RadarDroppedPhones } from './RadarDroppedPhones';
import { estClose, PhraseDeValidation } from './BandeauxDeFiche';
import { LIGNES_DU_RESUME, ResumeDesChamps, type LigneDuResume } from './ResumeDesChamps';
import { SectionDeFiche } from './SectionDeFiche';
import type { CleCorrigeable, CorrectionsFiche } from './useCorrectionsFiche';

const CONTRATS = ['rent', 'sale'] as const;
const PERIODES = ['daily', 'weekly', 'monthly', 'yearly'] as const;

interface FormulaireFicheProps {
  readonly detail: RadarListingDetail;
  readonly corrections: CorrectionsFiche;
  readonly surPassage: SurPassage;
  /** TCK-3066 — l'identifiant du formulaire : « Enregistrer » vit dans la barre de la fiche, hors du formulaire. */
  readonly id: string;
  /** TCK-3066 — ce qui suit « L’annonceur » dans la colonne : les rapprochements, les provenances. */
  readonly apres?: ReactNode;
}

/**
 * TCK-2387 (ADR-0077 §5) — la fiche lue, champ par champ, corrigeable tant qu'elle est `extracted`.
 *
 * Les corrections s'accumulent localement ({@link CorrectionsFiche}) et partent ensemble par
 * « Enregistrer » — les seuls champs modifiés. Un refus se lit par son code (409 d'étape, 422), jamais
 * par une phrase de l'API.
 */
export function FormulaireFiche({ detail, corrections, surPassage, id: idFormulaire, apres }: FormulaireFicheProps) {
  const t = useTranslations('superAdmin.pages.radar.listing');
  const tRadar = useTranslations('superAdmin.pages.radar');
  const tTypes = useTranslations('property.types');
  const fmt = useFormatteurs();

  const extracted: RadarExtracted = detail.extracted ?? {};
  const editable = detail.stage === 'extracted';
  const desactive = !editable || corrections.enCours;
  const texteSource = detail.raw_text;

  // TCK-3066 (clôture, maquette `FicheTelephone`) — au téléphone, le résumé compact d'abord ; toucher une ligne ouvre
  // les champs complets (les seuls contrôles) et y met le focus. Au bureau, rien ne change : les champs sont toujours là.
  const [champsOuverts, setChampsOuverts] = useState(false);
  const ouvrirSur = (ligne: LigneDuResume) => {
    // Les champs se montrent d'abord (rendu synchrone), puis le focus va au premier champ de la ligne touchée.
    flushSync(() => setChampsOuverts(true));
    const cle = LIGNES_DU_RESUME[ligne][0];
    const nom = cle === 'neighborhood_id' ? 'neighborhood' : cle;
    const cible = document.getElementById(idFormulaire)
      ?.querySelector<HTMLElement>(`[data-champ="${nom}"] :is(input, select, textarea, button, [tabindex]):not([disabled])`);
    cible?.focus();
    cible?.scrollIntoView({ block: 'center' });
  };

  /**
   * TCK-2466 — la valeur que le modèle proposait (`model_value`), dite dans le vocabulaire du champ : un type, un contrat
   * ou une période traduits, un prix formaté. Une valeur que le front ne connaît pas s'affiche telle quelle.
   */
  const valeurLisible = (cle: CleCorrigeable & keyof RadarExtracted) => (valeur: unknown): string => {
    if (typeof valeur === 'boolean') return t(`options.furnished.${valeur ? 'yes' : 'no'}`);
    if (typeof valeur === 'number') return cle === 'price' ? fmt.montant(valeur, 'XOF') : fmt.nombre(valeur);
    if (Array.isArray(valeur)) return valeur.map(String).join(', ');
    const texte = String(valeur);
    if (cle === 'property_type' && (RADAR_PROPERTY_TYPES as readonly string[]).includes(texte)) return tTypes(texte);
    if (cle === 'contract' && (CONTRATS as readonly string[]).includes(texte)) return t(`options.contracts.${texte}`);
    if (cle === 'rent_period' && (PERIODES as readonly string[]).includes(texte)) return tRadar(`periods.${texte}`);
    return texte;
  };

  const champ = (
    cle: CleCorrigeable & keyof RadarExtracted,
    contenu: Parameters<typeof ChampFiche>[0]['children'],
    aide?: React.ReactNode,
  ) => (
    <ChampFiche
      nom={cle}
      libelle={t(`fields.${cle}`)}
      champ={extracted[cle] as Parameters<typeof ChampFiche>[0]['champ']}
      modifie={corrections.modifie(cle)}
      texteSource={texteSource}
      surPassage={surPassage}
      aide={aide}
      valeurLisible={valeurLisible(cle)}
    >
      {contenu}
    </ChampFiche>
  );

  const texte = (cle: 'title' | 'city') => champ(cle, ({ id, decritPar }) => (
    <Input
      profil={cle === 'title' ? 'phrase' : 'lieu'}
      placeholder={t(`placeholders.${cle}`)}
      id={id}
      aria-describedby={decritPar}
      disabled={desactive}
      value={(corrections.valeur(cle) as string | null) ?? ''}
      onChange={(event) => corrections.corriger(cle, event.target.value === '' ? null : event.target.value)}
    />
  ));

  const nombre = (cle: 'bedrooms' | 'bathrooms' | 'surface_m2' | 'price', aide?: React.ReactNode, pas = 1, min = 0) =>
    champ(cle, ({ id, decritPar }) => (
      <ChampNombre
        key={corrections.reprise}
        id={id}
        decritPar={decritPar}
        desactive={desactive}
        pas={pas}
        min={min}
        profil={cle === 'price' ? 'montant' : undefined}
        placeholder={t(`placeholders.${cle}`)}
        valeur={corrections.valeur(cle) as number | null}
        onChange={(valeur) => corrections.corriger(cle, valeur)}
      />
    ), aide);

  const choix = (cle: 'property_type' | 'contract' | 'rent_period', options: readonly { value: string; label: string }[]) =>
    champ(cle, ({ id, decritPar }) => (
      <ChampChoix
        id={id}
        decritPar={decritPar}
        desactive={desactive}
        valeur={corrections.valeur(cle) as string | null}
        options={options}
        onChange={(valeur) => corrections.corriger(cle, valeur)}
      />
    ));

  const prixLu = extracted.price?.raw;

  return (
    <form
      id={idFormulaire}
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        void corrections.enregistrer();
      }}
      data-testid="radar-fiche-form"
    >
      {/* TCK-3066 — une fiche close a son bandeau (BandeauClose) : la lecture seule ne s'y redit pas. */}
      {!editable && !estClose(detail) ? (
        <p className="rounded-lg border bg-muted/40 px-3 py-2 text-sm text-muted-foreground" data-testid="radar-fiche-lecture-seule">
          {t('readOnly', { stage: tRadar(`stages.${detail.stage}`) })}
          <PhraseDeValidation detail={detail} />
        </p>
      ) : null}

      {champsOuverts ? null : (
        <ResumeDesChamps
          detail={detail}
          corrections={corrections}
          onOuvrir={ouvrirSur}
        />
      )}
      {/* Au téléphone, le résumé caché : il ne dit pas tous les champs (ville, meublé, équipements, description…). */}
      <button
        type="button"
        onClick={() => setChampsOuverts((ouverts) => !ouverts)}
        id={`${idFormulaire}-tous-les-champs`}
        aria-expanded={champsOuverts}
        aria-controls={`${idFormulaire}-champs`}
        className="rounded-sm text-ui font-medium text-primary outline-none focus-visible:ring-3 focus-visible:ring-ring md:hidden"
        data-testid="radar-fiche-tous-les-champs"
      >
        {champsOuverts ? t('compact.replier') : t('compact.tousLesChamps')}
      </button>

      <div
        id={`${idFormulaire}-champs`}
        className={cn('space-y-4', !champsOuverts && 'max-md:hidden')}
        data-deplie-par={`${idFormulaire}-tous-les-champs`}
        data-testid="radar-fiche-champs"
      >
      {/* TCK-3066 — la grille de la maquette : Titre, puis les champs courts deux par deux ; la description en dernier.
          Chaque champ porte déjà son retrait (`p-3`, le cadre d'alerte) : la section ne l'ajoute pas une seconde fois. */}
      <SectionDeFiche titre={t('sections.listing')} id={`${idFormulaire}-bien`} titreAuTelephone={false}>
      <fieldset className="-m-3" disabled={!editable}>
        <legend className="sr-only">{t('sections.listing')}</legend>
        {texte('title')}
        <div className="grid sm:grid-cols-2">
          {choix('property_type', RADAR_PROPERTY_TYPES.map((v) => ({ value: v, label: tTypes(v) })))}
          {choix('contract', CONTRATS.map((v) => ({ value: v, label: t(`options.contracts.${v}`) })))}
          {nombre('price', prixLu ? t('hints.priceRead', { raw: prixLu }) : undefined, 1, 1)}
          {choix('rent_period', PERIODES.map((v) => ({ value: v, label: tRadar(`periods.${v}`) })))}
          {nombre('bedrooms')}
          {nombre('bathrooms')}
          {nombre('surface_m2', undefined, 0.5)}
          {champ('furnished', ({ id, decritPar }) => {
            const valeur = corrections.valeur('furnished') as boolean | null;
            return (
              <ChampChoix
                id={id}
                decritPar={decritPar}
                desactive={desactive}
                valeur={valeur === null ? null : String(valeur)}
                options={[{ value: 'true', label: t('options.furnished.yes') }, { value: 'false', label: t('options.furnished.no') }]}
                onChange={(suivante) => corrections.corriger('furnished', suivante === null ? null : suivante === 'true')}
              />
            );
          })}
        </div>
        {champ('amenities', ({ id, decritPar }) => (
          <ChampListe
            key={corrections.reprise}
            id={id}
            decritPar={decritPar}
            desactive={desactive}
            placeholder={t('placeholders.amenities')}
            valeur={corrections.valeur('amenities') as readonly string[] | null}
            onChange={(valeur) => corrections.corriger('amenities', valeur)}
          />
        ), t('hints.amenities'))}
        {champ('description', ({ id, decritPar }) => (
          <Textarea
            profil="texte-long"
            placeholder={t('placeholders.description')}
            id={id}
            aria-describedby={decritPar}
            disabled={desactive}
            rows={5}
            value={(corrections.valeur('description') as string | null) ?? ''}
            onChange={(event) => corrections.corriger('description', event.target.value === '' ? null : event.target.value)}
          />
        ))}
      </fieldset>
      </SectionDeFiche>

      <SectionDeFiche titre={t('sections.place')} id={`${idFormulaire}-lieu`}>
      <fieldset className="space-y-3" disabled={!editable}>
        <legend className="sr-only">{t('sections.place')}</legend>
        {texte('city')}
        <ChampQuartier
          detail={detail}
          choisi={corrections.valeur('neighborhood_id') as number | null}
          modifie={corrections.modifie('neighborhood_id')}
          desactive={desactive}
          onChoisir={(id) => corrections.corriger('neighborhood_id', id)}
          surPassage={surPassage}
        />
      </fieldset>
      </SectionDeFiche>

      <SectionDeFiche titre={t('sections.advertiser')} id={`${idFormulaire}-annonceur`}>
      <fieldset className="space-y-3" disabled={!editable}>
        <legend className="sr-only">{t('sections.advertiser')}</legend>
        <PanneauNature detail={detail} corrections={corrections} desactive={desactive} surPassage={surPassage} />
      </fieldset>
      {/* Hors du `fieldset` : rattacher un annonceur reste permis sur une fiche relue, que le fieldset désactive. */}
      <RadarDroppedPhones detail={detail} corrections={corrections} />
      </SectionDeFiche>
      </div>

      {apres}
    </form>
  );
}
