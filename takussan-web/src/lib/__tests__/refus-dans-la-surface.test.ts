import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { estIgnoreParGit } from '@/test/ignores-git.mjs';

/**
 * P287.08 (TCK-3407) — ADR-0133 § 14 : un refus se dit dans la surface où l'on tape, au-dessus de son bouton
 * (`<RefusDansLaSurface />`, `<ErrorState />`), et non dans un toast qui part seul pendant qu'elle reste ouverte.
 *
 * Ce test lit le CODE et relève chaque fichier `.tsx` qui rend à la fois une surface (dialogue, feuille, panneau,
 * bulle), un champ de saisie, et lève un toast d'erreur. Chacun est compté : un second toast dans un fichier déjà
 * motivé rougit aussi. Il ne sait pas si le champ ou le toast sont bien ceux de la surface : d'où `SANS_DANGER`.
 *
 * Il ne voit pas :
 * - un toast levé par le PARENT du dialogue, ou un formulaire écrit dans un autre fichier que sa surface
 *   (`LeaseSchedule.tsx` et son `PasserOutreDialog`, P287.03) ;
 * - une surface écrite sans les primitives de `components/ui` ;
 * - une simple confirmation, sans champ : la règle ne la nomme pas, et le porteur ne l'a pas tranchée (P287.03, P287.06).
 */

const SRC = path.resolve(__dirname, '../..');

/** Relus dans le code le 2026-12-24. `chemin sous src ×toasts d'erreur` → pourquoi ce toast est à sa place. */
const SANS_DANGER: Readonly<Record<string, string>> = {
  'components/admin/super/PrivacyRequestsConsole.tsx ×1': "l'export de la liste, hors du dialogue ; les champs sont les filtres de la page",
  'components/admin/super/journal/JournalDAudit.tsx ×1': "l'export du journal, hors du panneau ; les champs sont les filtres de la page",
  'components/leases/fiche/AbandonnerLeBrouillon.tsx ×1':
    "le refus se dit dans le dialogue ; le toast dit l'échec du second geste, quand l'abandon est fait et que le dialogue se ferme",
  'app/[locale]/(public)/playground/vitrine/VitrineClient.tsx ×1': 'la vitrine montre un toast d’erreur',
};

/** Ceux qui contreviennent à la règle : P287.03 attend le porteur. Cette liste ne peut que baisser. */
const OUVERTES: Readonly<Record<string, string>> = {
  'components/billing/AdminAgencySubscriptionPanel.tsx ×2': 'P287.03 : les dérogations ; P287.09 : la clôture, déjà dite dans son dialogue',
  'components/owners/InviteOwnerSheet.tsx ×1': 'P287.03 : tout refus sauf une erreur de validation',
  'components/service-providers/InviteServiceProviderSheet.tsx ×1': 'P287.03 : tout refus sauf une erreur de validation',
};
const OUVERTES_AU_PLUS = 3;

const SURFACE = /<(?:Dialog|Sheet|FeuilleDuBas|PanneauDroit|Popover)\b/;
const CHAMP =
  /<(?:input|textarea|select|Input|Textarea|PhoneInput|Select|Combobox|Checkbox|RadioGroup|Switch|DatePicker|DateTimePicker|Form(?:Input|AmountInput|Textarea|Select|Checkbox|DatePicker|DateTimePicker))\b/;

