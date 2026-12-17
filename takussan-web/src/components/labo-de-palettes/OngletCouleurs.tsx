'use client';

import { useState } from 'react';
import { Check, ClipboardPaste, Copy, Wand2 } from 'lucide-react';

import { profil } from '@/lib/clavier';
import { cn } from '@/lib/utils';

import { FOCUS, TitreDeSection } from './controles';
import { niveauWcag } from './couleur';
import { EditeurDeGraines } from './EditeurDeGraines';
import type { Traduire } from './libelles';
import { controlesDeLisibilite, genererDepuisUneCouleur, type Graines, lireUnePaletteCollee, PALETTES } from './palettes';
import { type ChoixDeCouleurs, grainesDesCouleurs, type Reglages } from './reglages';

/**
 * TCK-3094, TCK-3095 — l'onglet des couleurs : les palettes, la sienne (éditeur, génération, collage) et la
 * lisibilité WCAG de l'active.
 */

/** Les quatre couleurs qui disent une palette d'un coup d'œil. */
export function Pastilles({ graines, taille = 'md' }: { readonly graines: Graines; readonly taille?: 'sm' | 'md' }) {
  const cote = taille === 'sm' ? 'size-4' : 'size-5';
  return (
    <span className="flex -space-x-1.5" aria-hidden>
      {[graines.primaire, graines.accent, graines.encre, graines.fond].map((c, i) => (
        <span key={i} className={cn(cote, 'rounded-full ring-2 ring-zinc-950')} style={{ background: c }} />
      ))}
    </span>
  );
}

/** Une miniature d'écran : fond, carte bordée, deux lignes d'encre, bouton primaire, puce d'accent. */
function Vignette({ graines }: { readonly graines: Graines }) {
  return (
    <span className="relative block h-14 overflow-hidden rounded-lg ring-1 ring-white/10" style={{ background: graines.fond }} aria-hidden>
      <span
        className="absolute inset-y-2 left-2 flex w-[62%] flex-col gap-1 rounded-md border p-1.5"
        style={{ background: graines.surface, borderColor: graines.bordure }}
      >
        <span className="h-1 w-4/5 rounded-full" style={{ background: graines.encre }} />
        <span className="h-1 w-1/2 rounded-full opacity-35" style={{ background: graines.encre }} />
        <span className="mt-auto h-2 w-9 rounded-full" style={{ background: graines.primaire }} />
      </span>
      <span className="absolute top-2 right-2 h-2 w-5 rounded-full" style={{ background: graines.accent }} />
      <span className="absolute right-2 bottom-2 size-4 rounded-full" style={{ background: graines.primaire }} />
    </span>
  );
}

const STYLE_NIVEAU = {
  AAA: 'bg-emerald-400/15 text-emerald-300',
  AA: 'bg-emerald-400/15 text-emerald-300',
  'AA-grand': 'bg-amber-400/15 text-amber-300',
  echec: 'bg-rose-500/15 text-rose-300',
} as const;

const CLE_NIVEAU = { AAA: 'aaa', AA: 'aa', 'AA-grand': 'aaGrand', echec: 'echec' } as const;

const BOUTON = cn('flex items-center justify-center gap-1.5 rounded-lg bg-white/8 px-2 py-1.5 text-[0.75rem] font-medium transition-colors hover:bg-white/14 disabled:opacity-35', FOCUS);

interface OngletCouleursProps {
  readonly reglages: Reglages;
  readonly nomActif: string;
  readonly t: Traduire;
  readonly surCouleurs: (couleurs: Reglages['couleurs']) => void;
}

