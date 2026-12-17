'use client';

import { cn } from '@/lib/utils';

import { Curseur, FOCUS, TitreDeSection } from './controles';
import type { Traduire } from './libelles';
import { BORNES, type Reglages, TYPO_CHARTE, type Typographie } from './reglages';
import { pileDePolice, POLICES } from './typographie';

/**
 * TCK-3095 — l'onglet de la typographie : deux catalogues (titres, texte), chaque police écrite DANS sa police — la
 * feuille des aperçus (`urlDesApercus`) n'en charge que les glyphes des noms —, puis quatre curseurs.
 */

interface CatalogueProps {
  readonly id: string;
  readonly titre: string;
  readonly charte: { readonly libelle: string; readonly pile: string };
  readonly systeme: string;
  readonly valeur: string | null;
  readonly surChangement: (id: string | null) => void;
}

function Catalogue({ id, titre, charte, systeme, valeur, surChangement }: CatalogueProps) {
  const options = [{ id: null, nom: charte.libelle, pile: charte.pile }, ...POLICES.map((p) => ({ id: p.id, nom: p.genre === 'systeme' ? systeme : p.nom, pile: pileDePolice(p) }))];
  return (
    <section aria-labelledby={id}>
      <TitreDeSection id={id}>{titre}</TitreDeSection>
      <div role="radiogroup" aria-labelledby={id} className="grid grid-cols-2 gap-1">
        {options.map((o) => {
          const actif = o.id === valeur;
          return (
            <button
              key={o.id ?? 'charte'}
              type="button"
              role="radio"
              aria-checked={actif}
              onClick={() => surChangement(o.id)}
              className={cn(
                'truncate rounded-lg px-2.5 py-1.5 text-left text-[0.875rem] transition-colors',
                actif ? 'bg-white text-zinc-950' : 'bg-white/[0.03] text-zinc-200 ring-1 ring-white/8 hover:bg-white/[0.08]',
                FOCUS,
              )}
              style={{ fontFamily: o.pile }}
            >
              {o.nom}
            </button>
          );
        })}
      </div>
    </section>
  );
}

const PILE_TITRES_CHARTE = 'var(--font-bricolage-ext), var(--font-bricolage), ui-sans-serif, system-ui';
const PILE_TEXTE_CHARTE = 'var(--font-dm-sans-ext), var(--font-dm-sans), ui-sans-serif, system-ui';

interface OngletTypographieProps {
  readonly reglages: Reglages;
  readonly t: Traduire;
  readonly surTypo: (typo: Typographie) => void;
}

export function OngletTypographie({ reglages, t, surTypo }: OngletTypographieProps) {
  const typo = reglages.typo;
  const changer = (partiel: Partial<Typographie>) => surTypo({ ...typo, ...partiel });
  const fixe = (n: number, chiffres: number) => n.toFixed(chiffres);
  const signe = (n: number, chiffres: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(chiffres)}`;
  const curseursModifies =
    typo.echelle !== 1 || typo.graisse !== 0 || typo.interlettrage !== 0 || typo.interligne !== 1;

  return (
    <div className="space-y-5">
      <p className="px-0.5 text-[0.6875rem] leading-snug text-zinc-400">{t('typo.aide')}</p>
      <Catalogue
        id="labo-police-titres"
        titre={t('typo.titres')}
        charte={{ libelle: t('typo.charte'), pile: PILE_TITRES_CHARTE }}
        systeme={t('typo.systeme')}
        valeur={typo.titres}
        surChangement={(id) => changer({ titres: id })}
      />
      <Catalogue
        id="labo-police-texte"
        titre={t('typo.texte')}
        charte={{ libelle: t('typo.charte'), pile: PILE_TEXTE_CHARTE }}
        systeme={t('typo.systeme')}
        valeur={typo.texte}
        surChangement={(id) => changer({ texte: id })}
      />
      <section aria-labelledby="labo-typo-reglages" className="space-y-3.5 rounded-xl bg-white/[0.03] p-3 ring-1 ring-white/8">
        <TitreDeSection
          id="labo-typo-reglages"
          retablir={{
            libelle: t('retablir'),
            actif: curseursModifies,
            surClic: () => changer({ echelle: 1, graisse: 0, interlettrage: 0, interligne: 1 }),
          }}
        >
          {t('onglets.typographie')}
        </TitreDeSection>
        <Curseur
          id="labo-echelle"
          libelle={t('typo.echelle')}
          valeur={typo.echelle}
          bornes={BORNES.echelle}
          neutre={TYPO_CHARTE.echelle}
          affichage={t('valeurs.facteur', { valeur: fixe(typo.echelle, 2) })}
          surChangement={(v) => changer({ echelle: v })}
        />
        <Curseur
          id="labo-graisse"
          libelle={t('typo.graisse')}
          valeur={typo.graisse}
          bornes={BORNES.graisse}
          neutre={TYPO_CHARTE.graisse}
          affichage={t('valeurs.graisse', { valeur: signe(typo.graisse, 0) })}
          surChangement={(v) => changer({ graisse: v })}
        />
        <Curseur
          id="labo-interlettrage"
          libelle={t('typo.interlettrage')}
          valeur={typo.interlettrage}
          bornes={BORNES.interlettrage}
          neutre={TYPO_CHARTE.interlettrage}
          affichage={t('valeurs.em', { valeur: signe(typo.interlettrage, 3) })}
          surChangement={(v) => changer({ interlettrage: v })}
        />
        <Curseur
          id="labo-interligne"
          libelle={t('typo.interligne')}
          valeur={typo.interligne}
          bornes={BORNES.interligne}
          neutre={TYPO_CHARTE.interligne}
          affichage={t('valeurs.facteur', { valeur: fixe(typo.interligne, 2) })}
          surChangement={(v) => changer({ interligne: v })}
        />
      </section>
    </div>
  );
}
