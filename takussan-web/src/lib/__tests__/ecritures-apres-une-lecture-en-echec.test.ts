import fs from 'node:fs';
import path from 'node:path';

import ts from 'typescript';
import { describe, expect, it } from 'vitest';

import { estIgnoreParGit } from '@/test/ignores-git.mjs';

/**
 * TCK-3389 (P285.06) — une lecture en échec ne nourrit pas une écriture. `lectures-chemin-d-erreur.test.ts` juge ce qui
 * s'AFFICHE à côté d'un état vide ; ce test juge trois formes qu'il ne voit pas, et qui ont écrit des données fausses :
 *
 * 1. `refetch()` relu puis employé. Il se résout aussi en échec, et rend alors l'ANCIENNE donnée : `(await
 *    x.refetch()).data` a fait reculer un client dans son parcours (P285.04) et redemandé une archive déjà prête (P285.07).
 *    Le résultat doit lire `isSuccess`, `isError`, `error` ou `status`, ou l'appel passer `throwOnError: true`.
 * 2. `useWizardDraft` sans `lectureEnEchec` : un brouillon illisible passait pour vide, et la première frappe l'écrasait
 *    (P285.01). Le fichier qui appelle le crochet doit lire l'échec.
 * 3. `useAgencyInvoiceDefaults` sans `aLire` : une facture partait à 0 % en XOF (P285.02, TCK-3489).
 *
 * Le relevé juge que l'échec est LU, pas qu'il retient l'écriture. Il ne suit ni un `refetch()` rendu à un autre appelant,
 * ni un `Promise.all`.
 */

const SRC = path.resolve(__dirname, '../..');
const LIT_L_ECHEC = ['isSuccess', 'isError', 'error', 'status'];

/** Relues : la donnée n'entre dans aucune écriture. `chemin sous src › forme`. */
const SANS_ECRITURE: Readonly<Record<string, string>> = {
  'components/accueil/client/VosVisites.tsx › lu':
    'ne lit que le `slug` du bien, qui ouvre la grille ; sans lui, l’échec se dit (« deplacerImpossible »)',
};

function fichiersSource(dossier: string): string[] {
  return fs.readdirSync(dossier, { withFileTypes: true }).flatMap((e) => {
    const chemin = path.join(dossier, e.name);
    if (e.isDirectory()) return e.name === '__tests__' ? [] : fichiersSource(chemin);
    return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) && !estIgnoreParGit(chemin) ? [chemin] : [];
  });
}

