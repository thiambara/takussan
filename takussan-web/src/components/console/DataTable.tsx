'use client';

import type { ReactNode } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';

import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { direLesMontants, type MontantEnDevise } from '@/lib/format/par-devise';
import { useFormatteurs, VALEUR_ABSENTE } from '@/lib/format/useFormatteurs';
import { cn } from '@/lib/utils';

import { largeurMinimaleDeTable } from './largeur-de-table';

/**
 * Le contrat de TRI, calqué sur la chaîne de tri spatie déjà en circulation.
 *
 * `value` est ce que l'URL porte (`-created_at`, `price`, …) et `onChange` reçoit la chaîne
 * suivante. C'est délibérément la forme du back plutôt qu'un couple `(colonne, direction)` :
 * les trois écrans qui trient aujourd'hui écrivent tous cette chaîne dans `?sort=`, et traduire
 * l'une vers l'autre à chaque bord aurait créé un troisième vocabulaire.
 */
interface DataTableSort {
  readonly value: string;
  readonly onChange: (next: string) => void;
}

interface DataTableColumnCommune {
  /** Identifiant de colonne, unique dans la table. Sert de clé React. */
  readonly id: string;
  /** L'en-tête affiché. Déjà traduit — cf. le docblock d'`EmptyState`. */
  readonly header: ReactNode;
  /** `end` aligne à droite : c'est la colonne d'actions. */
  readonly align?: 'start' | 'end';
  /** Cache l'en-tête visuellement en le laissant aux lecteurs d'écran (colonne d'actions). */
  readonly headerSrOnly?: boolean;
  /**
   * Rend la colonne triable. La valeur est la clé de tri côté API (`price`, `created_at`) : le
   * composant compose lui-même `-clé` / `clé`.
   */
  readonly sortKey?: string;
  /** Libellé accessible du bouton de tri. Obligatoire dès que `sortKey` est posé. */
  readonly sortLabel?: string;
  /**
   * Largeur, troncature, alignement vertical — JAMAIS le padding, qui appartient à la densité.
   *
   * ⚠ Elle est posée sur le `<th>` **ET** sur les `<td>` de la colonne. C'est voulu — une largeur
   * qui ne vaudrait que pour le corps ne cadrerait rien — mais ça vaut aussi pour la typographie :
   * un `font-mono` ou un `text-destructive` écrit ici teinte l'en-tête. La mise en forme du
   * CONTENU se pose dans `cell`. Relevé pendant l'adoption par la console d'agence (TCK-373) : deux en-têtes
   * passés en chasse fixe et un troisième en rouge, qu'aucun test ne voyait.
   */
  readonly className?: string;
}

/** La colonne libre : `cell` rend ce qu'elle veut. C'est la forme de toutes les colonnes d'avant TCK-3041. */
interface DataTableColumnLibre<Row> extends DataTableColumnCommune {
  readonly kind?: undefined;
  readonly cell: (row: Row) => ReactNode;
}

/**
 * TCK-3041 (ADR-0142, audit 10 § H, décision 7a) — une colonne CHIFFRÉE : la table pose elle-même
 * l'alignement à droite, la chasse fixe (`tabular-nums`, sur l'en-tête ET la cellule) et le format.
 *
 * - `montant` : la forme de `/app`, `montantCourt` (« 1 570 000 F ») dans la devise de la ligne ;
 *   une autre devise que le franc CFA garde son symbole (TCK-738). « F CFA » en toutes lettres
 *   n'appartient qu'aux confirmations de geste, jamais à une table.
 * - `nombre` : comptes, crédits, impressions — séparateur de milliers de la langue, sans suffixe
 *   (les crédits ne sont pas des montants, ADR-0061).
 *
 * Une valeur absente (`null`, `undefined`, chaîne vide ou illisible) rend « — », jamais « 0 F ».
 * L'ajout est OPT-IN : une colonne `align: 'end'` sans `kind` (la colonne d'actions) n'en reçoit rien.
 */
