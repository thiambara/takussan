import type { LangueDeGuide } from './langues';

/**
 * La typographie française d'un titre de guide : une espace INSÉCABLE avant `: ; ! ?` et `»`, après `«`.
 *
 * Relevé de fidélité du 2026-12-01 : à 1280, « Le bail d’habitation au Sénégal : loyer, encadrement et
 * congé » passait à la ligne AVANT le deux-points, qui ouvrait la seconde ligne. Le frontmatter reste écrit
 * avec des espaces ordinaires (une insécable invisible dans une source relue à la main se perd à la
 * première retouche) : c'est le rendu qui les pose. L'anglais n'a pas d'espace avant ces signes.
 */
export function titreTypographie(texte: string, langue: LangueDeGuide): string {
  if (langue !== 'fr') return texte;
  return texte.replace(/ ([:;!?»])/g, ' $1').replace(/« /g, '« ');
}