export function OngletCouleurs({ reglages, nomActif, t, surCouleurs }: OngletCouleursProps) {
  const { choix, perso } = reglages.couleurs;
  const graines = grainesDesCouleurs(reglages.couleurs);
  const [collage, setCollage] = useState<{ ouvert: boolean; texte: string; erreur: boolean }>({ ouvert: false, texte: '', erreur: false });

  const choisir = (c: ChoixDeCouleurs) => surCouleurs({ choix: c, perso });
  const changerPerso = (g: Graines) => surCouleurs({ choix: 'perso', perso: g });

  function appliquerCollage() {
    const lue = lireUnePaletteCollee(collage.texte, perso);
    if (!lue) {
      setCollage((c) => ({ ...c, erreur: true }));
      return;
    }
    changerPerso(lue);
    setCollage({ ouvert: false, texte: '', erreur: false });
  }

  return (
    <div className="space-y-5">
      <section aria-labelledby="labo-palettes">
        <TitreDeSection id="labo-palettes">{t('palettes')}</TitreDeSection>
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-labelledby="labo-palettes">
          {PALETTES.map((p) => {
            const actif = choix === p.id;
            return (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={actif}
                onClick={() => choisir(p.id as ChoixDeCouleurs)}
                className={cn(
                  'flex flex-col gap-2 rounded-xl p-1.5 text-left transition-all',
                  actif ? 'bg-white/10 ring-1 ring-white/35' : 'bg-white/[0.03] ring-1 ring-white/8 hover:bg-white/[0.07] hover:ring-white/15',
                  FOCUS,
                )}
              >
                <Vignette graines={p.graines} />
                <span className="flex items-center justify-between gap-1 px-1 pb-0.5">
                  <span className="min-w-0">
                    <span className="block truncate text-[0.8125rem] font-semibold">{p.nom}</span>
                    <span className="block truncate text-[0.6875rem] text-zinc-400">{t(`descriptions.${p.id}`)}</span>
                  </span>
                  {actif && (
                    <span className="grid size-5 shrink-0 place-items-center rounded-full bg-white text-zinc-950">
                      <Check className="size-3" strokeWidth={3} aria-hidden />
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="labo-perso" className="rounded-xl bg-white/[0.03] p-2.5 ring-1 ring-white/8">
        <div className="mb-2.5 flex items-center gap-2">
          <button
            type="button"
            role="radio"
            aria-checked={choix === 'perso'}
            onClick={() => choisir('perso')}
            className={cn('flex min-w-0 flex-1 items-center gap-2.5 rounded-lg text-left', FOCUS)}
          >
            <span
              className={cn(
                'grid size-5 shrink-0 place-items-center rounded-full ring-1 transition-colors',
                choix === 'perso' ? 'bg-white text-zinc-950 ring-white' : 'ring-white/25',
              )}
            >
              {choix === 'perso' && <Check className="size-3" strokeWidth={3} aria-hidden />}
            </span>
            <span className="min-w-0">
              <span id="labo-perso" className="block text-[0.8125rem] font-semibold">
                {t('maPalette')}
              </span>
              <span className="block truncate text-[0.6875rem] text-zinc-400">{t('persoDescription')}</span>
            </span>
          </button>
          <Pastilles graines={perso} />
        </div>

        <EditeurDeGraines graines={perso} surChangement={changerPerso} t={t} />

        <div className="mt-2.5 grid grid-cols-2 gap-1.5">
          <button type="button" onClick={() => changerPerso(genererDepuisUneCouleur(perso.primaire))} className={BOUTON}>
            <Wand2 className="size-3.5" aria-hidden />
            {t('generer')}
          </button>
          <button type="button" onClick={() => changerPerso({ ...graines })} disabled={choix === 'perso'} className={BOUTON}>
            <Copy className="size-3.5" aria-hidden />
            {t('partirDe')}
          </button>
          <button
            type="button"
            onClick={() => setCollage((c) => ({ ...c, ouvert: !c.ouvert, erreur: false }))}
            aria-expanded={collage.ouvert}
            className={cn(BOUTON, 'col-span-2')}
          >
            <ClipboardPaste className="size-3.5" aria-hidden />
            {t('coller')}
          </button>
        </div>

        {collage.ouvert && (
          <div className="mt-2 space-y-1.5">
            <label htmlFor="labo-collage" className="block text-[0.6875rem] leading-snug text-zinc-400">
              {t('collerAide')}
            </label>
            <textarea
              {...profil('texte-long')}
              id="labo-collage"
              rows={3}
              value={collage.texte}
              onChange={(e) => setCollage({ ouvert: true, texte: e.target.value, erreur: false })}
              className="w-full resize-none rounded-lg bg-black/40 px-2.5 py-2 font-mono text-[0.75rem] text-zinc-100 ring-1 ring-white/10 placeholder:text-zinc-500 focus:ring-white/40 focus:outline-none"
              placeholder={t('collerExemple')}
              aria-invalid={collage.erreur}
              aria-describedby="labo-collage-erreur"
            />
            <div className="flex items-center justify-between gap-2">
              <span id="labo-collage-erreur" className="text-[0.6875rem] text-rose-300" role="status">
                {collage.erreur ? t('collerErreur') : ''}
              </span>
              <button
                type="button"
                onClick={appliquerCollage}
                className={cn('rounded-lg bg-white px-3 py-1.5 text-[0.75rem] font-semibold text-zinc-950 transition-opacity hover:opacity-90', FOCUS)}
              >
                {t('collerAppliquer')}
              </button>
            </div>
          </div>
        )}
      </section>

      <section aria-labelledby="labo-lisibilite">
        <TitreDeSection id="labo-lisibilite">{t('lisibilite', { nom: nomActif })}</TitreDeSection>
        <ul className="divide-y divide-white/6 overflow-hidden rounded-xl bg-white/[0.03] ring-1 ring-white/8">
          {controlesDeLisibilite(graines).map((c) => {
            const niveau = niveauWcag(c.ratio);
            return (
              <li key={c.cle} className="flex items-center gap-2.5 px-2.5 py-2">
                <span
                  className="grid h-6 w-8 shrink-0 place-items-center rounded-md text-[0.6875rem] font-bold ring-1 ring-white/10"
                  style={{ background: c.fond, color: c.encre }}
                  aria-hidden
                >
                  {t('echantillon')}
                </span>
                <span className="min-w-0 flex-1 truncate text-[0.75rem] text-zinc-300">{t(`controles.${c.cle}`)}</span>
                <span className="font-mono text-[0.75rem] text-zinc-200 tabular-nums">{c.ratio.toFixed(2)}</span>
                <span className={cn('w-16 rounded-full px-1.5 py-0.5 text-center text-[0.625rem] font-semibold', STYLE_NIVEAU[niveau])}>
                  {t(`niveaux.${CLE_NIVEAU[niveau]}`)}
                </span>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
