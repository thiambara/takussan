import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { estIgnoreParGit } from '@/test/ignores-git.mjs';

/**
 * P286.11 (TCK-3400) — une page serveur ne change pas une lecture en échec en « il n'y a rien » : le pendant, pour
 * les pages et layouts serveur, de `lectures-chemin-d-erreur.test.ts`, qui ne voit que les lectures React Query.
 *
 * Ce test lit le CODE des `page.tsx` et `layout.tsx` de `src/app` (hors `'use client'`) et relève les formes qui
 * rendent une valeur VIDE (`null`, `undefined`, `[]`, `{}`, `''`) à la place d'un échec :
 * - `lire().catch(() => null)` ;
 * - `resultat.ok ? … : []`, `!resultat.ok ? null : …` et `if (!resultat.ok) return null` ;
 * - un bloc `catch` vide, ou qui rend ou affecte une valeur vide sans rien relancer.
 *
 * Une valeur NOMMÉE passe (`'illisible'`, `'echec'`, `{ enPanne: true }`) : l'écran peut alors dire l'échec
 * (`EchecDuRendu`, `components/feedback`). Sinon, un motif dans `SANS_DANGER`.
 *
 * Il ne voit pas : une fonction de lecture HORS de ces fichiers qui avale elle-même son échec, un `null` dont l'écran
 * dit bien qu'il est un échec (d'où des motifs « échec dit »), ni ce que l'écran affiche vraiment.
 */

const APP = path.resolve(__dirname, '../../app');

/**
 * Relues dans le code le 2026-12-24. `chemin sous src/app › lecture` : la première fonction de la chaîne pour un
 * `.catch`, la variable pour un `.ok`, la fonction qui l'entoure pour un bloc `catch`.
 */
const SANS_DANGER: readonly (readonly [motif: string, lectures: readonly string[]])[] = [
  [
    "échec dit : l'écran lit la valeur vide, ou `.ok` à côté, comme un échec",
    [
      "(dashboard)/app/agency/integrations/page.tsx › result",
      "(dashboard)/app/crm/pipeline/page.tsx › fetchCrmTags",
      "(dashboard)/app/customers/(liste)/page.tsx › fetchCrmTags",
      "(dashboard)/app/owners/[id]/page.tsx › fetchDashboardProperties",
      "(dashboard)/app/properties/[id]/page.tsx › tagsResult",
      "(dashboard)/app/properties/new/page.tsx › tagsResult",
      "(dashboard)/app/settings/agency/upgrade/page.tsx › fetchAgencyUpgradeRequests",
      "onboarding/intention/page.tsx › profils",
    ],
  ],
  [
    "relu : le navigateur refait la lecture, ou offre de la refaire",
    [
      "(dashboard)/app/agency/integrations/page.tsx › endpoint",
      "(dashboard)/app/agency/moderation/properties/[id]/page.tsx › lireBienAValiderDuRendu",
      "layout.tsx › Promise",
    ],
  ],
  [
    "complément : sans réponse, il manque sans que l'écran affirme rien",
    [
      "(dashboard)/app/agency/billing/page.tsx › fetchQuotaDeLAgence",
      "(dashboard)/app/agency/finances/reconciliation/page.tsx › integrations",
      "(dashboard)/app/crm/pipeline/page.tsx › resolveAgencyOrNull",
      "(dashboard)/app/leases/(liste)/layout.tsx › leSeulBail",
      "(dashboard)/app/properties/(liste)/page.tsx › nomDeLOffre",
      "(dashboard)/app/settings/agency/upgrade/page.tsx › fetchQuotaDeLAgence",
      "(super-admin)/super-admin/agencies/[id]/page.tsx › nomDeLAgence",
      "onboarding/agent/page.tsx › apiRequest",
      "onboarding/intention/page.tsx › canalWhatsApp",
      "onboarding/intention/page.tsx › quartiersSuggeres",
      "onboarding/owner/page.tsx › apiRequest",
      "onboarding/owner/page.tsx › fetchInterlocuteurDuBailleur",
      "onboarding/service-provider/page.tsx › fetchSpAgencies",
    ],
  ],
  [
    "repli : le formulaire générique, et l'API juge (TCK-602)",
    ["(dashboard)/app/agency/integrations/page.tsx › schemas"],
  ],
  [
    "pas une lecture : `Intl.DisplayNames`",
    ["[locale]/(public)/agents/[slug]/page.tsx › nomsDesLangues ×2"],
  ],
];

