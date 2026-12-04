import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

/**
 * TCK-3070 (audit 13, décision 6a) — **garde à cliquet** : chaque écran d'un geste qui touche toute la plateforme
 * importe `RecapitulatifDuGeste`, OU figure sur la liste « en attente » qui nomme le ticket qui le branchera.
 *
 *  · la liste ne peut que rétrécir : une entrée hors du `PLAFOND` livré rougit, et le plafond ne grandit pas ;
 *  · une entrée périmée rougit aussi : un fichier déjà branché qui reste « en attente » doit retirer sa ligne ;
 *  · la phrase à retaper (`phraseARetaper`) reste aux gestes de MASSE irréversibles — tout rejouer, supprimer, dans
 *    `failed-jobs.tsx` seul — : passée à un geste unitaire, elle rougit.
 *
 * Le juge est une fonction pure (`juger`), éprouvée sur des cas synthétiques permanents (l'ablation écrite une fois
 * pour toutes) ; l'arbre réel passe par le même juge.
 */

type Ticket = `TCK-${number}`;

/** L'inventaire des gestes de 6a (table du ticket TCK-3070), et le relevé de TCK-3045 (abonnement d'une agence). */
const ECRANS_DES_GESTES: Readonly<Record<string, Ticket>> = {
  'src/components/admin/super/maintenance.tsx': 'TCK-3074',
  'src/components/admin/super/failed-jobs.tsx': 'TCK-3072',
  'src/components/admin/super/platform-settings.tsx': 'TCK-3075',
  'src/components/admin/super/feature-flags.tsx': 'TCK-3075',
  'src/components/admin/super/integrations.tsx': 'TCK-3076',
  'src/components/admin/super/ai/AiUsagesPanel.tsx': 'TCK-3078',
  'src/components/admin/super/ai/AiModelsPanel.tsx': 'TCK-3078',
  'src/components/admin/super/ai/AiRolesPanel.tsx': 'TCK-3078',
  'src/components/billing/AdminAgencySubscriptionPanel.tsx': 'TCK-3084',
};

/** Ce qui n'est pas encore branché. Chaque ticket de la table RETIRE sa ligne en branchant son écran. */
const EN_ATTENTE: readonly string[] = [
  // TCK-3074 — `maintenance.tsx` branché : programmer et annuler passent par le récapitulatif.
  // TCK-3072 — `failed-jobs.tsx` branché : rejouer, tout rejouer et supprimer passent par le récapitulatif.
  // TCK-3075 — `platform-settings.tsx` et `feature-flags.tsx` branchés : enregistrer les réglages et régler une fonction passent par le récapitulatif.
  // TCK-3076 — `integrations.tsx` branché : « Remplacer des identifiants… » passe par le récapitulatif.
  // TCK-3078 — `AiUsagesPanel.tsx`, `AiModelsPanel.tsx` et `AiRolesPanel.tsx` branchés : couper un usage, retirer un modèle et réinitialiser une chaîne passent par le récapitulatif.
  // TCK-3084 — `AdminAgencySubscriptionPanel` branché (« Changer de plan » par `RecapitulatifDuGeste`) : ligne retirée.
];

/** La liste livrée par TCK-3070 : `EN_ATTENTE` n'en sort jamais. Ce plafond ne s'allonge pas. */
const PLAFOND: readonly string[] = Object.keys(ECRANS_DES_GESTES);
const TAILLE_DU_PLAFOND = 9;

/** Où la phrase à retaper est permise, et avec quelles valeurs : tout rejouer (`REJOUER`), supprimer (`SUPPRIMER`). */
const PHRASES_PERMISES: Readonly<Record<string, readonly string[]>> = {
  'src/components/admin/super/failed-jobs.tsx': ['"REJOUER"', "'REJOUER'", '"SUPPRIMER"', "'SUPPRIMER'", 'RETRY_ALL_PHRASE', 'DELETE_PHRASE'],
};

const IMPORT_DE_LA_BRIQUE = /import\s*\{[^}]*\bRecapitulatifDuGeste\b[^}]*\}\s*from\s*['"][^'"]*briques(?:\/RecapitulatifDuGeste|\/index)?['"]/;
/** `phraseARetaper=` suivie de sa valeur : `"X"`, `'X'`, `{X}` ou `{'X'}`. */
const PHRASE = /phraseARetaper\s*=\s*(?:\{\s*([^}]+?)\s*\}|("[^"]*"|'[^']*'))/g;

interface Source {
  readonly chemin: string;
  readonly texte: string;
}

