'use client';

import { type ReactNode, useState } from 'react';

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { ContratDeLIndice } from '@/lib/indice/indice';
import type { CitationDeCase } from '@/lib/indice/presentation';

import { CiterCeChiffre, type CiterCeChiffreProps } from './CiterCeChiffre';

/** Le tableau d'une ville pour un contrat, déjà rendu par le serveur. */
export interface PanneauDeLIndice {
  readonly ville: string;
  readonly contrat: ContratDeLIndice;
  readonly contenu: ReactNode;
}

/** Une citation, rattachée à la ville et au contrat de sa case. */
export type CitationSituee = CitationDeCase & { readonly ville: string; readonly contrat: ContratDeLIndice };

export interface SelectionDeLIndiceProps {
  readonly villes: readonly { readonly slug: string; readonly nom: string }[];
  readonly panneaux: readonly PanneauDeLIndice[];
  readonly citations: readonly CitationSituee[];
  /** La case citée d'emblée pour chaque sélection (`<ville>|<contrat>`) : le plus grand échantillon. */
  readonly initiales: Readonly<Record<string, string>>;
  readonly initiale: { readonly ville: string; readonly contrat: ContratDeLIndice };
  readonly legende: ReactNode;
  readonly libelles: {
    readonly ville: string;
    readonly contrat: string;
    readonly contrats: Readonly<Record<ContratDeLIndice, string>>;
    readonly citer: CiterCeChiffreProps['libelles'];
  };
}

const ORDRE: readonly ContratDeLIndice[] = ['rent', 'sale'];

/**
 * TCK-3032 — le sélecteur de ville et la bascule Location / Vente de la maquette A. **Aucun état dans l'URL** :
 * la page reste une seule URL canonique (`/price-index`), sans facette à canoniser.
 *
 * Tout le contenu est DANS le HTML servi : chaque tableau (ville × contrat) arrive du serveur, et ceux qui ne
 * sont pas choisis restent montés, masqués par `hidden` (`keepMounted` pour les panneaux de contrat) — un robot
 * lit les deux contrats et toutes les villes. « Citer ce chiffre » suit la sélection.
 */
export function SelectionDeLIndice({ villes, panneaux, citations, initiales, initiale, legende, libelles }: SelectionDeLIndiceProps) {
  const [ville, setVille] = useState(initiale.ville);
  const [contrat, setContrat] = useState<ContratDeLIndice>(initiale.contrat);

  const contratsDe = (v: string) => ORDRE.filter((k) => panneaux.some((p) => p.ville === v && p.contrat === k));
  const contratsDeLaVille = contratsDe(ville);
  const tousLesContrats = ORDRE.filter((k) => panneaux.some((p) => p.contrat === k));

  function choisirVille(v: string) {
    setVille(v);
    const possibles = contratsDe(v);
    if (!possibles.includes(contrat) && possibles[0]) setContrat(possibles[0]);
  }

  const cle = `${ville}|${contrat}`;
  const citees = citations.filter((c) => c.ville === ville && c.contrat === contrat);

  return (
    <Tabs value={contrat} onValueChange={(v) => setContrat(v as ContratDeLIndice)} className="block">
      <div className="mt-6 flex flex-wrap items-center gap-2">
        <Select value={ville} onValueChange={(v) => (typeof v === 'string' ? choisirVille(v) : undefined)} items={villes.map((v) => ({ value: v.slug, label: v.nom }))}>
          <SelectTrigger aria-label={libelles.ville} className="h-10 min-w-0 max-w-full bg-card font-medium">
            <span className="font-normal text-muted-foreground" aria-hidden="true">
              {libelles.ville}
            </span>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {villes.map((v) => (
              <SelectItem key={v.slug} value={v.slug}>
                {v.nom}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <TabsList aria-label={libelles.contrat} className="h-auto max-w-full p-1">
          {contratsDeLaVille.map((k) => (
            <TabsTrigger key={k} value={k} className="h-9 flex-none px-3 data-active:bg-card">
              {libelles.contrats[k]}
            </TabsTrigger>
          ))}
        </TabsList>
      </div>
      <div className="mt-6">{legende}</div>
      {tousLesContrats.map((k) => (
        <TabsContent key={k} value={k} keepMounted className="text-base" data-contrat={k}>
          {panneaux
            .filter((p) => p.contrat === k)
            .map((p) => (
              <div key={`${p.ville}|${p.contrat}`} hidden={p.ville !== ville} data-panneau={`${p.ville}|${p.contrat}`}>
                {p.contenu}
              </div>
            ))}
        </TabsContent>
      ))}
      {citees.length > 0 ? (
        <CiterCeChiffre key={cle} className="mt-6" citations={citees} initiale={initiales[cle] ?? citees[0]!.id} libelles={libelles.citer} />
      ) : null}
    </Tabs>
  );
}
