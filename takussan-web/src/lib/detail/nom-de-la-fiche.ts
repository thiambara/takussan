import { nomCompletDe } from '@/lib/identite';
import { getToken } from '@/lib/session';

import { lireLaFiche, type SegmentDeDetail } from './ressource-de-detail';

/** Les fiches dont le titre d'onglet nomme l'objet ; le bail lit sa référence lui-même (`leases/[id]/page.tsx`). */
type SegmentNomme = Exclude<SegmentDeDetail, 'leases'>;

/** Ce que les `show` servent et que le titre peut dire, tous segments confondus. */
interface CeQuiNomme {
  readonly title?: string | null;
  readonly reference_number?: string | null;
  readonly first_name?: string | null;
  readonly last_name?: string | null;
  readonly owner_type?: string | null;
  readonly company_name?: string | null;
  readonly contact?: { readonly full_name?: string | null; readonly first_name?: string | null; readonly last_name?: string | null } | null;
  readonly property?: { readonly title?: string | null } | null;
  readonly lease?: { readonly reference_number?: string | null } | null;
  readonly context?: Pick<CeQuiNomme, 'property' | 'lease'> | null;
}

const bienOuBail = (f: Pick<CeQuiNomme, 'property' | 'lease'> | null | undefined) =>
  f?.property?.title?.trim() || f?.lease?.reference_number;

/**
 * Le titre du bien, la référence quand elle existe, le nom pour un client ou un bailleur : rien d'autre. Ni e-mail
 * ni téléphone, ni le nom d'un visiteur ou d'une pièce, qui resteraient dans l'historique d'un poste partagé.
 */
const NOMS: Record<SegmentNomme, (f: CeQuiNomme) => string | null | undefined> = {
  properties: (f) => f.title,
  customers: (f) => nomCompletDe(f),
  owners: (f) =>
    (f.owner_type === 'company' && f.company_name) || f.contact?.full_name?.trim() || nomCompletDe(f.contact),
  bookings: (f) => f.reference_number,
  visits: bienOuBail,
  inventories: bienOuBail,
  maintenance: bienOuBail,
  documents: (f) => bienOuBail(f.context),
};

/**
 * TCK-4005 (P337.04) — ce qui nomme la fiche dans l'onglet, lu dans la réponse que la sonde du layout a déjà
 * reçue (`lireLaFiche`, mémoïsée : aucune requête de plus). `null` sans jeton, sur une lecture refusée ou en
 * échec, ou quand la fiche n'a rien à nommer : l'appelant garde alors son titre fixe.
 */
export async function nomDeLaFiche(segment: SegmentNomme, id: number): Promise<string | null> {
  const token = await getToken();
  if (!token) return null;
  try {
    const fiche = (await lireLaFiche(segment, token, id)) as CeQuiNomme | null | undefined;
    return (fiche && NOMS[segment](fiche)?.trim()) || null;
  } catch {
    return null;
  }
}