/** Les commentaires s'effacent ; les littéraux gardent leur longueur, sauf `'error'`, que l'on cherche. */
function nettoyer(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\/|(^|\s)\/\/.*$|'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"/gm, (m, espace?: string) => {
    if (/^['"]error['"]$/.test(m)) return "'error'";
    return /^['"]/.test(m) ? m[0] + 'x'.repeat(m.length - 2) + m[0] : (espace ?? '');
  });
}

/** L'argument de l'appel dont la parenthèse s'ouvre à `ouvrante`. */
function argument(source: string, ouvrante: number): string {
  let profondeur = 0;
  for (let i = ouvrante; i < source.length; i++) {
    if (source[i] === '(') profondeur++;
    else if (source[i] === ')' && --profondeur === 0) return source.slice(ouvrante, i + 1);
  }
  return source.slice(ouvrante);
}

/** Le nombre de toasts d'erreur d'un fichier qui rend une surface et un champ ; 0 sinon. */
function toastsDErreurSousUneSaisie(brut: string): number {
  const source = nettoyer(brut);
  if (!SURFACE.test(source) || !CHAMP.test(source)) return 0;
  return [...source.matchAll(/\btoast\w*\.add\(/gi)].filter((m) =>
    /\btype:[^,}]*'error'/.test(argument(source, m.index + m[0].length - 1)),
  ).length;
}

function fichiersTsx(dossier: string): string[] {
  return fs.readdirSync(dossier, { withFileTypes: true }).flatMap((e) => {
    const chemin = path.join(dossier, e.name);
    if (e.isDirectory()) return e.name === '__tests__' ? [] : fichiersTsx(chemin);
    return e.name.endsWith('.tsx') && !estIgnoreParGit(chemin) ? [chemin] : [];
  });
}

describe('P287.08 — un refus se dit dans la surface où l’on tape', () => {
  it('le relevé reconnaît un toast d’erreur sous une saisie, et laisse passer le reste', () => {
    const erreur = "toast.add({ title: t('echec'), type: 'error' });";
    const releve = (corps: string, jsx = '<Dialog open><Input /></Dialog>') => toastsDErreurSousUneSaisie(`${corps}\nreturn ${jsx};`);

    expect(releve(erreur)).toBe(1);
    expect(releve(`${erreur}\n${erreur}`)).toBe(2);
    expect(releve("toast.add({\n  title: f(a, b(c)),\n  type: 'error',\n});")).toBe(1);
    expect(releve("toast.add({ title: t('x'), type: ok ? 'success' : 'error' });")).toBe(1);
    expect(releve(erreur, '<FeuilleDuBas open><FormTextarea<Valeurs> name="motif" /></FeuilleDuBas>')).toBe(1);

    expect(releve("toast.add({ title: t('fait'), type: 'success' });")).toBe(0);
    expect(releve(`// ${erreur}`)).toBe(0);
    expect(releve(erreur, '<Dialog open><Button /></Dialog>')).toBe(0);
    expect(releve(erreur, '<Carte><Input /></Carte>')).toBe(0);
    expect(releve(erreur, '<SheetClose /><Input />')).toBe(0);
    expect(releve("setErreur({ type: 'error' });")).toBe(0);
  });

  it('aucune surface de saisie ne lève un toast d’erreur sans motif', () => {
    const fichiers = ['components', 'app'].flatMap((d) => fichiersTsx(path.join(SRC, d)));
    const sources = fichiers.map((f) => ({ relatif: path.relative(SRC, f).split(path.sep).join('/'), source: fs.readFileSync(f, 'utf8') }));
    // Non-vacuité : le relevé voit bien les surfaces de saisie du dépôt.
    expect(sources.filter(({ source }) => SURFACE.test(source) && CHAMP.test(source)).length).toBeGreaterThan(40);

    const relevees = sources.flatMap(({ relatif, source }) => {
      const n = toastsDErreurSousUneSaisie(source);
      return n > 0 ? [`${relatif} ×${n}`] : [];
    });
    const connues = [...Object.keys(SANS_DANGER), ...Object.keys(OUVERTES)];
    expect(
      relevees.filter((cle) => !connues.includes(cle)),
      'un refus se dit dans la surface, au-dessus de son bouton (<RefusDansLaSurface />, ADR-0133 § 14), ou se motive dans SANS_DANGER',
    ).toEqual([]);
    expect(connues.filter((cle) => !relevees.includes(cle)), 'exception qui ne sert plus : la retirer').toEqual([]);
    expect(Object.keys(OUVERTES).length, 'OUVERTES ne peut que baisser : ajuster OUVERTES_AU_PLUS à la baisse').toBe(OUVERTES_AU_PLUS);
  });
});