interface DataTableColumnChiffree<Row> extends DataTableColumnCommune {
  readonly kind: 'montant' | 'nombre';
  /** La valeur brute : nombre, ou chaîne décimale telle que l'API l'émet (principe 3). */
  readonly valeur: (row: Row) => number | string | null | undefined;
  /** `montant` seulement — la devise de la ligne ; XOF par défaut. */
  readonly devise?: (row: Row) => string | null | undefined;
  /** `montant` seulement, TCK-3246 — les montants par devise, dits à la suite ; `undefined` : `valeur` seule. */
  readonly montants?: (row: Row) => readonly MontantEnDevise[] | undefined;
  readonly cell?: undefined;
}

type DataTableColumn<Row> = DataTableColumnLibre<Row> | DataTableColumnChiffree<Row>;

/** `null` / `undefined` / `''` / illisible → absent. `Number(null)` vaudrait 0, et inventerait « 0 F ». */
function valeurNumerique(brute: number | string | null | undefined): number | null {
  if (brute === null || brute === undefined) return null;
  if (typeof brute === 'string' && brute.trim() === '') return null;
  const n = typeof brute === 'number' ? brute : Number(brute);
  return Number.isFinite(n) ? n : null;
}

/**
 * Le format vit dans un composant à part, monté seulement pour une colonne chiffrée : `useFormatteurs`
 * lit la locale next-intl, et la table, elle, ne la demande pas (cf. « Ce qu'elle ne fait pas »).
 */
function CelluleChiffree({
  kind,
  valeur,
  devise,
  montants,
}: {
  readonly kind: 'montant' | 'nombre';
  readonly valeur: number | string | null | undefined;
  readonly devise: string | null | undefined;
  readonly montants: readonly MontantEnDevise[] | undefined;
}) {
  const fmt = useFormatteurs();
  const n = valeurNumerique(valeur);
  if (n === null) return <>{VALEUR_ABSENTE}</>;
  if (montants) return <>{direLesMontants(montants, fmt.montantCourt)}</>;
  return <>{kind === 'montant' ? fmt.montantCourt(n, devise ?? undefined) : fmt.nombre(n)}</>;
}

function contenuDeCellule<Row>(column: DataTableColumn<Row>, row: Row): ReactNode {
  if (column.kind === undefined) return column.cell(row);
  return <CelluleChiffree kind={column.kind} valeur={column.valeur(row)} devise={column.devise?.(row)} montants={column.montants?.(row)} />;
}

/** Les classes d'une colonne chiffrée, sur l'en-tête comme sur les cellules. */
const CHIFFREE = 'text-right tabular-nums whitespace-nowrap';

interface DataTableProps<Row> {
  /**
   * Sujet de la table, rendu en `<caption class="sr-only">`. **Obligatoire** : une table sans
   * légende oblige un lecteur d'écran à deviner ce qu'il parcourt à partir de la première
   * cellule.
   */
  readonly caption: string;
  readonly columns: readonly DataTableColumn<Row>[];
  readonly rows: readonly Row[];
  readonly rowKey: (row: Row) => string | number;
  /** Attributs posés sur la ligne — `data-testid`, `className` d'état sélectionné, … */
  readonly rowProps?: (row: Row) => Record<string, unknown>;
  readonly sort?: DataTableSort;
  /**
   * Rendu DANS le `<tbody>` quand `rows` est vide, ce qui garde les en-têtes à l'écran. Passer un
   * `<EmptyState>` — cette primitive le compose, elle ne le remplace pas.
   */
  readonly emptyState?: ReactNode;
  readonly density?: 'default' | 'compact';
  /**
   * Épingle la ligne d'en-tête en haut de la zone de défilement.
   *
   * ⚠ **Ajouté par TCK-380 pour NE PAS perdre un comportement existant, pas pour en offrir un
   * neuf.** La table du tableau de bord des biens portait déjà `sticky top-0 z-10 bg-muted/70
   * backdrop-blur` sur son `<thead>` ; convertir sans cette option l'aurait retiré en silence, et
   * un `<table>` conservé « à titre exceptionnel » aurait rouvert exactement ce que cette
   * primitive ferme (TCK-380, contraintes strictes).
   *
   * L'opacité et le flou viennent AVEC : un en-tête épinglé sur un fond translucide laisse voir
   * les lignes défiler dessous, et c'est ce que l'écran rendait déjà.
   */
  readonly stickyHeader?: boolean;
  /**
   * TCK-2331 (P08.07) — sous `md`, la table cède la place à une LISTE DE CARTES, une par ligne,
   * rendues par cette fonction : le patron de `CustomerList` et `PropertyList`. Sans elle, une
   * action en dernière colonne ne s'atteignait sur téléphone qu'après un défilement horizontal.
   *
   * La carte porte ce que la ligne porte, action comprise, dans le flux. Elle arrive déjà
   * traduite, comme `header`. `rowProps` ne s'y applique pas : un `data-testid` de ligne s'y
   * dédoublerait. La liste est nommée par `caption`, et l'état vide y est rendu aussi.
   */
  readonly carteMobile?: (row: Row) => ReactNode;
  /**
   * TCK-4080 — table à colonnes fixes (`[&_table]:table-fixed`) : ce que garde au moins, en `rem`, la colonne sans largeur.
   * La table en tire sa largeur minimale et défile dans son cadre quand la place manque, au lieu de réduire cette colonne à rien.
   */
  readonly colonneLibre?: number;
  /** Classes du cadre extérieur (marges, `col-span`, …). */
  readonly className?: string;
  readonly 'data-testid'?: string;
  /** TCK-3042 — une rangée de pied (`<tfoot>`), le total d'une liste : des `<TableRow>`/`<TableCell>` de l'appelant. */
  readonly pied?: ReactNode;
}

