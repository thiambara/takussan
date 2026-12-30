'use client';

import type * as React from 'react';
import { useFormContext } from 'react-hook-form';

import { FormInput, FormTextarea, ValeurChangeeAilleurs } from '@/components/forms';
import type { ProfilDeChamp } from '@/components/ui/input';
import type { ProfilDeZone } from '@/components/ui/textarea';
import { idDuChamp, type ValeursDeLaFiche } from '@/lib/agence/fiche';
import { cn } from '@/lib/utils';

import { useEtatDuChamp, useFiche } from './contexte';
import { EtiquetteDuChamp, classesDuChamp } from './pieces';

type NomDuChamp = Extract<keyof ValeursDeLaFiche, string>;

interface ChampProps {
  readonly name: NomDuChamp;
  readonly libelle: string;
  readonly aide?: React.ReactNode;
  readonly className?: string;
}

/**
 * TCK-3579 (P303.09) — sous un champ touché, la valeur que l'agence a prise entre-temps, et le geste qui la reprend ;
 * rien sinon. `lisible` : la valeur telle que ce champ la dirait (un montant, des noms de biens).
 *
 * Un interrupteur n'en a pas besoin : touché, il ne peut changer ailleurs que pour la valeur même de la saisie.
 */
export function ConflitDuChamp<C extends NomDuChamp>({
  name,
  champId = idDuChamp(name),
  lisible,
}: {
  readonly name: C;
  readonly champId?: string;
  readonly lisible?: (valeur: ValeursDeLaFiche[C]) => string;
}) {
  const { changees, valeursEnregistrees, reprendre } = useFiche();
  if (!changees.has(name)) return null;
  const valeur = valeursEnregistrees[name];
  return <ValeurChangeeAilleurs valeur={lisible ? lisible(valeur) : String(valeur)} champId={champId} onReprendre={() => reprendre(name)} />;
}

/** Un champ texte de la fiche : son libellé, son étiquette « modifié » / « à remplir », son aide. */
export function ChampDeLaFiche({
  name,
  libelle,
  aide,
  className,
  profil,
  placeholder,
  lisible,
  ...attributs
}: ChampProps & { readonly profil?: ProfilDeChamp; readonly lisible?: (valeur: string) => string } & Omit<
    React.ComponentProps<'input'>,
    'name' | 'defaultValue' | 'value' | 'onChange' | 'onBlur' | 'ref' | 'className'
  >) {
  const { control } = useFormContext<ValeursDeLaFiche>();
  const { modifie, manque } = useEtatDuChamp(name);
  return (
    <div className={className}>
      <FormInput
        control={control}
        name={name}
        label={<EtiquetteDuChamp libelle={libelle} modifie={modifie} manque={manque} />}
        className={cn('h-11 text-corps', classesDuChamp(modifie, manque))}
        // ADR-0135 — le profil et le placeholder de l'appelant, transmis tels quels. Les valeurs de la fiche sont du
        // texte (`ValeursDeLaFiche`) : un profil numérique y garde la chaîne tapée.
        profil={profil}
        garderLeTexte
        placeholder={placeholder}
        {...attributs}
      />
      <ConflitDuChamp name={name} lisible={lisible ? (valeur) => lisible(String(valeur)) : undefined} />
      {aide ? <p className="mt-1 text-pretty text-xs text-muted-foreground">{aide}</p> : null}
    </div>
  );
}

/** Une zone de texte de la fiche, avec son compteur quand elle a une borne. */
export function ZoneDeLaFiche({
  name,
  libelle,
  aide,
  className,
  compteur,
  profil = 'texte-long',
  placeholder,
  ...attributs
}: ChampProps & { readonly compteur?: React.ReactNode; readonly profil?: ProfilDeZone } & Omit<
    React.ComponentProps<'textarea'>,
    'name' | 'defaultValue' | 'value' | 'onChange' | 'onBlur' | 'ref' | 'className'
  >) {
  const { control } = useFormContext<ValeursDeLaFiche>();
  const { modifie, manque } = useEtatDuChamp(name);
  return (
    <div className={className}>
      <FormTextarea
        control={control}
        name={name}
        label={<EtiquetteDuChamp libelle={libelle} modifie={modifie} manque={manque} />}
        className={cn('min-h-[5.5rem] text-corps', classesDuChamp(modifie, manque))}
        profil={profil}
        placeholder={placeholder}
        {...attributs}
      />
      <ConflitDuChamp name={name} />
      {aide || compteur ? (
        <div className="mt-1 flex items-start gap-3">
          {aide ? <p className="min-w-0 flex-1 text-pretty text-xs text-muted-foreground">{aide}</p> : <span className="flex-1" />}
          {compteur ? <p className="flex-none text-xs tabular-nums text-muted-foreground">{compteur}</p> : null}
        </div>
      ) : null}
    </div>
  );
}