/** Les manquements de l'arbre : une ligne par écran fautif, motif compris. */
function juger(
  sources: readonly Source[],
  enAttente: readonly string[],
  plafond: readonly string[] = PLAFOND,
): string[] {
  const fautes: string[] = [];
  const attente = new Set(enAttente);
  for (const entree of enAttente) {
    if (!plafond.includes(entree)) fautes.push(`${entree} : ajouté à « en attente » — la liste ne peut que rétrécir`);
  }
  for (const { chemin, texte } of sources) {
    if (!plafond.includes(chemin)) continue;
    const branche = IMPORT_DE_LA_BRIQUE.test(texte);
    if (!branche && !attente.has(chemin)) {
      fautes.push(`${chemin} : n'importe pas RecapitulatifDuGeste et n'est pas « en attente » (${ECRANS_DES_GESTES[chemin] ?? '?'})`);
    }
    if (branche && attente.has(chemin)) {
      fautes.push(`${chemin} : déjà branché, retirez sa ligne « en attente »`);
    }
    for (const m of texte.matchAll(PHRASE)) {
      const valeur = (m[1] ?? m[2] ?? '').trim();
      if (!(PHRASES_PERMISES[chemin] ?? []).includes(valeur)) {
        fautes.push(`${chemin} : phraseARetaper=${valeur} sur un geste unitaire — réservée à tout rejouer et supprimer`);
      }
    }
  }
  return fautes;
}

const RACINE = process.cwd();
const lire = (chemin: string): Source => ({ chemin, texte: readFileSync(join(RACINE, chemin), 'utf8') });

describe('gestes de toute la plateforme — RecapitulatifDuGeste (TCK-3070)', () => {
  it('chaque écran de la table existe', () => {
    for (const chemin of PLAFOND) expect(existsSync(join(RACINE, chemin)), chemin).toBe(true);
  });

  it('l’arbre est en règle : branché, ou « en attente » de son ticket', () => {
    expect(juger(PLAFOND.map(lire), EN_ATTENTE)).toEqual([]);
  });

  it('le plafond ne grandit pas', () => {
    expect(PLAFOND).toHaveLength(TAILLE_DU_PLAFOND);
    expect(EN_ATTENTE.length).toBeLessThanOrEqual(TAILLE_DU_PLAFOND);
  });
});

describe('le juge — cas permanents (ablations écrites)', () => {
  const MAINT = 'src/components/admin/super/maintenance.tsx';
  const TACHES = 'src/components/admin/super/failed-jobs.tsx';
  const BRANCHE = "import { RecapitulatifDuGeste } from './briques';\n<RecapitulatifDuGeste effet={e} />";
  const BRANCHE_PAR_FICHIER = "import { RecapitulatifDuGeste, AvantApres } from '@/components/admin/super/briques/RecapitulatifDuGeste';";

  it('un écran branché, hors de la liste : vert (import par l’index comme par le fichier)', () => {
    expect(juger([{ chemin: MAINT, texte: BRANCHE }], [])).toEqual([]);
    expect(juger([{ chemin: MAINT, texte: BRANCHE_PAR_FICHIER }], [])).toEqual([]);
  });

  it('retirer l’import d’un écran déjà branché (et sorti de la liste) : rouge', () => {
    expect(juger([{ chemin: MAINT, texte: '<ConfirmActionDialog />' }], [])).toEqual([
      expect.stringContaining("n'importe pas RecapitulatifDuGeste"),
    ]);
  });

  it('ajouter une entrée « en attente » : rouge', () => {
    expect(juger([], ['src/components/admin/super/announcements.tsx'])).toEqual([
      expect.stringContaining('la liste ne peut que rétrécir'),
    ]);
  });

  it('un écran branché qui reste « en attente » : rouge (la ligne doit partir)', () => {
    expect(juger([{ chemin: MAINT, texte: BRANCHE }], [MAINT])).toEqual([expect.stringContaining('déjà branché')]);
  });

  it('phraseARetaper sur un geste unitaire : rouge ; sur tout rejouer ou supprimer : vert', () => {
    expect(juger([{ chemin: MAINT, texte: `${BRANCHE}\n<RecapitulatifDuGeste phraseARetaper="FERMER" />` }], [])).toEqual([
      expect.stringContaining('geste unitaire'),
    ]);
    expect(juger([{ chemin: TACHES, texte: `${BRANCHE}\n<RecapitulatifDuGeste phraseARetaper={'REJOUER UNE'} />` }], [])).toEqual([
      expect.stringContaining('geste unitaire'),
    ]);
    expect(
      juger([{ chemin: TACHES, texte: `${BRANCHE}\nphraseARetaper={RETRY_ALL_PHRASE}\nphraseARetaper="SUPPRIMER"` }], []),
    ).toEqual([]);
  });
});