/**
 * L'UNIQUE table de la console.
 *
 * Elle existe pour une raison mesurée : au 2026-08-26, onze écrans super-admin rendaient onze
 * `<table>` faites à la main, avec **cinq échelles de padding de cellule** (`px-2/3/4` × `py-2/3`)
 * et `<th scope="col">` sur 15 en-têtes pour 11 tables. La densité et l'accessibilité ne sont
 * pas des conventions à recopier : elles sont décidées ici, une fois.
 *
 * ## Ce qu'elle décide, et que l'appelant ne peut plus défaire
 *
 * - **Une seule échelle de padding** par densité, posée sur `<th>` ET sur `<td>`. Le `className`
 *   d'une colonne sert à la largeur et à la troncature ; un padding qu'on y écrirait serait
 *   fusionné par `twMerge` et rouvrirait exactement l'écart que cette primitive ferme.
 * - **`scope="col"` sur chaque en-tête** et **`<caption>` sr-only** sur chaque table.
 * - **Le défilement horizontal est encapsulé** : `<Table>` porte son propre conteneur
 *   `overflow-x-auto`, et le cadre extérieur est en `overflow-hidden`. La PAGE ne défile jamais
 *   à cause d'une table.
 *
 * ## Ce qu'elle ne fait pas
 *
 * Elle ne traduit rien et ne parle à aucune API. `header`, `caption` et `sortLabel` arrivent
 * déjà traduits, pour la même raison qu'`EmptyState` : deux des surfaces qui la consomment sont
 * rendues depuis des server components, et un `useTranslations` ici en ferait une frontière
 * client.
 */
