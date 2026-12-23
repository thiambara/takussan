// @vitest-environment jsdom
/** TCK-2814 — le point unique où le statut d'une lecture décide de la reprise. */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { ApiError } from '@/lib/api';
import { ignoresParGit } from '@/test/ignores-git.mjs';
import { erreurAMontrer, erreurRemplaceLEcran, natureDeLErreur } from '../nature-de-l-erreur';

describe('natureDeLErreur (TCK-2814)', () => {
  it.each([
    [new ApiError(401, null), 'session'],
    [new ApiError(403, null), 'refus'],
    [new ApiError(404, null), 'introuvable'],
    [new ApiError(500, null), 'panne'],
    [new ApiError(503, null), 'panne'],
    [new ApiError(429, null), 'panne'],
    [new TypeError('Failed to fetch'), 'panne'],
    [new Error('Server Error'), 'panne'],
    [null, 'panne'],
  ])('%s → %s', (erreur, nature) => {
    expect(natureDeLErreur(erreur)).toBe(nature);
  });
});

describe('erreurAMontrer (TCK-2814)', () => {
  const refus = new ApiError(403, null);
  const panne = new ApiError(500, null);

  it('une panne l’emporte : la reprise relit tout', () => {
    expect(erreurAMontrer(refus, panne)).toBe(panne);
  });

  it('une session fermée passe avant la panne : aucune reprise n’aboutirait', () => {
    const session = new ApiError(401, null);
    expect(erreurAMontrer(refus, panne, session)).toBe(session);
  });

  it('sans panne, la première erreur', () => {
    const absent = new ApiError(404, null);
    expect(erreurAMontrer(null, refus, absent)).toBe(refus);
  });

  it('aucune erreur → null', () => {
    expect(erreurAMontrer(null, undefined)).toBeNull();
  });
});

describe('erreurRemplaceLEcran (TCK-3160)', () => {
  const DEJA_LU = { data: { id: 1 } };

  it.each([
    ['une panne garde la réponse déjà lue', new ApiError(503, null), DEJA_LU, false],
    ['un 429 aussi', new ApiError(429, null), DEJA_LU, false],
    ['le réseau aussi', new TypeError('Failed to fetch'), DEJA_LU, false],
    ['une session fermée aussi : l’écran entier la dit', new ApiError(401, null), DEJA_LU, false],
    ['un refus la remplace', new ApiError(403, null), DEJA_LU, true],
    ['une absence la remplace', new ApiError(404, null), DEJA_LU, true],
    ['un premier chargement en panne n’a rien à garder', new ApiError(503, null), undefined, true],
  ])('%s', (_nom, error, data, attendu) => {
    expect(erreurRemplaceLEcran({ isError: true, error, data })).toBe(attendu);
  });

  it('sans erreur, rien n’est remplacé', () => {
    expect(erreurRemplaceLEcran({ isError: false, error: null, data: undefined })).toBe(false);
  });

  /** Une fiche qui juge `isError || !data` perd la saisie qu'elle porte à la première relecture en panne. */
  it('aucune fiche neuve ne remplace son contenu sur `isError ||`', () => {
    const racine = join(process.cwd(), 'src/components');
    const ignore = ignoresParGit();
    const fautives = readdirSync(racine, { recursive: true, encoding: 'utf8' })
      .filter((f) => /(Detail(Client)?|-detail|VerificationDeLAgence|\/Fiche[A-Z]\w*)\.tsx$/.test(f) && !f.includes('__tests__'))
      .filter((f) => !ignore(join(racine, f)) && /\bisError\s*\|\|\s*!/.test(readFileSync(join(racine, f), 'utf8')))
      .sort();
    // Les fiches de console et de rapprochement, hors de la piste P262.03 : la liste ne fait que rétrécir.
    expect(fautives).toEqual(['admin/PropertyModerationDetail.tsx', 'admin/reconciliation/StatementDetail.tsx', 'admin/super/agency-detail.tsx']);
  });
});