/**
 * La dette du 2026-12-24 : ce que l'écran laisse croire quand la lecture échoue. P286.12 l'a mesuré pour les cinq
 * qu'elle nomme ; le reste est lu dans le code. Cette liste ne peut que baisser : `OUVERTES_AU_PLUS` avec elle.
 */
const OUVERTES: Readonly<Record<string, string>> = {
  "(auth)/auth/verify-email/page.tsx › VerifyEmailPage": "P286.12 : une personne connectée est renvoyée à la connexion",
  "(dashboard)/app/agency/billing/page.tsx › fetchAbonnement": "P286.12 : le bloc du prix et des jauges disparaît",
  "(dashboard)/app/layout.tsx › fetchAgencyUpgradeRequests": "P286.12 : « Passer en agence » au lieu de « Demande en cours »",
  "onboarding/service-provider/page.tsx › fetchReglagesDuPrestataire": "P286.12 : « Complétez votre profil, 0 sur 5 »",
  "onboarding/service-provider/page.tsx › apiRequest": "P286.12 : l'assurance envoyée se lit comme à envoyer",
  "(dashboard)/app/crm/pipeline/page.tsx › capacitesDuProfilActif": "la portée de l'agence n'est plus proposée",
  "(dashboard)/app/customers/[id]/page.tsx › fetchCrmTags": "aucune étiquette suggérée",
  "(dashboard)/app/properties/(liste)/page.tsx › fetchBailleursDuFiltre": "le filtre par bailleur disparaît, même s'il filtre la liste",
  "(dashboard)/app/tasks/page.tsx › capacitesDuProfilActif": "la vue de l'équipe n'est plus proposée",
  "onboarding/service-provider/page.tsx › agenciesRes": "sans lien de reprise, un prestataire en poste part sur `/app` sans le panneau de ses agences",
  "onboarding/service-provider/page.tsx › fetchInterventionDOrigine": "l'intervention jointe à l'invitation n'est pas montrée",
};

const OUVERTES_AU_PLUS = 11;

/** Corrigée par TCK-3390, fusionné pendant ce ticket : présente ou absente selon l'arbre, donc admise. À retirer. */
const CORRIGEES_AILLEURS: readonly string[] = ["[locale]/(public)/bookings/page.tsx › BookingPage"];

