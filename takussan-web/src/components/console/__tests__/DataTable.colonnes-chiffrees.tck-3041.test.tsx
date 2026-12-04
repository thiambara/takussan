import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';

import { DataTable, type DataTableColumn } from '@/components/console/DataTable';
import { rendre } from '@/test/rendu';

/**
 * TCK-3041 (ADR-0142, audit 10 § H, décision 7a) — une seule règle pour les montants de la console :
 * la colonne `kind: 'montant'` rend la forme de `/app` (`montantCourt`, « 1 570 000 F »), en chasse
 * fixe et à droite ; `kind: 'nombre'` rend un compte sans suffixe. L'ajout est OPT-IN.
 *
 * Les chaînes attendues sont écrites en littéral (U+00A0 entre les groupes et devant le symbole),
 * jamais recalculées par `montantCourt` : un test qui appelle le formateur qu'il juge ne juge rien.
 */
const NBSP = ' ';

type Ligne = {
  id: number;
  montant: number | string | null;
  devise: string | null;
  credits: number | null;
};

const LIGNES: Ligne[] = [
  { id: 1, montant: 1_570_000, devise: 'XOF', credits: 12_500 },
  { id: 2, montant: null, devise: 'XOF', credits: null },
  { id: 3, montant: 12.5, devise: 'EUR', credits: 0 },
  { id: 4, montant: '1570000.00', devise: null, credits: 3 },
  { id: 5, montant: 0, devise: 'XOF', credits: 1 },
  { id: 6, montant: '', devise: 'XOF', credits: 1 },
];

const COLONNES: DataTableColumn<Ligne>[] = [
  { id: 'montant', header: 'Montant', kind: 'montant', valeur: (l) => l.montant, devise: (l) => l.devise },
  { id: 'credits', header: 'Crédits', kind: 'nombre', valeur: (l) => l.credits },
  {
    id: 'actions',
    header: 'Actions',
    headerSrOnly: true,
    align: 'end',
    cell: () => <button type="button">Ouvrir</button>,
  },
];

function monter() {
  rendre(
    <DataTable
      caption="Paiements"
      columns={COLONNES}
      rows={LIGNES}
      rowKey={(l) => l.id}
      rowProps={(l) => ({ 'data-testid': `ligne-${l.id}` })}
    />,
  );
}

/** Les cellules d'une ligne, dans l'ordre des colonnes. */
function cellules(id: number) {
  return within(screen.getByTestId(`ligne-${id}`)).getAllByRole('cell');
}

function entete(nom: string) {
  return screen.getAllByRole('columnheader').find((th) => th.textContent === nom)!;
}

describe('<DataTable> — colonnes chiffrées (TCK-3041)', () => {
  it('AC1 — `montant` rend « 1 570 000 F » en XOF (fr), à droite et en chasse fixe, cellule ET en-tête', () => {
    monter();
    const [montant] = cellules(1);
    expect(montant!.textContent).toBe(`1${NBSP}570${NBSP}000${NBSP}F`);
    expect(montant!.textContent).not.toContain('CFA');
    expect(montant).toHaveClass('text-right', 'tabular-nums');
    expect(entete('Montant')).toHaveClass('text-right', 'tabular-nums');
  });

  it('AC1 — une valeur absente rend « — », jamais « 0 F » ; un vrai zéro rend « 0 F »', () => {
    monter();
    expect(cellules(2)[0]).toHaveTextContent('—');
    expect(cellules(6)[0]).toHaveTextContent('—');
    expect(cellules(5)[0]!.textContent).toBe(`0${NBSP}F`);
  });

  it('AC1 — la chaîne décimale de l’API se lit comme un nombre ; la devise absente vaut XOF', () => {
    monter();
    expect(cellules(4)[0]!.textContent).toBe(`1${NBSP}570${NBSP}000${NBSP}F`);
  });

  it('AC2 — une ligne en EUR garde son symbole, pas « F »', () => {
    monter();
    const [montant] = cellules(3);
    expect(montant!.textContent).toBe(`12,50${NBSP}€`);
    expect(montant!.textContent).not.toMatch(/F$/);
  });

  it('`nombre` rend le séparateur de milliers de la langue, sans suffixe (les crédits ne sont pas des montants)', () => {
    monter();
    const credits = cellules(1)[1]!;
    expect(credits.textContent).toBe(`12${NBSP}500`);
    expect(credits.textContent).not.toContain('F');
    expect(credits).toHaveClass('text-right', 'tabular-nums');
    expect(entete('Crédits')).toHaveClass('text-right', 'tabular-nums');
    expect(cellules(2)[1]).toHaveTextContent('—');
    expect(cellules(3)[1]).toHaveTextContent('0');
  });

  it('AC3 — une colonne `align: \'end\'` sans `kind` (actions) reste à droite, sans chasse fixe ni format', () => {
    monter();
    const actions = cellules(1)[2]!;
    expect(actions).toHaveClass('text-right');
    expect(actions).not.toHaveClass('tabular-nums');
    expect(within(actions).getByRole('button', { name: 'Ouvrir' })).toBeInTheDocument();
    const th = screen.getAllByRole('columnheader')[2]!;
    expect(th).toHaveClass('text-right');
    expect(th).not.toHaveClass('tabular-nums');
  });
});
