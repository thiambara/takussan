'use client';

import { Check } from 'lucide-react';

import { cn } from '@/lib/utils';

import { FOCUS } from './controles';
import type { Traduire } from './libelles';
import { grainesDesCouleurs, memesReglages, type Reglages, type Theme, THEMES } from './reglages';
import { pileDePolice, policeParId } from './typographie';

/**
 * TCK-3095 — l'onglet des thèmes : chaque carte est un SPÉCIMEN du thème — son fond, son « Aa » dans sa police de
 * titres et sa graisse, un bouton à son rayon et sa couleur primaire, une carte à son ombre.
 */

const POLICE_DES_TITRES_DE_LA_CHARTE = 'var(--font-bricolage-ext), var(--font-bricolage), ui-sans-serif, system-ui';

function Specimen({ theme, echantillon }: { readonly theme: Theme; readonly echantillon: string }) {
  const r = theme.reglages;
  const g = grainesDesCouleurs(r.couleurs);
  const police = policeParId(r.typo.titres);
  const rayon = (rem: number) => `${rem * r.rayon}rem`;
  const ombre =
    r.profondeur === 'plat'
      ? 'none'
      : r.profondeur === 'marque'
        ? '0 0 0 1px rgb(0 0 0 / 0.06), 0 6px 14px rgb(0 0 0 / 0.16)'
        : '0 1px 2px rgb(0 0 0 / 0.05), 0 4px 10px -4px rgb(0 0 0 / 0.12)';
  return (
    <span className="relative flex h-20 items-end overflow-hidden rounded-lg p-2 ring-1 ring-white/10" style={{ background: g.fond }} aria-hidden>
      <span
        className="absolute top-2 left-2.5 text-[1.75rem] leading-none"
        style={{
          color: g.encre,
          fontFamily: police ? pileDePolice(police) : POLICE_DES_TITRES_DE_LA_CHARTE,
          fontWeight: 600 + r.typo.graisse,
          letterSpacing: `${-0.02 + r.typo.interlettrage}em`,
        }}
      >
        {echantillon}
      </span>
      <span
        className="absolute top-2 right-2 flex h-9 w-12 flex-col justify-end gap-1 p-1.5"
        style={{ background: g.surface, borderRadius: rayon(0.375), boxShadow: ombre, border: `${r.bordure}px solid ${g.bordure}` }}
      >
        <span className="h-1 w-full rounded-full opacity-60" style={{ background: g.encre }} />
        <span className="h-1 w-2/3 rounded-full" style={{ background: g.accent }} />
      </span>
      <span className="h-5 w-14" style={{ background: g.primaire, borderRadius: rayon(0.375) }} />
    </span>
  );
}

interface OngletThemesProps {
  readonly reglages: Reglages;
  readonly t: Traduire;
  readonly surTheme: (theme: Theme) => void;
}

export function OngletThemes({ reglages, t, surTheme }: OngletThemesProps) {
  return (
    <section aria-labelledby="labo-themes" className="space-y-2.5">
      <h2 id="labo-themes" className="sr-only">
        {t('onglets.themes')}
      </h2>
      <p className="px-0.5 text-[0.6875rem] leading-snug text-zinc-400">{t('themesAide')}</p>
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-labelledby="labo-themes">
        {THEMES.map((theme) => {
          const actif = memesReglages(reglages, theme.reglages);
          return (
            <button
              key={theme.id}
              type="button"
              role="radio"
              aria-checked={actif}
              onClick={() => surTheme(theme)}
              className={cn(
                'flex flex-col gap-2 rounded-xl p-1.5 text-left transition-all',
                actif ? 'bg-white/10 ring-1 ring-white/35' : 'bg-white/[0.03] ring-1 ring-white/8 hover:bg-white/[0.07] hover:ring-white/15',
                FOCUS,
              )}
            >
              <Specimen theme={theme} echantillon={t('echantillon')} />
              <span className="flex items-center justify-between gap-1 px-1 pb-0.5">
                <span className="min-w-0">
                  <span className="block truncate text-[0.8125rem] font-semibold">{theme.nom}</span>
                  <span className="block text-[0.6875rem] leading-snug text-zinc-400">{t(`themeDescriptions.${theme.id}`)}</span>
                </span>
                {actif && (
                  <span className="grid size-5 shrink-0 place-items-center self-start rounded-full bg-white text-zinc-950">
                    <Check className="size-3" strokeWidth={3} aria-hidden />
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
