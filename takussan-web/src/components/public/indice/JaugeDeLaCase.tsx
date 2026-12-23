import type { CaseDeLIndice } from '@/lib/indice/indice';
import { cn } from '@/lib/utils';

/** L'échelle d'un tableau de l'indice : bornes en F CFA, partagées par toutes ses cases. */
export type EchelleDeLaJauge = { readonly min: number; readonly max: number };

/**
 * TCK-3032 — l'échelle de la maquette (`echelleDe`, kit des maquettes SEO) : du plus petit Q1 au plus grand Q3
 * des cases du TABLEAU (une ville × un contrat), plus 8 % de marge de chaque côté, jamais sous 0. Une seule
 * échelle par tableau : deux jauges d'un même tableau se comparent à l'œil ; location et vente n'en partagent
 * jamais une (loyer mensuel et prix au m² ne se mesurent pas sur le même axe).
 *
 * ⚠ L'appelant ne passe QUE des cases publiées (`casesPubliees`) : sinon le Q3 d'une case sous le seuil
 * déplacerait toutes les jauges — une fuite par la géométrie.
 *
 * `null` sans case ; une étendue nulle (une case dont Q1 = Q3) s'ouvre autour de sa valeur, jamais `NaN`.
 */
export function echelleDeLaJauge(cases: readonly Pick<CaseDeLIndice, 'q1' | 'q3' | 'median'>[]): EchelleDeLaJauge | null {
  const valeurs = cases.flatMap((c) => [c.q1, c.q3, c.median]).filter((v) => Number.isFinite(v));
  if (valeurs.length === 0) return null;
  const bas = Math.min(...valeurs);
  const haut = Math.max(...valeurs);
  const marge = haut > bas ? (haut - bas) * 0.08 : Math.max(Math.abs(haut) * 0.1, 1);
  return { min: Math.max(0, bas - marge), max: haut + marge };
}

/** La position d'une valeur sur l'échelle, en pourcentage borné à [0, 100]. */
export function positionSurLEchelle(valeur: number, echelle: EchelleDeLaJauge): number {
  const etendue = echelle.max - echelle.min;
  if (!(etendue > 0) || !Number.isFinite(valeur)) return 50;
  return Math.min(100, Math.max(0, ((valeur - echelle.min) / etendue) * 100));
}

const pourcent = (v: number) => `${v.toFixed(2)}%`;

/**
 * La jauge d'une case : un filet (l'échelle du tableau), la barre Q1–Q3 et le point de la médiane — les mêmes
 * marques que la légende (`MarqueMediane`, `MarqueFourchette`). Décorative : `aria-hidden`, les chiffres restent
 * dans le texte de la case.
 */
export function JaugeDeLaCase({ c, echelle, className }: { readonly c: Pick<CaseDeLIndice, 'q1' | 'q3' | 'median'>; readonly echelle: EchelleDeLaJauge; readonly className?: string }) {
  const q1 = positionSurLEchelle(Math.min(c.q1, c.q3), echelle);
  const q3 = positionSurLEchelle(Math.max(c.q1, c.q3), echelle);
  const mediane = positionSurLEchelle(c.median, echelle);
  return (
    <span className={cn('relative block h-3', className)} aria-hidden="true" data-jauge>
      <span className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-border" />
      <span
        data-jauge-fourchette
        className="absolute top-1/2 h-2 -translate-y-1/2 rounded-full bg-primary/30"
        style={{ left: pourcent(q1), width: pourcent(q3 - q1) }}
      />
      <span
        data-jauge-mediane
        className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-card bg-primary"
        style={{ left: pourcent(mediane) }}
      />
    </span>
  );
}

/** Les marques de la légende : exactement celles des cases. */
export function MarqueMediane() {
  return <span className="inline-block size-3 flex-none rounded-full border-2 border-card bg-primary" aria-hidden="true" data-legende-mediane />;
}

export function MarqueFourchette() {
  return <span className="inline-block h-2 w-5 flex-none rounded-full bg-primary/30" aria-hidden="true" data-legende-fourchette />;
}
