'use client';

import { useEffect, useState } from 'react';
import { Check, Copy, Quote } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { CitationDeCase } from '@/lib/indice/presentation';
import { cn } from '@/lib/utils';

export interface CiterCeChiffreProps {
  /** Les citations des seules cases PUBLIÉES, construites côté serveur dans la locale de la page. */
  readonly citations: readonly CitationDeCase[];
  /** La case citée au premier rendu (le plus grand échantillon). */
  readonly initiale: string;
  readonly libelles: { readonly titre: string; readonly choisir: string; readonly copier: string; readonly copie: string };
  readonly idTitre?: string;
  readonly className?: string;
}

/**
 * « Citer ce chiffre » (TCK-3032, maquette D) : la phrase de la case choisie, et un bouton qui copie
 * EXACTEMENT cette phrase — la même chaîne, sans reconstruction (AC4). Aucune citation sans case publiée :
 * le composant ne rend rien quand la liste est vide.
 *
 * Les libellés arrivent par props : l'îlot client ne lit aucun espace du dictionnaire.
 */
export function CiterCeChiffre({ citations, initiale, libelles, idTitre = 'citer-ce-chiffre', className }: CiterCeChiffreProps) {
  const [choix, setChoix] = useState(initiale);
  const [copie, setCopie] = useState(false);

  useEffect(() => {
    if (!copie) return;
    const minuteur = window.setTimeout(() => setCopie(false), 2000);
    return () => window.clearTimeout(minuteur);
  }, [copie]);

  const citation = citations.find((c) => c.id === choix) ?? citations[0];
  if (!citation) return null;

  async function copier(phrase: string) {
    try {
      await navigator.clipboard.writeText(phrase);
      setCopie(true);
    } catch {
      // Presse-papiers refusé (contexte non sûr, permission) : la phrase reste lisible et sélectionnable.
    }
  }

  const Icone = copie ? Check : Copy;
  return (
    <section aria-labelledby={idTitre} className={cn('rounded-xl bg-secondary p-4 sm:p-5', className)}>
      <h2 id={idTitre} className="flex items-center gap-2 font-display text-base font-semibold text-foreground">
        <Quote className="size-4 text-primary-deep" aria-hidden="true" />
        {libelles.titre}
      </h2>
      {citations.length > 1 ? (
        <Select
          value={citation.id}
          onValueChange={(v) => setChoix(typeof v === 'string' ? v : citation.id)}
          items={citations.map((c) => ({ value: c.id, label: c.libelle }))}
        >
          <SelectTrigger aria-label={libelles.choisir} className="mt-3 w-full max-w-full bg-card sm:w-auto">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {citations.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.libelle}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : null}
      <p data-citation className="mt-3 text-sm leading-relaxed text-foreground">
        {citation.phrase}
      </p>
      <Button type="button" className="mt-3" onClick={() => void copier(citation.phrase)}>
        <Icone aria-hidden="true" />
        {copie ? libelles.copie : libelles.copier}
      </Button>
      <span className="sr-only" role="status">
        {copie ? libelles.copie : ''}
      </span>
    </section>
  );
}
