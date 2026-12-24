import type { ExportEntity, ExportFormat } from '@/lib/queries/exports';

/**
 * TCK-2629 — ce que l'onglet « Exports » de Rapports partage entre ses trois entrées : les cartes prêtes,
 * l'export personnalisé et « Refaire ». **Une carte prête est un export comme un autre** : mêmes types
 * permis, mêmes plafonds, même journal ; un seul calcul des types permis, ici.
 *
 * TCK-587 (ADR-0031 § 2) — la capacité qui ouvre chaque export au PERSONNEL, comme
 * `ExportController::CAPABILITY`. Le bailleur n'en tient aucune : il exporte ses paiements, ses baux et
 * ses biens, jamais les clients de l'agence ni ses chiffres financiers (TCK-595 § 7).
 */
export const CAPACITE_DE_L_EXPORT: Readonly<Record<ExportEntity, string>> = {
  payments: 'payments.export',
  leases: 'reports.export',
  customers: 'crm.export',
  properties: 'reports.export',
  payouts: 'reports.export',
  invoices: 'reports.export',
  commissions: 'reports.export',
  aging: 'reports.export',
  deposits: 'reports.export',
};

export const TOUS_LES_EXPORTS: readonly ExportEntity[] = [
  'payments',
  'leases',
  'customers',
  'properties',
  'payouts',
  'invoices',
  'commissions',
  'aging',
  'deposits',
];

export const EXPORTS_DU_BAILLEUR: readonly ExportEntity[] = ['payments', 'leases', 'properties'];

export const CAPACITES_D_EXPORT = ['payments.export', 'reports.export', 'crm.export'] as const;

/**
 * P291.09 (TCK-3447) — la capacité qui ouvre à la LECTURE toutes les lignes de l'agence (`ReversementsLisibles`,
 * `ClientsLisibles`). Le fichier suit la liste : sans elle, il ne porte que les lignes de l'auteur.
 */
export const LECTURE_DE_L_AGENCE = { payouts: 'payouts.create', customers: 'crm.view_all' } as const;

/**
 * L'export de ce type ne rendrait-il que les lignes de son auteur ? À ne demander que d'un type PERMIS
 * (`exportsPermis`) : pour le personnel, il ne l'est qu'une fois les capacités lues.
 */
export function sesLignesSeulement(
  entity: ExportEntity,
  staff: boolean,
  tenues: Readonly<Record<string, boolean>>,
): entity is keyof typeof LECTURE_DE_L_AGENCE {
  return staff && (entity === 'payouts' || entity === 'customers') && tenues[LECTURE_DE_L_AGENCE[entity]] !== true;
}

/** Les types que ce compte peut exporter AUJOURD'HUI : par capacité pour le personnel, les trois du bailleur sinon. */
export function exportsPermis(staff: boolean, tenues: Readonly<Record<string, boolean>>): ExportEntity[] {
  return staff ? TOUS_LES_EXPORTS.filter((e) => tenues[CAPACITE_DE_L_EXPORT[e]] === true) : [...EXPORTS_DU_BAILLEUR];
}

export function estUnExport(entity: unknown): entity is ExportEntity {
  return typeof entity === 'string' && (TOUS_LES_EXPORTS as readonly string[]).includes(entity);
}

export function estUnFormat(format: unknown): format is ExportFormat {
  return format === 'csv' || format === 'xlsx' || format === 'pdf';
}

/**
 * Les préréglages de période de l'export personnalisé. TCK-2868 — dans l'ordre de la maquette : « Ce mois ·
 * Mois dernier · Trimestre · Année 2026 », suivis d'« Autre… » (les deux dates, saisies), qui n'est pas un
 * préréglage.
 */
export type Prereglage = 'ceMois' | 'moisDernier' | 'trimestre' | 'annee';
export const PREREGLAGES: readonly Prereglage[] = ['ceMois', 'moisDernier', 'trimestre', 'annee'];

export interface Periode {
  readonly from: string;
  readonly to: string;
}

const jour = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Les bornes d'un préréglage, en dates `AAAA-MM-JJ`. `Africa/Dakar` est UTC+0 toute l'année, sans heure
 * d'été : le jour UTC EST le jour de Dakar (même raisonnement que `TeamPerformanceTable`).
 */
export function bornesDuPrereglage(cle: Prereglage, maintenant: Date = new Date()): Periode {
  const annee = maintenant.getUTCFullYear();
  const mois = maintenant.getUTCMonth();
  switch (cle) {
    case 'moisDernier':
      // `Date.UTC(annee, mois, 0)` : le dernier jour du mois précédent — janvier donne le 31 décembre.
      return { from: jour(new Date(Date.UTC(annee, mois - 1, 1))), to: jour(new Date(Date.UTC(annee, mois, 0))) };
    case 'ceMois':
      return { from: jour(new Date(Date.UTC(annee, mois, 1))), to: jour(new Date(Date.UTC(annee, mois + 1, 0))) };
    case 'trimestre': {
      // TCK-2868 — le trimestre civil EN COURS : janvier–mars, avril–juin, juillet–septembre, octobre–décembre.
      const premier = mois - (mois % 3);
      return { from: jour(new Date(Date.UTC(annee, premier, 1))), to: jour(new Date(Date.UTC(annee, premier + 3, 0))) };
    }
    case 'annee':
      return { from: `${annee}-01-01`, to: `${annee}-12-31` };
  }
}

/** Le préréglage qui produit exactement ces bornes (pour allumer sa puce), sinon `null`. */
export function prereglageDe(periode: { readonly from: string; readonly to: string }, maintenant: Date = new Date()): Prereglage | null {
  return PREREGLAGES.find((p) => {
    const b = bornesDuPrereglage(p, maintenant);
    return b.from === periode.from && b.to === periode.to;
  }) ?? null;
}

/**
 * Les cartes prêtes, dans l'ordre de la maquette (« Exports rapides »). Une carte dont le type n'est pas
 * permis n'est PAS rendue (`cartesPermises`). « Baux » et non « Baux actifs » : l'export des baux n'a pas
 * de filtre de statut (`ExportDataService::leases`), la carte ne promet pas ce que le fichier ne fait pas.
 */
export interface CartePrete {
  readonly id: string;
  readonly entity: ExportEntity;
  readonly format: ExportFormat;
  /** Sans préréglage : tout l'historique (l'API n'applique aucune borne). */
  readonly periode?: Prereglage;
}

export const CARTES_PRETES: readonly CartePrete[] = [
  { id: 'paiements', entity: 'payments', format: 'xlsx', periode: 'moisDernier' },
  { id: 'baux', entity: 'leases', format: 'xlsx' },
  { id: 'balance', entity: 'aging', format: 'pdf' },
  { id: 'reversements', entity: 'payouts', format: 'xlsx', periode: 'moisDernier' },
  { id: 'commissions', entity: 'commissions', format: 'xlsx', periode: 'annee' },
  { id: 'cautions', entity: 'deposits', format: 'pdf' },
];

export function cartesPermises(permis: readonly ExportEntity[]): CartePrete[] {
  return CARTES_PRETES.filter((c) => permis.includes(c.entity));
}
