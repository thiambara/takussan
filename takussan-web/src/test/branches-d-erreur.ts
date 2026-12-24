/**
 * LES BRANCHES D'ERREUR QUI REMPLACENT UNE SAISIE — P284.11 (TCK-3504).
 *
 * Une relecture en panne garde la dernière réponse (`data`) à côté de l'erreur. Un écran qui juge `isError` seul se
 * remplace alors par son message, et le champ rempli ou le dialogue ouvert qu'il portait est démonté : la saisie est
 * perdue. Ce module relève ces branches dans l'arbre syntaxique, pour la garde de
 * `lib/__tests__/nature-de-l-erreur.tck-2814.test.ts`.
 *
 * **Une branche relevée**, c'est :
 *  · une condition vraie dès que la lecture est en erreur, réponse gardée ou non : `q.isError`, `q.error`, leur alias
 *    local, ou l'un d'eux dans un `||`. `isError && !data` n'en est pas une, ni `erreurRemplaceLEcran(q)` ;
 *  · qui remplace (retour anticipé, `else`, ternaire, `!isError && …`, enfants de `DataState`) un contenu ;
 *  · lequel porte un champ ou un dialogue, dans ce fichier ou dans un composant qu'il monte, à toute profondeur.
 *
 * **Ce qu'il ne voit pas** : une erreur rangée dans un état par un hook d'un autre fichier, un composant reçu en prop, et
 * un cadre maison autre que `DataState` à qui l'erreur est passée. L'erreur d'une ÉCRITURE (`mutate`, `mutateAsync`
 * lus sur le même objet) n'est pas relevée : aucune relecture ne la déclenche.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import ts from 'typescript';

import { nommer, RACINE_SRC, resoudreImport, sourcesDe } from './analyse-statique';

/** Les primitives qui portent une saisie, ou un dialogue dont la fermeture la perd. */
const PRIMITIVES =
  /^components\/(ui\/(input|textarea|select|combobox|checkbox|radio-group|switch|phone-input|date-picker|date-time-picker|choice-card|dialog|sheet|feuille-du-bas|panneau-droit)|forms\/Form(?!Error|Success)\w+)\.tsx$/;
const BALISES = new Set(['input', 'textarea', 'select', 'dialog']);

interface Module {
  readonly fichier: string;
  readonly source: ts.SourceFile;
  /** Nom local → module et nom d'origine (imports, réexports, `dynamic()`). */
  readonly liens: ReadonlyMap<string, { readonly fichier: string; readonly nom: string }>;
  /** Les modules réexportés en entier (`export * from`). */
  readonly etoiles: readonly string[];
  /** Déclarations du premier niveau : fonctions, et constantes. */
  readonly declarations: ReadonlyMap<string, ts.Node>;
}

const modules = new Map<string, Module>();

