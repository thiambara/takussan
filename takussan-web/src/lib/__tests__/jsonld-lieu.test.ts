import { describe, expect, it } from 'vitest';

import { jsonLdLieu } from '../jsonld-lieu';
import { TEXTE, mermoz } from '../places/__tests__/fixtures';
import type { TexteDuLieu } from '../places/lieux';

/** TCK-3132 (P256.06) — la rédaction est une organisation, comme l'auteur d'un guide ; une personne qui signe reste une personne. */
describe('jsonLdLieu — l’auteur du texte', () => {
  const noeud = (texte: Partial<TexteDuLieu>) => jsonLdLieu(mermoz({ text: { ...TEXTE, ...texte } }), '/places/dakar/mermoz', 'fr');

  it('la rédaction, que l’API reconnaît : une `Organization` ; le relecteur reste une personne', () => {
    const n = noeud({ author_name: 'Rédaction Takussan', signed_by_editorial_team: true });
    expect(n.author).toEqual({ '@type': 'Organization', name: 'Rédaction Takussan' });
    expect(n.reviewedBy).toEqual({ '@type': 'Person', name: TEXTE.reviewed_by });
  });

  it('toute autre signature : une `Person` ; aucune : pas d’auteur', () => {
    expect(noeud({ author_name: 'Awa Ndiaye' }).author).toEqual({ '@type': 'Person', name: 'Awa Ndiaye' });
    expect(noeud({ author_name: null }).author).toBeUndefined();
  });
});