const analyser = (source: string) => ts.createSourceFile('x.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

function parcourir(noeud: ts.Node, visiter: (n: ts.Node) => void): void {
  visiter(noeud);
  ts.forEachChild(noeud, (n) => parcourir(n, visiter));
}

/** Ce que la portée lit de `nom` : ses propriétés, et s'il y passe tout entier. */
function lectures(nom: string, portee: ts.Node): { readonly proprietes: string[]; readonly entier: boolean } {
  const proprietes: string[] = [];
  let entier = false;
  parcourir(portee, (n) => {
    if (!ts.isIdentifier(n) || n.text !== nom) return;
    const p = n.parent;
    if (ts.isPropertyAccessExpression(p)) {
      if (p.expression === n) proprietes.push(p.name.text);
    } else if (!((ts.isVariableDeclaration(p) || ts.isParameter(p)) && p.name === n)) entier = true;
  });
  return { proprietes, entier };
}

/** Le résultat rangé sous ce nom (ou déstructuré) dit-il son échec ? Une valeur passée entière est jugée ailleurs. */
function echecLu(nom: ts.BindingName, portee: ts.Node): boolean {
  if (!ts.isIdentifier(nom)) {
    return nom.elements.some((e) => ts.isBindingElement(e) && LIT_L_ECHEC.includes((e.propertyName ?? e.name).getText()));
  }
  const { proprietes, entier } = lectures(nom.text, portee);
  return entier || proprietes.length === 0 || proprietes.some((p) => LIT_L_ECHEC.includes(p));
}

/** Les `refetch()` d'un fichier dont le résultat est lu : leur nombre, et ceux dont l'échec est tu. */
function releverLesRelectures(source: string): { readonly lues: number; readonly tues: string[] } {
  let lues = 0;
  const tues: string[] = [];
  parcourir(analyser(source), (appel) => {
    if (!ts.isCallExpression(appel)) return;
    const cible = appel.expression;
    const nom = ts.isPropertyAccessExpression(cible) ? cible.name.text : ts.isIdentifier(cible) ? cible.text : '';
    if (nom !== 'refetch' || appel.arguments.some((a) => /throwOnError:\s*true/.test(a.getText()))) return;

    // On remonte `(await x.refetch())`, `Promise.resolve(x.refetch())` jusqu'à ce qui emploie le résultat.
    let n: ts.Node = appel;
    let attendu = false;
    for (;;) {
      const p: ts.Node = n.parent;
      if (ts.isAwaitExpression(p)) attendu = true;
      else if (!ts.isParenthesizedExpression(p) && !(ts.isCallExpression(p) && p.expression.getText() === 'Promise.resolve')) break;
      n = p;
    }
    const p = n.parent;
    if (ts.isPropertyAccessExpression(p) && p.expression === n) {
      if (p.name.text === 'then' && ts.isCallExpression(p.parent)) {
        const suite = p.parent.arguments[0];
        const recu = suite && (ts.isArrowFunction(suite) || ts.isFunctionExpression(suite)) ? suite.parameters[0] : undefined;
        if (!recu) return;
        lues++;
        if (!echecLu(recu.name, suite)) tues.push(recu.name.getText());
      } else if (attendu) {
        lues++;
        if (!LIT_L_ECHEC.includes(p.name.text)) tues.push(`(await …).${p.name.text}`);
      }
    } else if (attendu && ts.isVariableDeclaration(p)) {
      lues++;
      if (!echecLu(p.name, p.parent.parent.parent)) tues.push(p.name.getText());
    }
  });
  return { lues, tues };
}

/** Les crochets maison dont la valeur part dans une écriture, et la clé qui dit qu'elle n'est pas lue. */
const CLE_DE_L_ECHEC = { useWizardDraft: 'lectureEnEchec', useAgencyInvoiceDefaults: 'aLire' } as const;

/** Le fichier appelle le crochet sans lire la clé de son échec (un commentaire ne compte pas). */
function crochetSansEchec(crochet: keyof typeof CLE_DE_L_ECHEC, source: string): boolean {
  let appele = false;
  let lu = false;
  parcourir(analyser(source), (n) => {
    if (ts.isCallExpression(n) && n.expression.getText() === crochet) appele = true;
    if (ts.isIdentifier(n) && n.text === CLE_DE_L_ECHEC[crochet]) lu = true;
  });
  return appele && !lu;
}

describe('TCK-3389 — une lecture en échec ne nourrit pas une écriture', () => {
  it('le relevé reconnaît une relecture dont l’échec est tu, et les façons de le lire', () => {
    const tues = (corps: string) => releverLesRelectures(`async function f() {\n${corps}\n}`).tues;
    expect(tues('const e = (await q.refetch()).data?.data.etape;')).toEqual(['(await …).data']);
    expect(tues('const r = await q.refetch();\nenvoyer(r.data);')).toEqual(['r']);
    expect(tues('const { data } = await refetch();\nenvoyer(data);')).toEqual(['{ data }']);
    expect(tues('void q.refetch().then((r) => envoyer(r.data));')).toEqual(['r']);
    expect(tues('void Promise.resolve(q.refetch()).then((r) => envoyer(r.data));')).toEqual(['r']);
    // Le même nom, relu avec son échec dans une AUTRE fonction, ne couvre pas celle-ci.
    expect(tues('const r = await q.refetch();\nenvoyer(r.data);\n}\nasync function g() {\nconst r = await q.refetch();\nif (r.isError) return;')).toEqual(['r']);

    expect(tues('const r = await q.refetch();\nif (!r.isSuccess) return;\nenvoyer(r.data);')).toEqual([]);
    expect(tues('const { data, isError } = await q.refetch();')).toEqual([]);
    expect(tues('const e = (await q.refetch({ throwOnError: true })).data;')).toEqual([]);
    expect(tues('void q.refetch().then((r) => { if (r.isSuccess) effacer(); });')).toEqual([]);
    expect(tues('await q.refetch();\nvoid q.refetch();')).toEqual([]);

    expect(crochetSansEchec('useWizardDraft', 'const { draft, isLoading } = useWizardDraft<T>(cle); // lectureEnEchec')).toBe(true);
    expect(crochetSansEchec('useWizardDraft', 'const b = useWizardDraft(cle); if (b.lectureEnEchec) dire();')).toBe(false);
    expect(crochetSansEchec('useAgencyInvoiceDefaults', 'const a = useAgencyInvoiceDefaults(); if (a.ready) poser();')).toBe(true);
  });

  it('aucune relecture, aucun brouillon ni aucun réglage de facture de src/ ne tait son échec', () => {
    const fichiers = fichiersSource(SRC).map((f) => ({
      relatif: path.relative(SRC, f).split(path.sep).join('/'),
      source: fs.readFileSync(f, 'utf8'),
    }));
    const relectures = fichiers
      .filter((f) => f.source.includes('refetch('))
      .map((f) => ({ relatif: f.relatif, ...releverLesRelectures(f.source) }));
    const brouillons = fichiers.filter((f) => /\buseWizardDraft\b/.test(f.source) && f.relatif !== 'hooks/useWizardDraft.ts');

    const reglages = fichiers.filter((f) => /\buseAgencyInvoiceDefaults\b/.test(f.source) && f.relatif !== 'hooks/useAgencyInvoiceDefaults.ts');

    // Non-vacuité : 5 relectures employées, 4 appelants du brouillon et 1 des réglages le 2026-12-24.
    expect(relectures.reduce((n, r) => n + r.lues, 0)).toBeGreaterThanOrEqual(5);
    expect(brouillons.length).toBeGreaterThanOrEqual(4);
    expect(reglages.length).toBeGreaterThanOrEqual(1);

    const tues = relectures.flatMap((r) => r.tues.map((t) => `${r.relatif} › ${t}`));
    expect(
      tues.filter((cle) => !(cle in SANS_ECRITURE)),
      '`refetch()` se résout aussi en échec, avec l’ancienne donnée : lire `isSuccess` avant d’employer `data`',
    ).toEqual([]);
    expect(Object.keys(SANS_ECRITURE).filter((cle) => !tues.includes(cle)), 'exception qui ne sert plus : la retirer').toEqual([]);
    expect(
      brouillons.filter((f) => crochetSansEchec('useWizardDraft', f.source)).map((f) => f.relatif),
      'brouillon illisible pris pour vide : lire `lectureEnEchec` avant de se dire hydraté (`EchecDuBrouillon`)',
    ).toEqual([]);
    expect(
      reglages.filter((f) => crochetSansEchec('useAgencyInvoiceDefaults', f.source)).map((f) => f.relatif),
      'réglages de l’agence non lus pris pour 0 % et XOF : lire `aLire` avant d’envoyer',
    ).toEqual([]);
  });
});
