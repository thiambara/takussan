/**
 * P302.07 (TCK-3560) — un type du front ne porte que des clés que sa ressource émet.
 *
 * Une clé déclarée et jamais rendue se lit `undefined` à l'écran, et pousse les tests à la fabriquer : la fiche d'une
 * réservation datait ses paiements de `payment_date`, que quatre tests posaient et que l'API n'a jamais émis (P302.04).
 *
 * Le test lit la `Resource` PHP, comme `src/test/__tests__/api-simulee.test.tsx`. Une clé ajoutée hors de `toArray` a
 * son exception : le fichier PHP où elle s'écrit, et pourquoi. Il ne juge que le premier niveau, et jamais la valeur.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const ICI = dirname(fileURLToPath(import.meta.url));
const API = join(ICI, '..', '..', '..', '..', 'takussan-api');
const php = (fichier: string) => readFileSync(join(API, fichier), 'utf8');

/** Clé → [fichier PHP qui l'écrit, l'écriture elle-même, raison] : une exception que le PHP n'écrit plus rougit. */
type Exceptions = Readonly<Record<string, readonly [fichier: string, ecriture: string, raison: string]>>;

interface Contrat {
  /** Les types à lire dans `src/types/<fichier>`, avec ceux qu'ils étendent. */
  readonly fichier: string;
  readonly ressource: string;
  readonly exceptions: Exceptions;
}

const LEASE = 'app/Http/Resources/LeaseResource.php';
const RESERVATION = 'app/Http/Resources/BookingResource.php';
const CLIENT = 'app/Http/Resources/CustomerResource.php';
const COMMERCIAL = 'app/Services/Crm/CustomerCommercialAttributes.php';
const LEASE_CONTROLLER = 'app/Http/Controllers/Api/LeaseController.php';
const AGENCES = 'app/Http/Controllers/Api/Admin/AgencyModerationController.php';

const CONTRATS: Readonly<Record<string, Contrat>> = {
  // P328.08 (TCK-3804) — la ligne de `GET /api/admin/agencies` : la ressource, puis ce que `lignes()` y ajoute.
  AdminAgency: {
    fichier: 'super-admin.ts',
    ressource: 'app/Http/Resources/Api/Admin/AgencyResource.php',
    exceptions: {
      kyc: [AGENCES, "'kyc' => $litKyc", 'ajoutée par `lignes()`'],
      plan: [AGENCES, "'plan' => AgencyAttention::plan(", 'ajoutée par `lignes()`'],
      pending_upgrade: [AGENCES, "$ligne['pending_upgrade'] =", 'ajoutée par `lignes()` au seul `super_admin`'],
      revenue_30d: [AGENCES, "'revenue_30d' => AgencyRevenue::decimal(", 'ajoutée par `lignes()`'],
      currency: [AGENCES, "'currency' => PayoutCalculator::agencyCurrency(", 'ajoutée par `lignes()`'],
      other_currencies: [AGENCES, '...($autresDevises[$agency->id] ?? [])', 'étalée par `lignes()` (`AgencyRevenue::otherCurrencies`)'],
      city: [AGENCES, "'city' => $agency->city", 'ajoutée par `lignes()`'],
    },
  },
  Booking: { fichier: 'booking.ts', ressource: RESERVATION, exceptions: {} },
  BookingPayment: {
    fichier: 'booking.ts',
    ressource: 'app/Http/Resources/BookingPaymentResource.php',
    exceptions: {
      refundable: [RESERVATION, "'refundable' => $gestes", 'ajoutée à chaque paiement par la fiche (`paiementsServis`)'],
      abilities: [RESERVATION, "'abilities' => $this->droits(['pay' =>", 'ajoutée à chaque paiement par la fiche (`paiementsServis`)'],
    },
  },
  Lease: {
    fichier: 'lease.ts',
    ressource: LEASE,
    exceptions: {
      landlord: [LEASE, "$out['landlord'] =", 'sous `include=landlord` (`computedAndParties`)'],
      agent: [LEASE, "$out['agent'] =", 'sous `include=agent` (`computedAndParties`)'],
      maintenance_summary: [LEASE_CONTROLLER, "$calculs['maintenance_summary'] =", 'calculée par la fiche sur demande'],
      documents_count: [LEASE_CONTROLLER, "$calculs['documents_count'] =", 'calculée par la fiche sur demande'],
      history_count: [LEASE_CONTROLLER, "$calculs['history_count'] =", 'calculée par la fiche sur demande'],
    },
  },
  CustomerDetail: {
    fichier: 'customer.ts',
    ressource: CLIENT,
    exceptions: {
      next_action: [COMMERCIAL, "$values['next_action'] =", 'calculée pour la page sous `fields[customers]`'],
      follow_up: [COMMERCIAL, "$values['follow_up'] =", 'calculée pour la page sous `fields[customers]`'],
      referent: [COMMERCIAL, "$values['referent'] =", 'calculée pour la page sous `fields[customers]`'],
      origin: [CLIENT, "$out['origin'] =", 'sous `include=origin` (`origine`)'],
      interested_property: [CLIENT, "$out['interested_property'] =", 'sous `include=interestedProperty` (`origine`)'],
    },
  },
};

