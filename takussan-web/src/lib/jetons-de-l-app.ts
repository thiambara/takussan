/**
 * TCK-2685 (ADR-0106 § 3, ADR-0107 § 4) — les NOMS des jetons de la partie connectée, déclarés dans
 * le bloc `jetons-de-l-app` de `src/app/globals.css`.
 *
 * Ils vivent ici pour une raison mesurée : `tailwind-merge` ne connaît que l'échelle de Tailwind.
 * Sans cette table, `cn('text-ui', 'text-foreground')` rendait `text-foreground` seul — `text-ui`,
 * inconnu, était pris pour une COULEUR et écrasé par la suivante, sans erreur ; `cn('shadow-feuille',
 * 'shadow-sm')` gardait les deux. `src/lib/utils.ts` étend la fusion avec ces noms, et
 * `jetons-de-l-app.test.ts` confronte cette table au bloc de `globals.css`, dans les deux sens :
 * un jeton déclaré là sans être nommé ici fait rougir.
 *
 * La valeur en px de la maquette, au réglage par défaut du navigateur, à toute largeur.
 */
export const TAILLES_DE_TEXTE = {
  pastille: 10,
  legende: 11,
  // ADR-0142, amendement du 2026-12-03 — le 12 px de la console (détail, aide, pastille).
  detail: 12,
  ui: 13,
  onglet: 14,
  corps: 15,
  action: 16,
  'titre-court': 17,
  'affiche-22': 22,
  'affiche-26': 26,
  'affiche-28': 28,
  'affiche-32': 32,
  'affiche-40': 40,
  'affiche-44': 44,
} as const satisfies Record<string, number>;

export type TailleDeTexte = keyof typeof TAILLES_DE_TEXTE;

/** Espacement des lettres (`tracking-titre` −0,02 em, `tracking-surtitre` 0,08 em). */
export const ESPACEMENTS_DE_LETTRES = ['titre', 'surtitre'] as const;

/** Tailles nommées hors de l'échelle ×0,9 (`size-icone` : 18 px). */
export const TAILLES_FIXES = ['icone'] as const;

/** Ombres nommées. */
export const OMBRES = ['barre-collante', 'filet', 'bouton-photo', 'actif', 'panneau', 'feuille', 'carte-d-entree', 'carte-levee', 'panneau-cloche', 'barre-flottante', 'pastille-flottante', 'contour-vignette', 'pastille-retrait'] as const;

/** Le point de rupture de la bande ≥ 1440 (ADR-0106 § 4). */
export const POINTS_DE_RUPTURE = ['w1440'] as const;

/**
 * TCK-2686 — les jetons de l'ÉCHELLE DE DENSITÉ de `/app` (bloc `densite-de-l-app` de
 * `globals.css`), rangés par espace de nom de Tailwind (`--<espace>-<nom>`). Chaque primitive lit
 * sa hauteur et quelques teintes dans l'un d'eux ; la portée `/app` les redéfinit. `tailwind-merge`
 * doit les connaître pour qu'une classe d'appelant (`h-11`, `text-destructive`) REMPLACE le jeton
 * au lieu de cohabiter avec lui — c'est ce qui laisse la main à l'appelant.
 * `src/app/__tests__/densite-de-l-app.test.ts` confronte cette table au bloc.
 */
export const DENSITE_DE_L_APP = {
  spacing: [
    'controle',
    'controle-petit',
    'controle-action',
    'controle-confortable',
    'petit-bouton-x',
    'petit-bouton-espace',
    'zone-texte-y',
  ],
  radius: ['petit-bouton'],
  // TCK-2712 (7) — `bouton` : le texte de `Button` (default, lg), 14 px au pouce dès `lg` aussi.
  text: ['petit-bouton', 'champ', 'declencheur', 'bouton'],
  leading: ['zone-texte'],
  color: ['fond-champ', 'fond-contour', 'encre-bouton-doux', 'encre-discrete', 'bord-danger'],
  'font-weight': ['bouton-doux'],
} as const satisfies Record<string, readonly string[]>;

/**
 * TCK-2687 — les jetons du bloc `primitives-de-l-app` de `globals.css` : tailles et repli de
 * l'avatar. Même raison que `DENSITE_DE_L_APP` : `cn('bg-fond-avatar', 'bg-foreground')` doit rendre
 * `bg-foreground` seul, la teinte de l'appelant l'emporte sur celle de la portée `/app`.
 */
export const PRIMITIVES_DE_L_APP = {
  spacing: ['avatar-28', 'avatar-32', 'avatar-36', 'avatar-40', 'avatar-44', 'avatar-48', 'avatar-52', 'panneau', 'toast'],
  text: ['avatar-28', 'avatar-32', 'avatar-36', 'avatar-40', 'avatar-44', 'avatar-48', 'avatar-52'],
  /** TCK-2690 — `controle-vide` : bord de la case vide, piste de l'interrupteur éteint. */
  color: ['fond-avatar', 'encre-avatar', 'controle-vide'],
  /** TCK-2690 — le rayon de la case à cocher (5 px). */
  radius: ['case'],
} as const satisfies Record<string, readonly string[]>;

/**
 * ADR-0142, amendement du 2026-12-03 — les jetons du bloc `portee-de-la-console` de `globals.css` : ce que
 * lisent `Button`, `Select`, `PuceDeFiltre`, `DataTable`, `StatusBadge`, `Label`, `PanneauDroit` et
 * `DialogTitle`. Hors portée, chacun vaut la classe d'avant ; la portée de la console les redéfinit.
 * Même raison que `DENSITE_DE_L_APP` : la classe d'un appelant (`h-11`, `text-lg`) doit REMPLACER le
 * jeton. `src/app/__tests__/portee-de-la-console.test.ts` confronte cette table au bloc.
 */
export const PORTEE_DE_LA_CONSOLE = {
  // Lot fidélité 5 — la position de `ui/Dialog` (haut, décalage, hauteur maximale).
  spacing: ['bouton', 'bouton-x', 'selecteur', 'selecteur-petit', 'selecteur-gauche', 'puce-petite', 'pastille-statut', 'haut-dialogue', 'decalage-dialogue', 'hauteur-max-dialogue'],
  radius: ['bouton', 'selecteur'],
  text: ['selecteur', 'tableau', 'entete-tableau', 'pastille-statut', 'etiquette', 'titre-panneau', 'titre-dialogue', 'montant-ligne'],
  color: ['bord-selecteur', 'voile-dialogue'],
  'font-weight': ['entete-tableau', 'titre-dialogue', 'titre-ligne', 'montant-ligne'],
  tracking: ['entete-tableau'],
  // Clôture du 2026-12-04 — le flou du voile de `ui/Dialog` et l'interligne de `ui/ligne-de-liste`.
  blur: ['voile-dialogue'],
  // Passe des briques (2026-12-04) — l'interligne de la petite `PuceDeFiltre`.
  leading: ['ligne', 'puce-petite'],
} as const satisfies Record<string, readonly string[]>;
