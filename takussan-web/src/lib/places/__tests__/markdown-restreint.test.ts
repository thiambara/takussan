import { describe, expect, it } from 'vitest';

import { lienInterne, lireEnligne, lireMarkdownRestreint } from '../markdown-restreint';

/** TCK-3027 — la lecture du Markdown restreint des textes de lieu : la grammaire de l'API, rien d'autre. */
describe('lireMarkdownRestreint — TCK-3027', () => {
  it('lit titres 2 et 3, paragraphes et listes', () => {
    const blocs = lireMarkdownRestreint('## Vivre ici\n\nUne ligne\nqui continue.\n\n### Annonces\n- un\n- deux\n\n1. premier\n2. second');
    expect(blocs).toEqual([
      { type: 'titre', niveau: 2, contenu: [{ type: 'texte', texte: 'Vivre ici' }] },
      { type: 'paragraphe', contenu: [{ type: 'texte', texte: 'Une ligne qui continue.' }] },
      { type: 'titre', niveau: 3, contenu: [{ type: 'texte', texte: 'Annonces' }] },
      { type: 'liste', ordonnee: false, items: [[{ type: 'texte', texte: 'un' }], [{ type: 'texte', texte: 'deux' }]] },
      { type: 'liste', ordonnee: true, items: [[{ type: 'texte', texte: 'premier' }], [{ type: 'texte', texte: 'second' }]] },
    ]);
  });

  it('lit le gras et les liens internes', () => {
    expect(lireEnligne('Voir **Mermoz** et [les annonces](/places/dakar/mermoz).')).toEqual([
      { type: 'texte', texte: 'Voir ' },
      { type: 'gras', texte: 'Mermoz' },
      { type: 'texte', texte: ' et ' },
      { type: 'lien', texte: 'les annonces', href: '/places/dakar/mermoz' },
      { type: 'texte', texte: '.' },
    ]);
  });

  it('laisse en texte un lien externe, protocole relatif ou javascript, et toute balise', () => {
    for (const cible of ['https://exemple.com', '//exemple.com', 'javascript:alert(1)']) {
      const lu = lireEnligne(`[x](${cible})`);
      expect(lu.every((n) => n.type === 'texte')).toBe(true);
      expect(lu.map((n) => n.texte).join('')).toBe(`[x](${cible})`);
      expect(lienInterne(cible)).toBe(false);
    }
    expect(lireMarkdownRestreint('<script>alert(1)</script>')).toEqual([
      { type: 'paragraphe', contenu: [{ type: 'texte', texte: '<script>alert(1)</script>' }] },
    ]);
  });
});