/** Les clés de premier niveau d'un type ou d'une interface, héritées comprises. */
function clesDuType(source: ts.SourceFile, nom: string): string[] {
  const cles = (membres: ts.NodeArray<ts.TypeElement>) => membres.flatMap((m) => (m.name && ts.isIdentifier(m.name) ? [m.name.text] : []));
  for (const noeud of source.statements) {
    if (ts.isTypeAliasDeclaration(noeud) && noeud.name.text === nom && ts.isTypeLiteralNode(noeud.type)) return cles(noeud.type.members);
    if (ts.isInterfaceDeclaration(noeud) && noeud.name.text === nom) {
      const parents = (noeud.heritageClauses ?? []).flatMap((c) => c.types.map((t) => t.expression.getText(source)));
      return [...new Set([...parents.flatMap((p) => clesDuType(source, p)), ...cles(noeud.members)])];
    }
  }
  throw new Error(`type introuvable, ou d’une forme que ce test ne lit pas : ${nom}`);
}

/**
 * Les clés de premier niveau du tableau de `toArray` : celles à 12 espaces, et celles d'un étalement conditionnel
 * (`...($lit ? ['a' => …] : [])`, sur une ligne ou sur plusieurs). Une clé imbriquée n'en est pas une.
 */
function clesDuPhp(source: string): string[] {
  const corps = /function toArray\(Request \$request\): array\n {4}\{([\s\S]*?)\n {4}\}\n/.exec(source)?.[1] ?? '';
  const cles: string[] = [];
  let etale = false;
  for (const ligne of corps.split('\n')) {
    if (/^ {12}\.\.\.\(.*\[$/.test(ligne)) etale = true;
    else if (/^ {12}\] : \[\]\)/.test(ligne)) etale = false;
    const cle = /^ {12}'([a-z_0-9]+)' =>/.exec(ligne) ?? /^ {12}\.\.\.\(.*\? \['([a-z_0-9]+)' =>/.exec(ligne) ?? (etale ? /^ {16}'([a-z_0-9]+)' =>/.exec(ligne) : null);
    if (cle) cles.push(cle[1]!);
  }
  return cles;
}

describe('les types du front ne portent que ce que l’API émet', () => {
  it.each(Object.entries(CONTRATS))('%s', (nom, { fichier, ressource, exceptions }) => {
    const chemin = join(ICI, '..', fichier);
    const type = clesDuType(ts.createSourceFile(chemin, readFileSync(chemin, 'utf8'), ts.ScriptTarget.Latest, true), nom);
    const emises = clesDuPhp(php(ressource));

    // Les deux lectures ont bien lu quelque chose.
    expect(type.length).toBeGreaterThan(10);
    expect(emises.length).toBeGreaterThan(10);

    expect(type.filter((c) => !emises.includes(c) && !(c in exceptions)), 'clés du type que la ressource n’émet pas').toEqual([]);
    expect(Object.keys(exceptions).filter((c) => emises.includes(c) || !type.includes(c)), 'exceptions devenues inutiles').toEqual([]);
    expect(Object.entries(exceptions).filter(([, [f, ecriture]]) => !php(f).includes(ecriture)).map(([c]) => c), 'exceptions que le PHP cité n’écrit pas').toEqual([]);
  });
});

/**
 * P328.08 (TCK-3804) — un type qui porte `other_currencies` dit aussi la devise de son premier montant : sans elle,
 * `montantsLus` tait les autres devises et `montantsDe` écrit des francs, sans rien signaler (P328.01, P328.03).
 *
 * Les exceptions sont nommées une à une, avec d'où vient la devise : un bloc de la plateforme, en francs par
 * construction, ou un bloc dont le parent la dit.
 */
const SRC = join(ICI, '..', '..');
const PLATEFORME = 'chiffre de la plateforme, en francs par construction';
const SANS_DEVISE_PROPRE: Readonly<Record<string, string>> = {
  'types/super-admin.ts RevenueRow': PLATEFORME,
  'types/super-admin.ts MonthReportSide': PLATEFORME,
  'lib/queries/accueil-console-cles.ts ChiffreDuMois': PLATEFORME,
  'lib/queries/accueil-console-cles.ts FileDeLAccueil': PLATEFORME,
  'types/super-admin.ts AdminAgencyMoney.payments_30d': '`AdminAgencyMoney.currency`',
  'types/super-admin.ts AdminAgencyMoney.payouts': '`AdminAgencyMoney.currency`',
  'types/invoice.ts OwnerStatement.late_fees_outstanding': '`OwnerStatement.currency`',
  'types/invoice.ts OwnerStatement.balance': '`OwnerStatement.currency`',
  'types/invoice.ts OwnerStatementProperty': '`OwnerStatement.currency`',
  'types/maintenance.ts BilanDUnBien': '`BilanDesInterventionsDuBailleur.currency`',
  'lib/queries/agency-reporting.ts AgingCell': '`AgingBalance.currency`',
  'lib/queries/agency-reporting.ts AgingBalance.deposits_held': '`AgingBalance.currency`',
  'lib/queries/agency-reporting.ts AgingBalance.deposits_held.by_landlord': '`AgingBalance.currency`',
  'lib/queries/agency-reporting.ts cautionsDetenues': '`AgingBalance.currency`',
  'lib/queries/agency-reporting.ts CompteEtMontant': '`FinanceSummary.currency`',
  'lib/queries/agency-reporting.ts FinanceSummary.collected': '`FinanceSummary.currency`',
  'lib/queries/owners.ts OwnerBalance': 'la devise des chiffres du mois de la fiche (`figures.currency`)',
  'lib/queries/owner-departure.ts OwnerDepartureInventory.balance': 'la fiche passe la sienne à `RetirerLeBailleur` (`devise`)',
};

/**
 * Les types écrits qui portent `other_currencies`, nommés par leur chemin, et s'ils portent `currency` : un littéral ou
 * une interface qui déclare la clé, et ce qui la reçoit d'`AvecAutresDevises`, par `extends` ou par intersection.
 * `par-devise.ts`, qui définit cette forme, est à part.
 */
function typesADevises(fichier: string): { readonly nom: string; readonly ditSaDevise: boolean }[] {
  const texte = readFileSync(fichier, 'utf8');
  if (!/other_currencies|AvecAutresDevises/.test(texte)) return [];
  const source = ts.createSourceFile(fichier, texte, ts.ScriptTarget.Latest, true, fichier.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const trouves: { nom: string; ditSaDevise: boolean }[] = [];
  const visiter = (noeud: ts.Node, chemin: readonly string[]) => {
    const nomme = (ts.isTypeAliasDeclaration(noeud) || ts.isInterfaceDeclaration(noeud) || ts.isPropertySignature(noeud) || ts.isFunctionDeclaration(noeud)) && noeud.name;
    const ici = nomme ? [...chemin, nomme.getText(source)] : chemin;
    const noter = (membres: readonly ts.TypeElement[], herite: boolean) => {
      const cles = membres.map((m) => m.name?.getText(source));
      if (herite || cles.includes('other_currencies')) trouves.push({ nom: `${relative(SRC, fichier)} ${ici.join('.')}`, ditSaDevise: cles.includes('currency') });
    };
    if (ts.isInterfaceDeclaration(noeud)) {
      noter([...noeud.members], (noeud.heritageClauses ?? []).some((c) => c.types.some((t) => t.expression.getText(source) === 'AvecAutresDevises')));
    } else if (ts.isIntersectionTypeNode(noeud)) {
      const herite = noeud.types.some((t) => ts.isTypeReferenceNode(t) && t.typeName.getText(source) === 'AvecAutresDevises');
      if (herite) noter(noeud.types.flatMap((t) => (ts.isTypeLiteralNode(t) ? [...t.members] : [])), true);
    } else if (ts.isTypeLiteralNode(noeud)) {
      noter([...noeud.members], false);
    }
    ts.forEachChild(noeud, (enfant) => visiter(enfant, ici));
  };
  visiter(source, []);
  return trouves;
}

describe('un type qui porte `other_currencies` dit sa devise (P328.08)', () => {
  const types = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
    .filter((f) => /\.tsx?$/.test(f) && !f.includes('__tests__') && f !== 'lib/format/par-devise.ts')
    .flatMap((f) => typesADevises(join(SRC, f)));

  it('aucun type muet hors des exceptions nommées, et aucune exception inutile', () => {
    expect(types.length).toBeGreaterThan(20);
    const muets = types.filter((t) => !t.ditSaDevise).map((t) => t.nom);
    expect(muets.filter((nom) => !(nom in SANS_DEVISE_PROPRE)), 'types qui portent `other_currencies` sans `currency`').toEqual([]);
    expect(Object.keys(SANS_DEVISE_PROPRE).filter((nom) => !muets.includes(nom)), 'exceptions devenues inutiles').toEqual([]);
  });
});
