'use client';

import { useEffect, useRef, useState } from 'react';
import { useFormState, type DefaultValues, type FieldValues, type Path, type PathValue, type UseFormReturn } from 'react-hook-form';

import { changeesAilleurs, memeValeurLue, sansLaCle, suivreLaRelecture } from '@/lib/saisie-relue';

interface OptionsDuFormulaireRelu<V extends FieldValues> {
  readonly form: UseFormReturn<V>;
  /** Les valeurs lues de l'API, telles que le formulaire les pose à son ouverture. */
  readonly lues: V;
  /** L'objet affiché : un autre objet n'est pas une relecture, il oublie la saisie. */
  readonly identite: number | undefined;
  /** Les champs qui ne disent qu'une chose ensemble (un quartier et son identifiant) : gardés ou suivis ensemble. */
  readonly solidaires?: readonly (readonly (keyof V & string)[])[];
}

/** Ce que les champs d'un formulaire lisent pour dire un conflit (`<ConflitDuChampRelu>`). */
export interface RelectureDuFormulaire {
  readonly lues: Readonly<Record<string, unknown>>;
  /** Les champs touchés dont la valeur enregistrée a changé entre-temps. */
  readonly changees: ReadonlySet<string>;
  /** P330.05 — la valeur d'où la personne est partie : celle d'avant la première relecture si le champ est gardé. */
  readonly departDe: (champ: string) => unknown;
  /** Reprendre la valeur enregistrée d'un champ, et de ceux qui vont avec lui. */
  readonly reprendre: (champ: string) => void;
}

/** Un champ vidé vaut un champ jamais rempli ; une liste, ses éléments dans n'importe quel ordre. */
function memeSaisie(a: unknown, b: unknown): boolean {
  const lisible = (v: unknown) => (v === '' ? null : Array.isArray(v) ? [...v].sort() : v);
  return memeValeurLue(lisible(a), lisible(b));
}

const AUCUN_SOLIDAIRE: readonly (readonly string[])[] = [];

/**
 * TCK-3633 (P303.04) — un formulaire react-hook-form dont la lecture peut se relire pendant la saisie. La règle est dans
 * `lib/saisie-relue` ; un champ touché est ici un champ `dirty`, et le reste après la relecture.
 */
export function useFormulaireRelu<V extends FieldValues>({ form, lues, identite, solidaires = AUCUN_SOLIDAIRE }: OptionsDuFormulaireRelu<V>): RelectureDuFormulaire {
  const { dirtyFields } = useFormState({ control: form.control });
  const [departs, setDeparts] = useState<Partial<V>>({});
  const lecture = useRef({ lues, identite });

  useEffect(() => {
    const avant = lecture.current;
    if (avant.identite === identite && memeValeurLue(avant.lues, lues)) return;
    lecture.current = { lues, identite };
    if (avant.identite !== identite) {
      form.reset(lues as DefaultValues<V>);
      setDeparts({});
      return;
    }
    const valeurs = form.getValues();
    const touches = dirtyFields as Readonly<Record<string, unknown>>;
    const modifiesContre = (reference: V) => {
      const modifies = new Set(Object.keys(lues).filter((cle) => touches[cle] && !memeSaisie(valeurs[cle], reference[cle])));
      for (const groupe of solidaires) if (groupe.some((cle) => modifies.has(cle))) groupe.forEach((cle) => modifies.add(cle));
      return modifies;
    };
    const suivie = suivreLaRelecture<V>({
      valeurs,
      departs,
      avant: avant.lues,
      apres: lues,
      modifiesAvant: modifiesContre(avant.lues),
      modifiesApres: modifiesContre(lues),
    });
    // `keepFieldsRef` : sans lui, un champ gardé VIDE se réenregistre au rendu suivant avec la valeur relue.
    form.reset(lues as DefaultValues<V>, { keepFieldsRef: true });
    for (const cle of Object.keys(suivie.departs)) {
      form.setValue(cle as Path<V>, suivie.valeurs[cle] as PathValue<V, Path<V>>, { shouldDirty: true });
    }
    setDeparts(suivie.departs);
  }, [form, lues, identite, solidaires, dirtyFields, departs]);

  const touches = new Set(Object.keys(dirtyFields));
  return {
    lues,
    changees: changeesAilleurs(departs, lues, touches),
    departDe: (champ) => (champ in departs ? departs[champ] : lues[champ]),
    reprendre: (champ) => {
      const groupe = solidaires.find((g) => g.includes(champ)) ?? [champ];
      for (const cle of groupe) {
        form.setValue(cle as Path<V>, lues[cle] as PathValue<V, Path<V>>, { shouldDirty: true });
        form.clearErrors(cle as Path<V>);
      }
      setDeparts((d) => groupe.reduce<Partial<V>>((reste, cle) => sansLaCle(reste, cle), d));
    },
  };
}
