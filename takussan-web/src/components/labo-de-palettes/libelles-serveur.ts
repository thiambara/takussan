import { getTranslations } from 'next-intl/server';

import type { LibellesDuLabo } from './libelles';

/** TCK-3094 — les libellés du labo, dans la langue de la requête (cf. `libelles.ts`). */
export async function libellesDuLaboDePalettes(): Promise<LibellesDuLabo> {
  const t = await getTranslations();
  return t.raw('laboDePalettes') as LibellesDuLabo;
}