export function DataTable<Row>({
  caption,
  columns,
  rows,
  rowKey,
  rowProps,
  sort,
  emptyState,
  density = 'default',
  stickyHeader = false,
  carteMobile,
  colonneLibre,
  className,
  'data-testid': dataTestId,
  pied,
}: DataTableProps<Row>) {
  // La densité, en un seul endroit. `py` diffère entre les deux, `px` jamais : une table compacte
  // reste alignée sur les autres colonne par colonne.
  const cellPadding = density === 'compact' ? 'px-3 py-1.5' : 'px-3 py-2.5';
  // TCK-2688 — sous la portée `/app`, la cellule de la maquette (`px-3 py-3`) ; l'en-tête garde
  // `py-2.5`. La densité `compact` reste à `py-1.5` partout : aucune maquette ne la dessine.
  const cellPaddingCorps = density === 'compact' ? cellPadding : cn(cellPadding, 'portee-app:py-3');
  // Passe des briques (2026-12-04) — sous la console, la table de ses maquettes (`Table` / `Ligne` / `Cel` de
  // `f10-pieces`, 438 en-têtes et 1 800 cellules relevés) : en-tête de 36 px, ligne de 40 px AU MOINS (une hauteur de
  // `<tr>` est un plancher), sans marge verticale, contenu centré, `px-3 first:pl-4 last:pr-4` — aux deux densités.
  // Des px fixes (`rem`) : la maquette les écrit en px. Hors de la console, aucune de ces classes ne s'applique.
  const bordsConsole = 'portee-console:first:pl-4 portee-console:last:pr-4';
  const enteteConsole = cn(bordsConsole, 'portee-console:h-[2.25rem] portee-console:py-0');
  const celluleConsole = cn(bordsConsole, 'portee-console:py-0 portee-console:align-middle');

  const largeurMinimale = colonneLibre === undefined ? null : largeurMinimaleDeTable(columns.map((c) => c.className), colonneLibre);

  const tableau = (
    <div
      className={cn(
        'overflow-hidden rounded-xl bg-card ring-1 ring-border',
        // TCK-2688 — le conteneur de la maquette : un vrai bord de 1 px, pas un anneau.
        'portee-app:border portee-app:border-border portee-app:ring-0',
        carteMobile ? 'hidden md:block' : className,
      )}
      data-testid={carteMobile ? undefined : dataTestId}
    >
      {/* ADR-0142 (amendement du 2026-12-03) — `text-tableau` : le `text-sm` de `Table` hors de la console, 13 px sous elle. */}
      <Table className="text-tableau" style={largeurMinimale ? { minWidth: largeurMinimale } : undefined}>
        <TableCaption className="sr-only">{caption}</TableCaption>
        <TableHeader
          className={cn(
            // Passe des briques (2026-12-04) — sous la console, l'en-tête est sur le blanc de la carte (maquette : aucun fond).
            'bg-muted/60 portee-app:bg-muted/40 portee-console:bg-card',
            // L'en-tête collant de la portée est OPAQUE : `muted/40` composé sur `--card` (la même
            // couleur rendue), sans quoi les lignes défileraient lisibles sous les libellés.
            stickyHeader &&
              'sticky top-0 z-10 bg-muted/70 backdrop-blur portee-app:bg-[color-mix(in_srgb,var(--muted)_40%,var(--card))] portee-app:backdrop-blur-none portee-console:bg-card',
          )}
        >
          <TableRow className="hover:bg-transparent">
            {columns.map((column) => (
              <DataTableHeaderCell
                key={column.id}
                column={column}
                sort={sort}
                padding={cn(cellPadding, enteteConsole)}
              />
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => {
            const proprietes = rowProps?.(row) ?? {};
            return (
            <TableRow key={rowKey(row)} {...proprietes} className={cn('portee-console:h-[2.5rem]', proprietes.className as string | undefined)}>
              {columns.map((column) => (
                <TableCell
                  key={column.id}
                  className={cn(
                    cellPaddingCorps,
                    'align-top whitespace-normal',
                    celluleConsole,
                    column.align === 'end' && 'text-right',
                    column.kind !== undefined && CHIFFREE,
                    column.className,
                  )}
                >
                  {contenuDeCellule(column, row)}
                </TableCell>
              ))}
            </TableRow>
            );
          })}
          {rows.length === 0 && emptyState ? (
            <TableRow className="hover:bg-transparent">
              {/* `p-0` est délibéré : l'état vide apporte son propre padding. Son CADRE, lui, est
                  retiré (`*:border-0 *:rounded-none *:bg-transparent`) : la table est déjà une
                  carte, et l'`EmptyState` pointillé dessinait une carte dans la carte (revue
                  design 2026-09-16). Les en-têtes restent, cf. la prop `emptyState`. */}
              <TableCell
                colSpan={columns.length}
                className="p-0 whitespace-normal *:rounded-none *:border-0 *:bg-transparent"
              >
                {emptyState}
              </TableCell>
            </TableRow>
          ) : null}
        </TableBody>
        {/* TCK-3042 — le pied (total), seulement s'il y a des lignes à totaliser. */}
        {pied && rows.length > 0 ? <TableFooter className="border-t-0 bg-transparent font-normal">{pied}</TableFooter> : null}
      </Table>
    </div>
  );

  if (!carteMobile) return tableau;

  // Avec `carteMobile`, le cadre extérieur englobe les deux vues : `className` (marges,
  // `col-span`) et `data-testid` y vont, une seule fois.
  return (
    <div className={className} data-testid={dataTestId}>
      {tableau}
      {rows.length > 0 ? (
        <ul aria-label={caption} data-testid="data-table-cartes" className="space-y-3 md:hidden">
          {rows.map((row) => (
            <li
              key={rowKey(row)}
              className="rounded-xl bg-card p-4 ring-1 ring-border portee-app:border portee-app:border-border portee-app:ring-0"
            >
              {carteMobile(row)}
            </li>
          ))}
        </ul>
      ) : emptyState ? (
        <div
          data-testid="data-table-cartes"
          className="overflow-hidden rounded-xl bg-card ring-1 ring-border portee-app:border portee-app:border-border portee-app:ring-0 md:hidden *:rounded-none *:border-0 *:bg-transparent"
        >
          {emptyState}
        </div>
      ) : null}
    </div>
  );
}

function DataTableHeaderCell<Row>({
  column,
  sort,
  padding,
}: {
  readonly column: DataTableColumn<Row>;
  readonly sort?: DataTableSort;
  readonly padding: string;
}) {
  const sortable = Boolean(column.sortKey && sort);
  const descending = sortable && sort!.value === `-${column.sortKey}`;
  const ascending = sortable && sort!.value === column.sortKey;
  const Icon = descending ? ArrowDown : ascending ? ArrowUp : ArrowUpDown;

  return (
    <TableHead
      scope="col"
      // `aria-sort` n'a de sens que sur une colonne triable : le poser à `none` partout
      // annoncerait une table entièrement triable, ce qu'aucune de ces tables n'est.
      aria-sort={sortable ? (descending ? 'descending' : ascending ? 'ascending' : 'none') : undefined}
      className={cn(
        padding,
        // Taille, graisse, casse et interlettrage par les jetons du bloc `portee-de-la-console` (ADR-0142,
        // amendement du 2026-12-03) : hors portée `text-xs`, 600, capitales, `tracking-wide` (les classes
        // d'avant) ; sous `/app`, la casse normale, 500, sans interlettrage de sa maquette (TCK-2688) ; sous
        // la console, 11 px, 600, capitales, 0,05 em.
        'h-auto text-entete-tableau font-entete-tableau casse-entete-tableau tracking-entete-tableau text-muted-foreground',
        column.align === 'end' && 'text-right',
        column.kind !== undefined && CHIFFREE,
        column.className,
      )}
    >
      {column.headerSrOnly ? (
        <span className="sr-only">{column.header}</span>
      ) : sortable ? (
        <button
          type="button"
          onClick={() => sort!.onChange(descending ? column.sortKey! : `-${column.sortKey}`)}
          // TCK-371 — l'en-tête de tri est un bouton ÉCRIT À LA MAIN : il n'hérite pas de
          // l'anneau de la primitive `Button`. Jeton `--ring` PLEIN, jamais `ring-ring`
          // (l'idiome de `Button`), qui mesure 2,12:1 sur `--card` — sous les 3:1 de
          // WCAG 1.4.11. Mesuré à pleine opacité sur les trois fonds possibles de cette
          // primitive partagée (console agence, console super-admin et `/app` la montent) :
          //   clair  — `--card` #ffffff 5,32:1 · `--background` #fcf9f3 5,06:1
          //            `bg-muted/60` sur `--card` (#f7f4ec, le fond RÉEL de cet en-tête) 4,82:1
          //   sombre — `--card` #2a2018 4,83:1 · `--background` #1f1812 5,31:1
          //            `bg-muted/60` sur `--card` (#34281f) 4,32:1
          className="-mx-1 -my-1 inline-flex items-center gap-1 rounded-sm px-1 py-1 casse-entete-tableau transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          aria-label={column.sortLabel}
        >
          {column.header}
          <Icon className="size-3" aria-hidden="true" />
        </button>
      ) : (
        column.header
      )}
    </TableHead>
  );
}

export type { DataTableColumn, DataTableProps, DataTableSort };
