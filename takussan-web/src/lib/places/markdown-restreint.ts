/**
 * TCK-3027 (ADR-0141 § 5, models-spec § 137) — la lecture du Markdown RESTREINT d'un texte de lieu, en un arbre
 * que le rendu transforme en éléments React. Jamais de HTML injecté : il n'y a pas de `dangerouslySetInnerHTML`
 * en aval, et un fragment qui ressemblerait à une balise reste du texte.
 *
 * La grammaire est celle que l'API admet (`App\Rules\MarkdownRestreint`) : titres `##` et `###`, paragraphes,
 * listes `- ` / `* ` et `1. `, gras `**…**`, liens internes `[texte](/chemin)`. Un lien dont la cible n'est pas
 * un chemin du site (`/…`, jamais `//…`) reste du texte : le rendu ne fait pas confiance à la saisie.
 */

export type Enligne =
  | { readonly type: 'texte'; readonly texte: string }
  | { readonly type: 'gras'; readonly texte: string }
  | { readonly type: 'lien'; readonly texte: string; readonly href: string };

export type Bloc =
  | { readonly type: 'titre'; readonly niveau: 2 | 3; readonly contenu: Enligne[] }
  | { readonly type: 'paragraphe'; readonly contenu: Enligne[] }
  | { readonly type: 'liste'; readonly ordonnee: boolean; readonly items: Enligne[][] };

const PUCE = /^\s*[-*]\s+(.*)$/;
const NUMERO = /^\s*\d+\.\s+(.*)$/;
const TITRE = /^\s*(#{2,3})\s+(.*)$/;

/** Une cible de lien admise : un chemin du site. */
export function lienInterne(href: string): boolean {
  return href.startsWith('/') && !href.startsWith('//') && !href.includes('\\');
}

export function lireEnligne(texte: string): Enligne[] {
  const sortie: Enligne[] = [];
  const motif = /\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)\s]*)\)/g;
  let fin = 0;
  for (const m of texte.matchAll(motif)) {
    const debut = m.index ?? 0;
    if (debut > fin) sortie.push({ type: 'texte', texte: texte.slice(fin, debut) });
    if (m[1] !== undefined) {
      sortie.push({ type: 'gras', texte: m[1] });
    } else if (m[2] !== undefined && m[3] !== undefined && lienInterne(m[3])) {
      sortie.push({ type: 'lien', texte: m[2], href: m[3] });
    } else {
      sortie.push({ type: 'texte', texte: m[0] });
    }
    fin = debut + m[0].length;
  }
  if (fin < texte.length) sortie.push({ type: 'texte', texte: texte.slice(fin) });
  return sortie;
}

export function lireMarkdownRestreint(source: string): Bloc[] {
  const blocs: Bloc[] = [];
  let paragraphe: string[] = [];
  let liste: { ordonnee: boolean; items: Enligne[][] } | null = null;

  const fermer = () => {
    if (paragraphe.length > 0) {
      blocs.push({ type: 'paragraphe', contenu: lireEnligne(paragraphe.join(' ')) });
      paragraphe = [];
    }
    if (liste) {
      blocs.push({ type: 'liste', ...liste });
      liste = null;
    }
  };

  for (const ligne of source.split(/\r?\n/)) {
    if (ligne.trim() === '') {
      fermer();
      continue;
    }
    const titre = TITRE.exec(ligne);
    if (titre) {
      fermer();
      blocs.push({ type: 'titre', niveau: titre[1].length === 2 ? 2 : 3, contenu: lireEnligne(titre[2].trim()) });
      continue;
    }
    const puce = PUCE.exec(ligne);
    const numero = puce ? null : NUMERO.exec(ligne);
    if (puce || numero) {
      const ordonnee = numero !== null;
      if (paragraphe.length > 0 || (liste && liste.ordonnee !== ordonnee)) fermer();
      liste ??= { ordonnee, items: [] };
      liste.items.push(lireEnligne(((puce ?? numero) as RegExpExecArray)[1].trim()));
      continue;
    }
    if (liste) fermer();
    paragraphe.push(ligne.trim());
  }
  fermer();
  return blocs;
}
