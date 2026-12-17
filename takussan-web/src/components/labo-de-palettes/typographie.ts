/**
 * TCK-3095 — le catalogue de polices du labo du design system.
 *
 * Les polices de marque (SF Pro, Airbnb Cereal, Söhne, Aeonik…) ne sont pas libres : chaque thème prend une
 * SUBSTITUTE libre, servie par Google Fonts à la demande — en local et en préproduction seulement (ADR-0146) ; la
 * production ne charge rien de ce module. « Système » rend la police du poste : SF Pro sur un Mac ou un iPhone.
 */

export type GenreDePolice = 'sans' | 'serif' | 'systeme';

export interface Police {
  readonly id: string;
  /** Nom propre de la police — jamais traduit (« Système », lui, l'est : `typo.systeme`). */
  readonly nom: string;
  readonly genre: GenreDePolice;
  /** Le paramètre `family=` de l'API Google Fonts (CSS2), axes compris. Absent : police du poste. */
  readonly google?: string;
}

export const POLICES: readonly Police[] = [
  { id: 'systeme', nom: 'system-ui', genre: 'systeme' },
  { id: 'bricolage', nom: 'Bricolage Grotesque', genre: 'sans', google: 'Bricolage Grotesque:wght@200..800' },
  { id: 'dm-sans', nom: 'DM Sans', genre: 'sans', google: 'DM Sans:wght@100..1000' },
  { id: 'inter', nom: 'Inter', genre: 'sans', google: 'Inter:wght@100..900' },
  { id: 'inter-tight', nom: 'Inter Tight', genre: 'sans', google: 'Inter Tight:wght@100..900' },
  { id: 'manrope', nom: 'Manrope', genre: 'sans', google: 'Manrope:wght@200..800' },
  { id: 'nunito-sans', nom: 'Nunito Sans', genre: 'sans', google: 'Nunito Sans:wght@200..1000' },
  { id: 'plus-jakarta', nom: 'Plus Jakarta Sans', genre: 'sans', google: 'Plus Jakarta Sans:wght@200..800' },
  { id: 'figtree', nom: 'Figtree', genre: 'sans', google: 'Figtree:wght@300..900' },
  { id: 'outfit', nom: 'Outfit', genre: 'sans', google: 'Outfit:wght@100..900' },
  { id: 'sora', nom: 'Sora', genre: 'sans', google: 'Sora:wght@100..800' },
  { id: 'space-grotesk', nom: 'Space Grotesk', genre: 'sans', google: 'Space Grotesk:wght@300..700' },
  { id: 'work-sans', nom: 'Work Sans', genre: 'sans', google: 'Work Sans:wght@100..900' },
  { id: 'ibm-plex', nom: 'IBM Plex Sans', genre: 'sans', google: 'IBM Plex Sans:wght@100..700' },
  { id: 'fraunces', nom: 'Fraunces', genre: 'serif', google: 'Fraunces:wght@100..900' },
  { id: 'playfair', nom: 'Playfair Display', genre: 'serif', google: 'Playfair Display:wght@400..900' },
  { id: 'instrument-serif', nom: 'Instrument Serif', genre: 'serif', google: 'Instrument Serif' },
];

export function policeParId(id: string | null | undefined): Police | undefined {
  return id ? POLICES.find((p) => p.id === id) : undefined;
}

/** La pile `font-family` d'une police, avec un repli du même genre. */
export function pileDePolice(p: Police): string {
  if (p.genre === 'systeme') return `system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  if (p.genre === 'serif') return `"${p.nom}", ui-serif, Georgia, serif`;
  return `"${p.nom}", ui-sans-serif, system-ui, sans-serif`;
}

const API = 'https://fonts.googleapis.com/css2';

function familles(polices: readonly Police[]): string {
  return [...new Set(polices.map((p) => p.google).filter((g): g is string => Boolean(g)))]
    .map((g) => `family=${encodeURIComponent(g).replace(/%20/g, '+').replace(/%3A/gi, ':').replace(/%40/g, '@')}`)
    .join('&');
}

/** La feuille Google Fonts des polices choisies, ou `null` s'il n'y a rien à charger (charte, police du poste). */
export function urlDesPolices(polices: readonly (Police | undefined)[]): string | null {
  const parametres = familles(polices.filter((p): p is Police => Boolean(p)));
  return parametres ? `${API}?${parametres}&display=swap` : null;
}

/**
 * La feuille des APERÇUS du catalogue : chaque police réduite aux seuls glyphes de l'échantillon (`text=`), quelques
 * kilo-octets pour tout le catalogue. Sans axes : l'aperçu se montre dans la graisse par défaut.
 */
export function urlDesApercus(echantillon: string): string {
  const parametres = POLICES.filter((p) => p.google)
    .map((p) => `family=${encodeURIComponent(p.google!.split(':')[0]!).replace(/%20/g, '+')}`)
    .join('&');
  return `${API}?${parametres}&text=${encodeURIComponent(echantillon)}&display=swap`;
}
