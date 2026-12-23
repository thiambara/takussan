import type { LigneDeSignauxWeb, NoteDeSignal } from '@/lib/queries/super-admin-web-vitals';

/**
 * TCK-3079 (audit 13 § 12, décision 1a ; ADR-0142 § 4) — la Vitesse du site, onglet de Rapports : ce que la page
 * CALCULE, sans rendu. Le composant (`SignauxWebDesVisiteurs.tsx`) n'en fait que des phrases et des cases.
 */

/**
 * Sous ce nombre de mesures, une case est **indicative** : ⁱ, ton atténué, et elle n'entre au verdict qu'en tant
 * qu'indicative (« (indicatif) »). 50, la valeur proposée par l'audit (§ 12), tranchée à la rédaction du ticket.
 */
export const SEUIL_INDICATIF = 50;

export const FENETRES = [7, 28] as const;
export type Fenetre = (typeof FENETRES)[number];
/** 28 jours par défaut (« à garder », audit § 12). */
export const FENETRE_PAR_DEFAUT: Fenetre = 28;

/** L'ordre du parcours d'un visiteur. Un gabarit inconnu suit, sous sa valeur brute. */
export const GABARITS = ['home', 'list', 'property', 'place', 'guide', 'index', 'agency', 'agent', 'other'] as const;
/** LCP d'abord : c'est la mesure que le verdict cite quand plusieurs sont lentes. */
export const METRIQUES = ['LCP', 'INP', 'CLS'] as const;
/** Téléphone d'abord. */
export const APPAREILS = ['mobile', 'desktop'] as const;
export type Metrique = (typeof METRIQUES)[number];
export type Appareil = (typeof APPAREILS)[number];

/** Une case de la table, lue dans la fenêtre choisie. `null` : aucune mesure dans la fenêtre (« — »). */
export interface Case {
  readonly valeur: number;
  readonly note: NoteDeSignal | null;
  readonly mesures: number;
  readonly indicative: boolean;
}

export interface LigneDeVitesse {
  readonly template: string;
  readonly cases: Readonly<Record<`${Metrique}:${Appareil}`, Case | null>>;
}

export function estIndicative(mesures: number): boolean {
  return mesures < SEUIL_INDICATIF;
}

function caseDe(row: LigneDeSignauxWeb | undefined, fenetre: Fenetre): Case | null {
  if (!row) return null;
  const valeur = fenetre === 7 ? row.p75_7d : row.p75_28d;
  if (valeur === null) return null;
  const mesures = fenetre === 7 ? row.samples_7d : row.samples_28d;
  return { valeur, note: fenetre === 7 ? row.rating_7d : row.rating_28d, mesures, indicative: estIndicative(mesures) };
}

/** Une ligne par gabarit, dans l'ordre du parcours ; chaque case lue dans la fenêtre. */
export function lignesDeVitesse(rows: readonly LigneDeSignauxWeb[], fenetre: Fenetre): LigneDeVitesse[] {
  const parGabarit = new Map<string, Map<string, LigneDeSignauxWeb>>();
  for (const row of rows) {
    const cellules = parGabarit.get(row.template) ?? new Map<string, LigneDeSignauxWeb>();
    cellules.set(`${row.metric}:${row.device}`, row);
    parGabarit.set(row.template, cellules);
  }
  const connus: readonly string[] = GABARITS;
  const rang = (g: string) => (connus.includes(g) ? connus.indexOf(g) : connus.length);
  return [...parGabarit.entries()]
    .sort(([a], [b]) => rang(a) - rang(b) || a.localeCompare(b))
    .map(([template, cellules]) => {
      const cases = {} as Record<`${Metrique}:${Appareil}`, Case | null>;
      for (const m of METRIQUES) for (const a of APPAREILS) cases[`${m}:${a}`] = caseDe(cellules.get(`${m}:${a}`), fenetre);
      return { template, cases };
    });
}

/** Un type de page lent pour un appareil : la case citée (LCP d'abord) et si elle n'est qu'indicative. */
export interface PageLente {
  readonly template: string;
  readonly metrique: Metrique;
  readonly valeur: number;
  readonly indicative: boolean;
}

export type Verdict = Readonly<Record<Appareil, readonly PageLente[]>>;

/**
 * Le verdict, par appareil : les types de pages qui ont au moins une case « lente » (`poor`), dans l'ordre du
 * parcours. La case CITÉE est la première lente dans l'ordre LCP → INP → CLS, en préférant une case solide à une
 * case indicative : un LCP lent sur 2 mesures et un INP lent sur 300 citent l'INP, sans « indicatif ». Une page
 * dont toutes les cases lentes sont indicatives est citée « (indicatif) » — jamais comme un verdict solide.
 */
export function verdictDeVitesse(lignes: readonly LigneDeVitesse[]): Verdict {
  const pour = (appareil: Appareil): PageLente[] =>
    lignes.flatMap((ligne) => {
      const lentes = METRIQUES.flatMap((metrique) => {
        const c = ligne.cases[`${metrique}:${appareil}`];
        return c && c.note === 'poor' ? [{ template: ligne.template, metrique, valeur: c.valeur, indicative: c.indicative }] : [];
      });
      const citee = lentes.find((l) => !l.indicative) ?? lentes[0];
      return citee ? [citee] : [];
    });
  return { mobile: pour('mobile'), desktop: pour('desktop') };
}

/** Le nombre de pages vues mesurées dans la fenêtre : une mesure d'affichage (LCP) par page vue. */
export function pagesVuesMesurees(lignes: readonly LigneDeVitesse[]): number {
  return lignes.reduce(
    (total, l) => total + APPAREILS.reduce((s, a) => s + (l.cases[`LCP:${a}`]?.mesures ?? 0), 0),
    0,
  );
}
