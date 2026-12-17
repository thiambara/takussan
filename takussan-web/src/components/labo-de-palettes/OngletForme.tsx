'use client';

import { Curseur, Segments, TitreDeSection } from './controles';
import type { Traduire } from './libelles';
import { BORNES, type Profondeur, REGLAGES_CHARTE, type Reglages } from './reglages';

/**
 * TCK-3095 — l'onglet des formes : rayon (avec quatre repères), densité, ombres, épaisseur des bordures.
 */

type Forme = Pick<Reglages, 'rayon' | 'densite' | 'profondeur' | 'bordure'>;

/** Quatre repères, chacun avec l'angle qu'il dessine dans son aperçu (en px, à l'échelle de l'aperçu). */
const REPERES_DE_RAYON = [
  { valeur: '0', rayon: 0, cle: 'droit', apercu: 0 },
  { valeur: '1', rayon: 1, cle: 'charte', apercu: 4 },
  { valeur: '1.6', rayon: 1.6, cle: 'doux', apercu: 7 },
  { valeur: '3', rayon: 3, cle: 'pilule', apercu: 999 },
] as const;

/** L'ombre de chaque profondeur, dessinée sur un fond clair : sur le verre sombre du labo, elle ne se verrait pas. */
const OMBRES_D_APERCU: Record<Profondeur, string> = {
  charte: '0 1px 3px rgb(0 0 0 / 0.18), 0 1px 2px -1px rgb(0 0 0 / 0.18)',
  plat: 'none',
  doux: '0 1px 2px rgb(0 0 0 / 0.06), 0 4px 8px -3px rgb(0 0 0 / 0.22)',
  marque: '0 0 0 1px rgb(0 0 0 / 0.1), 0 4px 8px rgb(0 0 0 / 0.3)',
};

interface OngletFormeProps {
  readonly reglages: Reglages;
  readonly t: Traduire;
  readonly surForme: (forme: Partial<Forme>) => void;
}

export function OngletForme({ reglages, t, surForme }: OngletFormeProps) {
  const fixe = (n: number, chiffres: number) => n.toFixed(chiffres);
  const repereActif = REPERES_DE_RAYON.find((r) => r.rayon === reglages.rayon)?.valeur ?? null;
  const modifie =
    reglages.rayon !== 1 || reglages.densite !== 1 || reglages.profondeur !== 'charte' || reglages.bordure !== 1;

  return (
    <div className="space-y-5">
      <section aria-labelledby="labo-forme" className="space-y-3.5">
        <TitreDeSection
          id="labo-forme"
          retablir={{
            libelle: t('retablir'),
            actif: modifie,
            surClic: () =>
              surForme({
                rayon: REGLAGES_CHARTE.rayon,
                densite: REGLAGES_CHARTE.densite,
                profondeur: REGLAGES_CHARTE.profondeur,
                bordure: REGLAGES_CHARTE.bordure,
              }),
          }}
        >
          {t('forme.rayon')}
        </TitreDeSection>
        <Segments
          libelle={t('forme.rayon')}
          valeur={repereActif}
          surChangement={(v) => surForme({ rayon: Number(v) })}
          options={REPERES_DE_RAYON.map((r) => ({
            valeur: r.valeur,
            libelle: t(`forme.rayons.${r.cle}`),
            apercu: (
              <span className="block h-4 w-8 border-2 border-zinc-300" style={{ borderRadius: r.apercu }} aria-hidden />
            ),
          }))}
        />
        <Curseur
          id="labo-rayon"
          libelle={t('forme.rayon')}
          valeur={reglages.rayon}
          bornes={BORNES.rayon}
          neutre={1}
          affichage={t('valeurs.facteur', { valeur: fixe(reglages.rayon, 2) })}
          surChangement={(v) => surForme({ rayon: v })}
        />
        <Curseur
          id="labo-densite"
          libelle={t('forme.densite')}
          valeur={reglages.densite}
          bornes={BORNES.densite}
          neutre={1}
          affichage={t('valeurs.facteur', { valeur: fixe(reglages.densite, 2) })}
          surChangement={(v) => surForme({ densite: v })}
        />
      </section>

      <section aria-labelledby="labo-profondeur" className="space-y-3.5">
        <TitreDeSection id="labo-profondeur">{t('forme.profondeur')}</TitreDeSection>
        <Segments<Profondeur>
          libelle={t('forme.profondeur')}
          valeur={reglages.profondeur}
          surChangement={(v) => surForme({ profondeur: v })}
          options={(['charte', 'plat', 'doux', 'marque'] as const).map((p) => ({
            valeur: p,
            libelle: t(`forme.profondeurs.${p}`),
            apercu: (
              <span className="grid h-6 w-10 place-items-center rounded-md bg-zinc-200" aria-hidden>
                <span className="block h-3 w-6 rounded-[3px] bg-white" style={{ boxShadow: OMBRES_D_APERCU[p] }} />
              </span>
            ),
          }))}
        />
        <Curseur
          id="labo-bordure"
          libelle={t('forme.bordure')}
          valeur={reglages.bordure}
          bornes={BORNES.bordure}
          neutre={1}
          affichage={t('valeurs.px', { valeur: fixe(reglages.bordure, 1) })}
          surChangement={(v) => surForme({ bordure: v })}
        />
      </section>
    </div>
  );
}
