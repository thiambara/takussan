'use client';

import { useState } from 'react';

import { profil } from '@/lib/clavier';
import { cn } from '@/lib/utils';

import { normaliserHex } from './couleur';
import type { Traduire } from './libelles';
import { CHAMPS_DES_GRAINES, type ChampDeGraine, type Graines } from './palettes';

/**
 * TCK-3094 — l'éditeur des six graines de la palette personnelle : un nuancier natif par graine,
 * doublé d'un champ hexadécimal qui n'applique qu'une valeur valide.
 */

interface ChampHexProps {
  readonly champ: ChampDeGraine;
  readonly valeur: string;
  readonly libelle: string;
  readonly libelleNuancier: string;
  readonly exemple: string;
  readonly erreur: string;
  readonly surChangement: (valeur: string) => void;
}

function ChampHex({ champ, valeur, libelle, libelleNuancier, exemple, erreur, surChangement }: ChampHexProps) {
  const [brouillon, setBrouillon] = useState(valeur);
  const [vue, setVue] = useState(valeur);
  // La valeur a changé du dehors (génération, collage, nuancier) : le brouillon la suit.
  if (valeur !== vue) {
    setVue(valeur);
    setBrouillon(valeur);
  }
  const valide = normaliserHex(brouillon) !== null;
  const id = `labo-graine-${champ}`;

  return (
    <div className="flex items-center gap-2 rounded-lg bg-black/25 p-1 pr-1.5 ring-1 ring-white/8 focus-within:ring-white/30">
      <span className="relative size-7 shrink-0 overflow-hidden rounded-md ring-1 ring-white/15" style={{ background: valeur }}>
        <input
          type="color"
          value={valeur}
          onChange={(e) => surChangement(e.target.value)}
          aria-label={libelleNuancier}
          className="absolute inset-0 size-full cursor-pointer opacity-0"
        />
      </span>
      <span className="min-w-0 flex-1">
        <label htmlFor={id} className="block text-[0.625rem] font-medium tracking-wide text-zinc-400 uppercase">
          {libelle}
        </label>
        <input
          {...profil('identifiant')}
          id={id}
          value={brouillon}
          placeholder={exemple}
          onChange={(e) => {
            setBrouillon(e.target.value);
            const hex = normaliserHex(e.target.value);
            if (hex) surChangement(hex);
          }}
          onBlur={() => setBrouillon(valeur)}
          aria-invalid={!valide}
          aria-describedby={`${id}-erreur`}
          className={cn(
            'w-full bg-transparent font-mono text-[0.75rem] tracking-tight text-zinc-100 uppercase focus:outline-none',
            !valide && 'text-rose-300',
          )}
        />
        <span id={`${id}-erreur`} className="sr-only" aria-live="polite">
          {valide ? '' : erreur}
        </span>
      </span>
    </div>
  );
}

interface EditeurDeGrainesProps {
  readonly graines: Graines;
  readonly surChangement: (g: Graines) => void;
  readonly t: Traduire;
}

export function EditeurDeGraines({ graines, surChangement, t }: EditeurDeGrainesProps) {
  return (
    <div className="grid grid-cols-2 gap-1.5">
      {CHAMPS_DES_GRAINES.map((champ) => (
        <ChampHex
          key={champ}
          champ={champ}
          valeur={graines[champ]}
          libelle={t(`champs.${champ}`)}
          libelleNuancier={t('nuancier', { champ: t(`champs.${champ}`) })}
          exemple={t('hexExemple')}
          erreur={t('hexInvalide')}
          surChangement={(valeur) => {
            // Changer le primaire ou l'accent à la main rend leurs encres à la dérivation.
            const suite: Graines = { ...graines, [champ]: valeur };
            if (champ === 'primaire') delete (suite as { surPrimaire?: string }).surPrimaire;
            if (champ === 'accent') delete (suite as { surAccent?: string }).surAccent;
            surChangement(suite);
          }}
        />
      ))}
    </div>
  );
}
