'use client';

import { useTranslations } from 'next-intl';

import { StatusBadge } from '@/components/console';
import { useFormatteurs, VALEUR_ABSENTE } from '@/lib/format/useFormatteurs';
import { formaterTelephone } from '@/lib/phone';
import { cn } from '@/lib/utils';
import { RADAR_PROPERTY_TYPES, type RadarExtracted, type RadarListingDetail } from '@/types/radar';
import { etatDuChamp } from './confiance';
import type { CleCorrigeable, CorrectionsFiche } from './useCorrectionsFiche';

/** Les champs que chaque ligne du résumé résume ; le premier reçoit le focus quand on la touche. */
export const LIGNES_DU_RESUME = {
  typeContrat: ['property_type', 'contract'],
  prix: ['price', 'rent_period'],
  pieces: ['bedrooms', 'bathrooms'],
  surface: ['surface_m2'],
  quartier: ['neighborhood_id'],
  annonceur: ['advertiser_nature'],
} as const satisfies Record<string, readonly CleCorrigeable[]>;

export type LigneDuResume = keyof typeof LIGNES_DU_RESUME;

interface ResumeDesChampsProps {
  readonly detail: RadarListingDetail;
  readonly corrections: CorrectionsFiche;
  /** Toucher une ligne ouvre les champs complets, le focus sur le premier champ de la ligne. */
  readonly onOuvrir: (ligne: LigneDuResume) => void;
}

/**
 * TCK-3066 (clôture du 2026-12-04, maquette `FicheTelephone`) — au téléphone seul (`md:hidden`), « Le bien » se lit en
 * six lignes compactes : « Type · contrat », « Prix », « Chambres · salles de bain », « Surface », « Quartier »,
 * « Annonceur ». Chaque ligne est un BOUTON qui ouvre les champs complets (les seuls contrôles : aucun champ n'est
 * rendu deux fois) avec le focus sur le champ touché. Une ligne garde l'alarme de ses champs (« À vérifier ») et la
 * marque « corrigé ». Les valeurs sont celles en cours de correction : le résumé dit ce qu'« Enregistrer » enverra.
 */
export function ResumeDesChamps({ detail, corrections, onOuvrir }: ResumeDesChampsProps) {
  const lecture = detail.stage !== 'extracted';
  const t = useTranslations('superAdmin.pages.radar.listing');
  const tRadar = useTranslations('superAdmin.pages.radar');
  const tTypes = useTranslations('property.types');
  const fmt = useFormatteurs();
  const extracted: RadarExtracted = detail.extracted ?? {};

  const valeur = <T,>(cle: CleCorrigeable) => corrections.valeur(cle) as T | null;
  const joindre = (...parties: (string | null | undefined)[]) => {
    const pleines = parties.filter((p): p is string => typeof p === 'string' && p !== '');
    return pleines.length > 0 ? pleines.join(' · ') : null;
  };

  const type = valeur<string>('property_type');
  const contrat = valeur<string>('contract');
  const prix = valeur<number>('price');
  const periode = valeur<string>('rent_period');
  const chambres = valeur<number>('bedrooms');
  const sallesDeBain = valeur<number>('bathrooms');
  const surface = valeur<number>('surface_m2');
  const lien = detail.neighborhood_link;
  const quartierLu = extracted.neighborhood?.value ?? null;
  const telephone = detail.advertiser?.phone ?? extracted.phones?.[0] ?? null;
  const nom = detail.advertiser?.display_name ?? extracted.advertiser_name?.value ?? null;

  const lignes: { readonly cle: LigneDuResume; readonly libelle: string; readonly valeur: string | null; readonly aide?: string }[] = [
    {
      cle: 'typeContrat',
      libelle: t('compact.typeContrat'),
      valeur: joindre(
        type && (RADAR_PROPERTY_TYPES as readonly string[]).includes(type) ? tTypes(type) : type,
        contrat === 'rent' || contrat === 'sale' ? t(`options.contracts.${contrat}`) : contrat,
      ),
    },
    {
      cle: 'prix',
      libelle: t('compact.prix'),
      valeur: prix === null
        ? null
        : contrat === 'rent' && periode && ['daily', 'weekly', 'monthly', 'yearly'].includes(periode)
          ? `${fmt.montant(prix, 'XOF')} ${tRadar(`periods.${periode}`)}`
          : fmt.montant(prix, 'XOF'),
      aide: extracted.price?.raw ? t('hints.priceRead', { raw: extracted.price.raw }) : undefined,
    },
    {
      cle: 'pieces',
      libelle: t('compact.pieces'),
      valeur: chambres === null && sallesDeBain === null
        ? null
        : `${chambres === null ? VALEUR_ABSENTE : fmt.nombre(chambres)} · ${sallesDeBain === null ? VALEUR_ABSENTE : fmt.nombre(sallesDeBain)}`,
    },
    { cle: 'surface', libelle: t('compact.surface'), valeur: surface === null ? null : t('compact.surfaceValeur', { valeur: fmt.nombre(surface) }) },
    {
      cle: 'quartier',
      libelle: t('fields.neighborhood'),
      valeur: lien && !corrections.modifie('neighborhood_id')
        ? joindre(lien.city ? `${lien.name} (${lien.city})` : lien.name, t('compact.rattache'))
        : joindre(quartierLu, corrections.modifie('neighborhood_id') ? null : t('compact.aRattacher')),
    },
    { cle: 'annonceur', libelle: t('compact.annonceur'), valeur: joindre(telephone ? formaterTelephone(telephone) : null, nom) },
  ];

  return (
    <div className="space-y-3 rounded-xl border border-border bg-card p-3 md:hidden" data-testid="radar-fiche-resume">
      {lignes.map((ligne) => {
        const cles = LIGNES_DU_RESUME[ligne.cle];
        const etats = cles.map((cle) => etatDuChamp(
          extracted[(cle === 'neighborhood_id' ? 'neighborhood' : cle) as keyof RadarExtracted] as Parameters<typeof etatDuChamp>[0],
          corrections.modifie(cle),
        ));
        const alerte = etats.some((e) => e.niveau === 'alerte');
        const corrige = etats.some((e) => e.corrige);
        return (
          <div key={ligne.cle} data-testid={`radar-fiche-resume-${ligne.cle}`}>
            <p className="mb-1 flex items-center gap-2 text-detail font-medium text-encre-douce">
              {ligne.libelle}
              {alerte ? <StatusBadge tone="attention" label={t('confidence.warning')} /> : null}
              {corrige ? <span className="font-medium text-info">{t('confidence.corrected')}</span> : null}
            </p>
            <button
              type="button"
              onClick={() => onOuvrir(ligne.cle)}
              aria-label={t('compact.corriger', { champ: ligne.libelle, valeur: ligne.valeur ?? VALEUR_ABSENTE })}
              className={cn(
                'flex h-8.5 w-full items-center rounded-lg border px-3 text-left text-ui outline-none focus-visible:ring-3 focus-visible:ring-ring',
                // Fiche close ou relue (maquette `Champ lecture`) : la valeur sur fond, sans bordure ; sinon la boîte de champ.
                lecture ? 'border-transparent bg-muted/60 text-encre-douce' : cn('bg-card', alerte ? 'border-primary ring-2 ring-primary/15' : 'border-border'),
              )}
            >
              <span className="truncate">{ligne.valeur ?? <span className="text-muted-foreground">{VALEUR_ABSENTE}</span>}</span>
            </button>
            {ligne.aide ? <p className="mt-1 text-legende leading-snug text-muted-foreground">{ligne.aide}</p> : null}
          </div>
        );
      })}
    </div>
  );
}