/** `dynamic(() => import('…').then((m) => m.Nom))` → le module et le nom différés. */
function lienDiffere(noeud: ts.Node, fichier: string): { fichier: string; nom: string } | null {
  const m = /import\(\s*['"]([^'"]+)['"]\s*\)(?:\s*\.then\(\s*\(?\w+\)?\s*=>\s*\(?(?:\{\s*default:\s*)?\w+\.(\w+))?/.exec(noeud.getText());
  const cible = m && resoudreImport(m[1]!, fichier);
  return cible ? { fichier: cible, nom: m[2] ?? 'default' } : null;
}

function lire(fichier: string, texte?: string): Module {
  const connu = modules.get(fichier);
  if (connu) return connu;
  const source = ts.createSourceFile(fichier, texte ?? readFileSync(fichier, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const liens = new Map<string, { fichier: string; nom: string }>();
  const etoiles: string[] = [];
  const declarations = new Map<string, ts.Node>();
  for (const i of source.statements) {
    const cible =
      (ts.isImportDeclaration(i) || ts.isExportDeclaration(i)) && i.moduleSpecifier && ts.isStringLiteral(i.moduleSpecifier)
        ? resoudreImport(i.moduleSpecifier.text, fichier)
        : null;
    if (ts.isImportDeclaration(i)) {
      if (!cible || i.importClause?.isTypeOnly) continue;
      if (i.importClause?.name) liens.set(i.importClause.name.text, { fichier: cible, nom: 'default' });
      const noms = i.importClause?.namedBindings;
      if (noms && ts.isNamedImports(noms)) {
        for (const e of noms.elements) liens.set(e.name.text, { fichier: cible, nom: (e.propertyName ?? e.name).text });
      }
    } else if (ts.isExportDeclaration(i)) {
      if (!cible) continue;
      if (!i.exportClause) etoiles.push(cible);
      else if (ts.isNamedExports(i.exportClause)) {
        for (const e of i.exportClause.elements) liens.set(e.name.text, { fichier: cible, nom: (e.propertyName ?? e.name).text });
      }
    } else if (ts.isFunctionDeclaration(i)) {
      if (i.name) declarations.set(i.name.text, i);
      if (i.modifiers?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword)) declarations.set('default', i);
    } else if (ts.isExportAssignment(i)) {
      declarations.set('default', i.expression);
    } else if (ts.isVariableStatement(i)) {
      for (const d of i.declarationList.declarations) {
        if (!ts.isIdentifier(d.name) || !d.initializer) continue;
        const differe = /^(dynamic|lazy)\b/.test(d.initializer.getText()) ? lienDiffere(d.initializer, fichier) : null;
        if (differe) liens.set(d.name.text, differe);
        else declarations.set(d.name.text, d.initializer);
      }
    }
  }
  const lu = { fichier, source, liens, etoiles, declarations };
  modules.set(fichier, lu);
  return lu;
}

const portees = new Map<string, boolean>();

/** Le composant `nom`, vu de `fichier`, monte-t-il un champ ou un dialogue ? */
function porte(fichier: string, nom: string): boolean {
  if (PRIMITIVES.test(nommer(fichier))) return true;
  const cle = `${fichier}#${nom}`;
  const connue = portees.get(cle);
  if (connue !== undefined) return connue;
  portees.set(cle, false); // un cycle ne se suit pas deux fois
  const lu = lire(fichier);
  const declaration = lu.declarations.get(nom);
  const lien = lu.liens.get(nom);
  const oui = declaration ? contient(declaration, lu) : lien ? porte(lien.fichier, lien.nom) : lu.etoiles.some((e) => porte(e, nom));
  portees.set(cle, oui);
  return oui;
}

type Locale = ts.VariableDeclaration | ts.FunctionDeclaration;
const parBloc = new WeakMap<ts.Block, Map<string, Locale>>();

/** Les déclarations d'un bloc, lues une fois : la recherche se fait à chaque identifiant. */
function declarationsDuBloc(bloc: ts.Block): Map<string, Locale> {
  const connues = parBloc.get(bloc);
  if (connues) return connues;
  const lues = new Map<string, Locale>();
  for (const i of bloc.statements) {
    if (ts.isFunctionDeclaration(i) && i.name) lues.set(i.name.text, i);
    if (!ts.isVariableStatement(i)) continue;
    for (const d of i.declarationList.declarations) {
      if (ts.isIdentifier(d.name)) lues.set(d.name.text, d);
      else if (ts.isObjectBindingPattern(d.name)) for (const e of d.name.elements) if (ts.isIdentifier(e.name)) lues.set(e.name.text, d);
    }
  }
  parBloc.set(bloc, lues);
  return lues;
}

/** La déclaration locale (dans la fonction qui l'entoure, ou au-dessus) d'un identifiant. */
function declarationLocale(identifiant: ts.Identifier): Locale | null {
  for (let parent: ts.Node | undefined = identifiant.parent; parent; parent = parent.parent) {
    const trouvee = ts.isBlock(parent) ? declarationsDuBloc(parent).get(identifiant.text) : undefined;
    if (trouvee) return trouvee;
  }
  return null;
}

/** `noeud` rend-il un champ ou un dialogue, directement, par une variable locale, ou par un composant qu'il monte ? */
function contient(noeud: ts.Node, module: Module, vus = new Set<ts.Node>()): boolean {
  if (vus.has(noeud)) return false;
  vus.add(noeud);
  if (ts.isJsxOpeningElement(noeud) || ts.isJsxSelfClosingElement(noeud)) {
    const balise = noeud.tagName.getText();
    if (BALISES.has(balise)) return true;
    if (/^[A-Z]\w*$/.test(balise) && porte(module.fichier, balise)) return true;
  }
  if (ts.isIdentifier(noeud) && !ts.isJsxAttribute(noeud.parent) && !(ts.isPropertyAccessExpression(noeud.parent) && noeud.parent.name === noeud)) {
    const locale = declarationLocale(noeud);
    if (locale && contient(locale, module, vus)) return true;
  }
  return ts.forEachChild(noeud, (enfant) => contient(enfant, module, vus) || undefined) ?? false;
}

/** L'objet dont on lit `.isError` est-il une écriture ? */
const estUneEcriture = (objet: string, source: ts.SourceFile) =>
  new RegExp(`(?<![\\w.])${objet.replace(/[^\w]/g, '\\$&')}\\.(mutate|mutateAsync)\\b`).test(source.text);

const estBinaire = (n: ts.Node): n is ts.BinaryExpression => ts.isBinaryExpression(n);

function sansParentheses(n: ts.Expression): ts.Expression {
  return ts.isParenthesizedExpression(n) ? sansParentheses(n.expression) : n;
}

/** Un terme qui dit « aucune réponse gardée » : `!data`, `data === undefined`, `lignes.length === 0`. */
function ditSansDonnee(n: ts.Expression): boolean {
  const e = sansParentheses(n);
  const texte = e.getText();
  if (/\b(isLoading|isPending|isFetching|isError|enabled)\b/.test(texte)) return false;
  if (ts.isPrefixUnaryExpression(e) && e.operator === ts.SyntaxKind.ExclamationToken) return true;
  return /^[\w.?]+\s*===?\s*(undefined|null|0)$/.test(texte);
}

/** `n` est-il vrai dès que la lecture est en erreur, même avec une réponse gardée ? */
function vraiEnErreur(n: ts.Expression, profondeur = 0): boolean {
  const e = sansParentheses(n);
  if (profondeur > 6) return false;
  if (estBinaire(e)) {
    const [gauche, droite] = [e.left, e.right];
    if (e.operatorToken.kind === ts.SyntaxKind.BarBarToken || e.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken) {
      return vraiEnErreur(gauche, profondeur + 1) || vraiEnErreur(droite, profondeur + 1);
    }
    if (e.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) {
      return (vraiEnErreur(gauche, profondeur + 1) && !ditSansDonnee(droite)) || (vraiEnErreur(droite, profondeur + 1) && !ditSansDonnee(gauche));
    }
    return false;
  }
  if (ts.isPropertyAccessExpression(e)) {
    return ['isError', 'error'].includes(e.name.text) && !estUneEcriture(e.expression.getText(), e.getSourceFile());
  }
  if (ts.isConditionalExpression(e)) return vraiEnErreur(e.condition, profondeur + 1) && e.whenTrue.getText() !== 'null' && e.whenTrue.getText() !== 'false';
  if (!ts.isIdentifier(e)) return false;
  const locale = declarationLocale(e);
  if (!locale || !ts.isVariableDeclaration(locale) || !locale.initializer) return false;
  if (ts.isIdentifier(locale.name)) return vraiEnErreur(locale.initializer, profondeur + 1);
  // `const { isError, error: panne } = useLecture()` ; une écriture se reconnaît à ce qu'on en tire.
  if (!ts.isObjectBindingPattern(locale.name)) return false;
  const tires = locale.name.elements.map((x) => ({ cle: (x.propertyName ?? x.name).getText(), local: x.name.getText() }));
  if (tires.some((x) => /^mutate(Async)?$/.test(x.cle)) || !/\buse[A-Z]\w*\(|\.\w+$/.test(locale.initializer.getText())) return false;
  return tires.some((x) => x.local === e.text && ['isError', 'error'].includes(x.cle));
}

/** `n` est-il faux dès que la lecture est en erreur ? `!isError`, `!isLoading && !isError`. */
function fauxEnErreur(n: ts.Expression): boolean {
  const e = sansParentheses(n);
  if (ts.isPrefixUnaryExpression(e) && e.operator === ts.SyntaxKind.ExclamationToken) return vraiEnErreur(e.operand);
  return estBinaire(e) && e.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken && (fauxEnErreur(e.left) || fauxEnErreur(e.right));
}

const retourne = (n: ts.Statement): boolean => ts.isReturnStatement(n) || (ts.isBlock(n) && n.statements.some(ts.isReturnStatement));

/** Ce que la branche d'erreur portée par `n` empêche d'afficher. */
function remplace(n: ts.Node): readonly ts.Node[] {
  if (ts.isIfStatement(n)) {
    const suite = ts.isBlock(n.parent) ? n.parent.statements.slice(n.parent.statements.indexOf(n) + 1) : [];
    if (vraiEnErreur(n.expression)) return [...(n.elseStatement ? [n.elseStatement] : []), ...(retourne(n.thenStatement) ? suite : [])];
    return fauxEnErreur(n.expression) ? [n.thenStatement] : [];
  }
  if (ts.isConditionalExpression(n)) {
    if (vraiEnErreur(n.condition)) return [n.whenFalse];
    return fauxEnErreur(n.condition) ? [n.whenTrue] : [];
  }
  if (estBinaire(n) && n.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) return fauxEnErreur(n.left) ? [n.right] : [];
  if (ts.isJsxElement(n) && n.openingElement.tagName.getText() === 'DataState') {
    const erreur = n.openingElement.attributes.properties.find((a) => ts.isJsxAttribute(a) && a.name.getText() === 'error');
    const valeur = erreur && ts.isJsxAttribute(erreur) && erreur.initializer && ts.isJsxExpression(erreur.initializer) ? erreur.initializer.expression : undefined;
    return valeur && vraiEnErreur(valeur) ? n.children : [];
  }
  return [];
}

/** Le composant (ou le hook) du premier niveau qui porte `n`. */
function composantDe(n: ts.Node): string {
  let nom = 'default';
  for (let p: ts.Node | undefined = n; p; p = p.parent) {
    if (ts.isFunctionDeclaration(p) && p.name) nom = p.name.text;
    else if (ts.isVariableDeclaration(p) && ts.isIdentifier(p.name) && ts.isSourceFile(p.parent.parent.parent)) nom = p.name.text;
  }
  return nom;
}

/** Les branches d'un fichier, nommées par leur composant. `texte` : une source d'essai, qui n'est pas sur le disque. */
export function branchesDuFichier(fichier: string, texte = readFileSync(fichier, 'utf8')): string[] {
  if (!/\berror\b|\bisError\b/.test(texte)) return [];
  const lu = lire(fichier, texte);
  const relevees = new Set<string>();
  const visiter = (n: ts.Node) => {
    if (remplace(n).some((r) => contient(r, lu))) relevees.add(composantDe(n));
    ts.forEachChild(n, visiter);
  };
  visiter(lu.source);
  return [...relevees];
}

/** Tout `src/components` et `src/app` : `chemin › Composant`, triés. */
export function branchesDErreurQuiPerdentUneSaisie(): string[] {
  return ['components', 'app']
    .flatMap((dossier) => sourcesDe(join(RACINE_SRC, dossier), /\.tsx$/))
    .flatMap((f) => branchesDuFichier(f).map((composant) => `${nommer(f)} › ${composant}`))
    .sort();
}