/** Une valeur vide, seule : `null` mais pas `null ?? x`, `[]` mais pas `[].concat(…)`. */
const VIDE = /^\(?\s*(?:null|undefined|\[\s*\]|\{\s*\}|''|"")\s*\)?(?!\s*(?:\.|\?|\[|\w))/;

const OUVRANTS = '({[';
const FERMANTS = ')}]';

/** Les commentaires s'effacent ; les littéraux gardent leur longueur, vidés de ce qui tromperait le compte des parenthèses. */
function nettoyer(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\/|(^|\s)\/\/.*$|'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"/gm, (m, espace?: string) =>
    /^['"]/.test(m) ? m[0] + 'x'.repeat(m.length - 2) + m[0] : (espace ?? ''),
  );
}

/** Le texte parenthésé (ou accoladé) qui s'ouvre à `ouvrante`, délimiteurs compris. */
function bloc(source: string, ouvrante: number): string {
  let profondeur = 0;
  for (let i = ouvrante; i < source.length; i++) {
    if (OUVRANTS.includes(source[i])) profondeur++;
    else if (FERMANTS.includes(source[i]) && --profondeur === 0) return source.slice(ouvrante, i + 1);
  }
  return source.slice(ouvrante);
}

/** La tête de la chaîne d'appels qui finit à `fin` : `lire` pour `lire<T>(a).then(b)`. */
function teteDeLaChaine(source: string, fin: number): string {
  let i = fin - 1;
  for (;;) {
    while (/\s/.test(source[i] ?? '')) i--;
    if (FERMANTS.includes(source[i])) {
      for (let profondeur = 0; i >= 0; i--) {
        if (FERMANTS.includes(source[i])) profondeur++;
        else if (OUVRANTS.includes(source[i]) && --profondeur === 0) break;
      }
      i--;
      if (source[i] === '>') while (i >= 0 && source[i--] !== '<');
    }
    const nom = /(\w+)$/.exec(source.slice(Math.max(0, i - 80), i + 1))?.[1] ?? '?';
    const avant = i - nom.length;
    const point = /\??\.\s*$/.exec(source.slice(Math.max(0, avant - 40), avant + 1));
    if (!point) return nom;
    i = avant - point[0].length;
  }
}

/** La première position, au même niveau que `depuis`, où `trouve` répond ; -1 si l'expression finit avant. */
function auMemeNiveau(source: string, depuis: number, trouve: (i: number) => boolean): number {
  let profondeur = 0;
  for (let i = depuis; i < source.length; i++) {
    if (profondeur === 0 && trouve(i)) return i;
    if (OUVRANTS.includes(source[i])) profondeur++;
    else if (FERMANTS.includes(source[i]) && --profondeur < 0) return -1;
    else if (source[i] === ';' && profondeur === 0) return -1;
  }
  return -1;
}

/** Le `?` d'un ternaire : ni `?.`, ni `??`. */
const estTernaire = (s: string) => (i: number) => s[i] === '?' && s[i + 1] !== '.' && s[i + 1] !== '?' && s[i - 1] !== '?';

function corpsQuiAvale(corps: string): boolean {
  if (/\bthrow\b/.test(corps)) return false;
  if (/^\{\s*\}$/.test(corps)) return true;
  return [...corps.matchAll(/\breturn\b(?=\s*;)|(?:\breturn\s+|[^=!<>]=\s+)/g)].some(
    (m) => /^\breturn$/.test(m[0]) || VIDE.test(corps.slice(m.index + m[0].length)),
  );
}

function releverLesAvalees(brut: string): string[] {
  const source = nettoyer(brut);
  const releve: string[] = [];

  for (const m of source.matchAll(/\.catch\(/g)) {
    const argument = bloc(source, m.index + m[0].length - 1).slice(1, -1);
    const fleche = /^\s*(?:async\s*)?(?:\([^)]*\)|\w+)\s*=>\s*/.exec(argument);
    if (!fleche) continue;
    const corps = argument.slice(fleche[0].length);
    if (corps.startsWith('{') ? corpsQuiAvale(corps) : VIDE.test(corps)) releve.push(teteDeLaChaine(source, m.index));
  }

  for (const m of source.matchAll(/(!?)\b(\w+)\??\.ok\b/g)) {
    const question = auMemeNiveau(source, m.index + m[0].length, estTernaire(source));
    if (question < 0) {
      if (m[1] && /^\)\s*(?:\{\s*)?return\s+/.test(source.slice(m.index + m[0].length))) {
        const suite = source.slice(m.index + m[0].length).replace(/^\)\s*(?:\{\s*)?return\s+/, '');
        if (VIDE.test(suite)) releve.push(m[2]);
      }
      continue;
    }
    let imbriques = 0;
    const deuxPoints = auMemeNiveau(source, question + 1, (i) => {
      if (estTernaire(source)(i)) imbriques++;
      return source[i] === ':' && imbriques-- === 0;
    });
    const branche = m[1] ? question + 1 : deuxPoints + 1;
    if (deuxPoints > 0 && VIDE.test(source.slice(branche).trimStart())) releve.push(m[2]);
  }

  for (const m of source.matchAll(/\bcatch\s*(?:\([^)]*\)\s*)?\{/g)) {
    if (!corpsQuiAvale(bloc(source, m.index + m[0].length - 1))) continue;
    const fonctions = [...source.slice(0, m.index).matchAll(/\bfunction\s+(\w+)/g)];
    releve.push(fonctions.at(-1)?.[1] ?? '?');
  }

  // Deux lectures du même nom dans un fichier se comptent : l'excuse de l'une ne couvre pas l'autre.
  const comptes = new Map<string, number>();
  for (const nom of releve) comptes.set(nom, (comptes.get(nom) ?? 0) + 1);
  return [...comptes].map(([nom, n]) => (n > 1 ? `${nom} ×${n}` : nom));
}

function pagesEtLayouts(dossier: string): string[] {
  return fs.readdirSync(dossier, { withFileTypes: true }).flatMap((e) => {
    const chemin = path.join(dossier, e.name);
    if (e.isDirectory()) return e.name === '__tests__' ? [] : pagesEtLayouts(chemin);
    return /^(page|layout)\.tsx$/.test(e.name) && !estIgnoreParGit(chemin) ? [chemin] : [];
  });
}

describe('P286.11 — une page serveur n’avale pas une lecture en échec', () => {
  it('le relevé reconnaît un échec avalé, et laisse passer une valeur nommée', () => {
    const avale = (corps: string) => releverLesAvalees(`export default async function Page() {\n${corps}\n}`);

    expect(avale('  const a = await lire<A>(1).catch(() => null);')).toEqual(['lire']);
    expect(avale("  const a = await lire(')')\n    .then((r) => r.data)\n    .catch(() => []);")).toEqual(['lire']);
    expect(avale('  const a = await lire().catch(() => ({}));')).toEqual(['lire']);
    expect(avale('  const a = await lire().catch((e) => { console.error(e); return null; });')).toEqual(['lire']);
    expect(avale('  const a = r.ok ? (r.data?.data ?? []) : [];')).toEqual(['r']);
    expect(avale('  const a = r.ok && r.data ? (r.data.x ? 1 : 2) : null;')).toEqual(['r']);
    expect(avale('  const a = !r.ok ? null : r.data;')).toEqual(['r']);
    expect(avale('  if (!r.ok) return null;')).toEqual(['r']);
    expect(avale('  if (!r.ok) {\n    return [];\n  }')).toEqual(['r']);
    expect(avale('  let a = null;\n  try { a = await lire(); } catch {}')).toEqual(['Page']);
    expect(avale('  try { return await lire(); } catch (e) {\n    // rien\n    return null;\n  }')).toEqual(['Page']);
    expect(avale('  let a;\n  try { a = await lire(); } catch { a = []; }')).toEqual(['Page']);
    expect(avale('  const a = await lire().catch(() => null);\n  const b = await lire().catch(() => null);')).toEqual(['lire ×2']);

    expect(avale("  const a = await lire().catch(() => 'illisible' as const);")).toEqual([]);
    expect(avale('  const a = await lire().catch((e) => { if (refus(e)) return null; throw e; });')).toEqual([]);
    expect(avale("  const a = r.ok ? r.data : 'illisible';")).toEqual([]);
    expect(avale('  const a = r.ok ? null : r.message;')).toEqual([]);
    expect(avale("  if (!r.ok) redirect('/app');")).toEqual([]);
    expect(avale('  try { return await lire(); } catch { return { enPanne: true }; }')).toEqual([]);
    expect(avale('  try { return await lire(); } catch (e) { if (x) return null; throw e; }')).toEqual([]);
    expect(avale('  // const a = await lire().catch(() => null);')).toEqual([]);
  });

  it('aucune page ni aucun layout serveur n’avale une lecture sans motif', () => {
    const serveur = pagesEtLayouts(APP)
      .map((f) => ({ relatif: path.relative(APP, f).split(path.sep).join('/'), source: fs.readFileSync(f, 'utf8') }))
      .filter(({ source }) => !/^\s*(['"])use client\1/.test(source));
    // Non-vacuité : 280 fichiers le 2026-12-24.
    expect(serveur.length).toBeGreaterThan(200);

    const avalees = serveur
      .flatMap((f) => releverLesAvalees(f.source).map((nom) => `${f.relatif} › ${nom}`))
      .filter((cle) => !CORRIGEES_AILLEURS.includes(cle));
    const connues = [...SANS_DANGER.flatMap(([, lectures]) => lectures), ...Object.keys(OUVERTES)];
    expect(
      avalees.filter((cle) => !connues.includes(cle)),
      'une page serveur change un échec en « rien » : rendre une valeur nommée et le dire (<EchecDuRendu />), ou motiver dans SANS_DANGER',
    ).toEqual([]);
    expect(connues.filter((cle) => !avalees.includes(cle)), 'exception qui ne sert plus : la retirer').toEqual([]);
    expect(new Set(connues).size, 'une lecture est rangée deux fois').toBe(connues.length);
    expect(Object.keys(OUVERTES).length, 'OUVERTES ne peut que baisser : ajuster OUVERTES_AU_PLUS à la baisse').toBe(OUVERTES_AU_PLUS);
  });
});
