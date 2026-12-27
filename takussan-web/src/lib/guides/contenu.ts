import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { compile } from '@mdx-js/mdx';
import { parse as lireYaml } from 'yaml';

import { estCheminLocalisable } from '@/i18n/routing';

import { LANGUES_DES_GUIDES, type LangueDeGuide } from './langues';

/**
 * Les guides — fichiers MDX versionnés, signés et datés (TCK-3029, ADR-0141 § 5).
 *
 * ════════════════════════════════════════════════════════════════════════════════════════════════
 * UN SEUL CHARGEUR, ET LA VALIDATION EST DEDANS
 * ════════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Les pages, le sitemap, l'image de partage et la garde (`__tests__/garde-des-guides.test.ts`)
 * passent tous par {@link chargerLesGuides}. Il lit TOUS les fichiers et lève au premier défaut en
 * NOMMANT le fichier (`content/guides/fr/x.mdx : « reviewedBy » manque…`). `generateStaticParams`
 * de `/[locale]/guides/[slug]` l'appelle au build : un guide invalide fait échouer `next build`.
 *
 * *Un guide non relu ne se dit pas relu* (ADR-0141 § 5, amendé le 2026-12-24) : `reviewedBy` nomme le
 * relecteur, `reviewedOn` date sa relecture. Sans cette date, aucune surface n'affirme de relecture ; et un
 * texte modifié après elle est refusé, tant qu'elle n'est pas refaite ou retirée.
 *
 * ════════════════════════════════════════════════════════════════════════════════════════════════
 * LE MDX N'EXÉCUTE AUCUN CODE : LA LISTE EST FERMÉE SUR L'ARBRE, PAS DANS LE RENDU
 * ════════════════════════════════════════════════════════════════════════════════════════════════
 *
 * MDX est du JavaScript : `{1+1}`, `export const x = …`, `import`, `<iframe>`, `<div {...x}>` y sont
 * légaux. Une table de composants passée au rendu ne refuse que la balise CAPITALISÉE inconnue — le
 * reste passerait. {@link gardeDuGuide} lit donc l'arbre AVANT la compilation et refuse : toute
 * expression (de flux, de texte, d'attribut), tout `import`/`export`, toute balise hors de
 * {@link COMPOSANTS_AUTORISES} (minuscules comprises), toute image, et tout lien qui n'est ni un
 * chemin public SANS langue ni une adresse `https://`. Le code compilé ne contient alors plus que
 * du balisage et ces composants.
 */

/**
 * Le dossier des guides, à la racine de `takussan-web/` (hors de `src/`).
 *
 * ⚠ `process.cwd()` porte `turbopackIgnore` (posé sur l'appel de `fs`, le commentaire est ignoré) : sans lui,
 * la lecture des guides faisait tracer tout le projet (relevé du 2026-12-01 : 3 100 fichiers dans la trace de
 * `/guides` contre 477 avec, `src/` entier, les maquettes locales et les scripts copiés dans l'image
 * `standalone`, 199 Mo contre 139). Les MDX y entrent par
 * `outputFileTracingIncludes` de `next.config.ts`, la seule déclaration : la retirer, c'est un build vert
 * et des pages de guides en 500 dans l'image.
 */
export const RACINE_DES_GUIDES = join(/* turbopackIgnore: true */ process.cwd(), 'content', 'guides');

/** Les SEULS composants qu'un guide peut employer — rendus par `src/components/guides/`. */
export const COMPOSANTS_AUTORISES = ['Essentiel', 'AVerifier'] as const;

/** Les thèmes des guides, en puces sur l'index (libellés : `guides.themes.<theme>`). */
export const THEMES_DES_GUIDES = ['louer', 'acheter', 'confiance', 'gerer'] as const;
export type ThemeDeGuide = (typeof THEMES_DES_GUIDES)[number];

export interface EnTeteDeGuide {
  readonly title: string;
  readonly description: string;
  readonly slug: string;
  readonly theme: ThemeDeGuide;
  readonly author: string;
  readonly reviewedBy: string;
  /** `AAAA-MM-JJ` — la date du texte, celle du `lastmod` et de `dateModified`. */
  readonly updated: string;
  /** `AAAA-MM-JJ` — la date où `reviewedBy` a relu ce texte ; `null` tant que la relecture n'a pas eu lieu. */
  readonly reviewedOn: string | null;
  readonly related: { readonly places: readonly string[]; readonly guides: readonly string[] };
}

export interface PartieDuGuide {
  readonly ancre: string;
  readonly titre: string;
}

export interface Guide extends EnTeteDeGuide {
  readonly langue: LangueDeGuide;
  /** Chemin relatif à `takussan-web/`, pour les messages : `content/guides/fr/x.mdx`. */
  readonly fichier: string;
  /** Le corps compilé (`outputFormat: 'function-body'`), à passer à `run`. */
  readonly code: string;
  readonly sommaire: readonly PartieDuGuide[];
  /** Les liens internes du corps (chemins sans langue), pour la garde des routes. */
  readonly liens: readonly string[];
  readonly minutes: number;
}

/** L'erreur d'un guide : elle commence TOUJOURS par le fichier fautif. */
export class GuideInvalide extends Error {
  constructor(fichier: string, raison: string) {
    super(`${fichier} : ${raison}`);
    this.name = 'GuideInvalide';
  }
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Une partie : `partie-1`, `partie-2`… — la POSITION, comme les pages légales (TCK-2516) : les deux langues ont les mêmes ancres. */
export const ancreDeLaPartie = (rang: number) => `partie-${rang}`;

/** Un chemin interne de guide : public, SANS langue (le rendu l'ajoute), sans extension. */
function cheminInterneValide(chemin: string): string | null {
  if (!chemin.startsWith('/') || chemin.startsWith('//')) return 'un lien interne commence par « / »';
  if (/^\/(?:fr|en|wo)(?:\/|$)/.test(chemin)) {
    return `« ${chemin} » porte une langue : écrire le chemin sans langue, le rendu ajoute celle du guide`;
  }
  const nu = chemin.split(/[?#]/)[0]!;
  if (!estCheminLocalisable(nu)) return `« ${chemin} » n'est pas une page publique`;
  return null;
}

// ── L'en-tête ───────────────────────────────────────────────────────────────────────────────────

function chaine(fichier: string, brut: Record<string, unknown>, cle: string): string {
  const valeur = brut[cle];
  if (valeur === undefined || valeur === null || (typeof valeur === 'string' && valeur.trim() === '')) {
    throw new GuideInvalide(fichier, `« ${cle} » manque`);
  }
  if (typeof valeur !== 'string') throw new GuideInvalide(fichier, `« ${cle} » doit être un texte`);
  return valeur.trim();
}

function date(fichier: string, brut: Record<string, unknown>, cle: string): string {
  const valeur = chaine(fichier, brut, cle);
  if (!DATE.test(valeur) || Number.isNaN(new Date(`${valeur}T00:00:00Z`).getTime())) {
    throw new GuideInvalide(fichier, `« ${cle} » « ${valeur} » : attendu une date AAAA-MM-JJ`);
  }
  return valeur;
}

function listeDeTextes(fichier: string, brut: unknown, cle: string): string[] {
  if (brut === undefined || brut === null) return [];
  if (!Array.isArray(brut) || brut.some((v) => typeof v !== 'string')) {
    throw new GuideInvalide(fichier, `« ${cle} » doit être une liste de textes`);
  }
  return brut as string[];
}

/** Sépare l'en-tête YAML du corps et le valide. Le corps commence après le second `---`. */
export function lireEnTete(source: string, fichier: string): { enTete: EnTeteDeGuide; corps: string } {
  const decoupe = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(source);
  if (!decoupe) throw new GuideInvalide(fichier, 'en-tête YAML absent (le fichier doit commencer par « --- »)');

  let brut: unknown;
  try {
    brut = lireYaml(decoupe[1]!);
  } catch (e) {
    throw new GuideInvalide(fichier, `en-tête YAML illisible — ${(e as Error).message}`);
  }
  if (typeof brut !== 'object' || brut === null || Array.isArray(brut)) {
    throw new GuideInvalide(fichier, 'en-tête YAML vide ou mal formé');
  }
  const b = brut as Record<string, unknown>;

  const slug = chaine(fichier, b, 'slug');
  if (!SLUG.test(slug)) throw new GuideInvalide(fichier, `« slug » « ${slug} » : minuscules, chiffres et tirets seulement`);

  const theme = chaine(fichier, b, 'theme');
  if (!(THEMES_DES_GUIDES as readonly string[]).includes(theme)) {
    throw new GuideInvalide(fichier, `« theme » « ${theme} » inconnu (attendu : ${THEMES_DES_GUIDES.join(', ')})`);
  }

  const updated = date(fichier, b, 'updated');
  const reviewedOn = b.reviewedOn === undefined || b.reviewedOn === null ? null : date(fichier, b, 'reviewedOn');
  if (reviewedOn !== null && updated > reviewedOn) {
    throw new GuideInvalide(fichier, `« updated » (${updated}) est postérieur à « reviewedOn » (${reviewedOn}) : texte modifié et non relu`);
  }

  const related = (b.related ?? {}) as Record<string, unknown>;
  if (typeof related !== 'object' || Array.isArray(related)) {
    throw new GuideInvalide(fichier, '« related » doit porter « places » et « guides »');
  }
  const places = listeDeTextes(fichier, related.places, 'related.places');
  for (const lieu of places) {
    const defaut = cheminInterneValide(lieu);
    if (defaut) throw new GuideInvalide(fichier, `related.places — ${defaut}`);
    if (!/^\/places\/[a-z0-9-]+(?:\/[a-z0-9-]+)?$/.test(lieu)) {
      throw new GuideInvalide(fichier, `related.places — « ${lieu} » : attendu /places/<ville>[/<quartier>]`);
    }
  }

  return {
    enTete: {
      title: chaine(fichier, b, 'title'),
      description: chaine(fichier, b, 'description'),
      slug,
      theme: theme as ThemeDeGuide,
      author: chaine(fichier, b, 'author'),
      reviewedBy: chaine(fichier, b, 'reviewedBy'),
      updated,
      reviewedOn,
      related: { places, guides: listeDeTextes(fichier, related.guides, 'related.guides') },
    },
    corps: source.slice(decoupe[0].length),
  };
}

// ── Le corps : la liste fermée, sur l'arbre ─────────────────────────────────────────────────────

interface Noeud {
  type: string;
  name?: string | null;
  url?: string;
  depth?: number;
  value?: string;
  attributes?: { type: string; name?: string; value?: unknown }[];
  children?: Noeud[];
  data?: { hProperties?: Record<string, unknown> };
}

const TYPES_REFUSES: Readonly<Record<string, string>> = {
  mdxjsEsm: '« import » / « export » refusés : un guide n’exécute aucun code',
  mdxFlowExpression: 'expression « { … } » refusée : un guide n’exécute aucun code',
  mdxTextExpression: 'expression « { … } » refusée : un guide n’exécute aucun code',
  image: 'image refusée : aucune image n’est prévue dans le corps d’un guide',
  imageReference: 'image refusée : aucune image n’est prévue dans le corps d’un guide',
  html: 'HTML brut refusé',
};

function texteDe(noeud: Noeud): string {
  if (typeof noeud.value === 'string') return noeud.value;
  return (noeud.children ?? []).map(texteDe).join('');
}

/** Ce que la garde a relevé, rangé dans `file.data` pour le chargeur. */
interface Releve {
  sommaire: PartieDuGuide[];
  liens: string[];
}

/**
 * Le plugin remark qui ferme la liste — et qui pose les ancres des parties (`## `) au passage.
 * Lève une {@link GuideInvalide} nommant le fichier et la ligne.
 */
export function gardeDuGuide(fichier: string) {
  return () => (arbre: Noeud, file: { data: Record<string, unknown> }) => {
    const releve: Releve = { sommaire: [], liens: [] };

    const refuser = (noeud: Noeud, raison: string): never => {
      const ligne = (noeud as { position?: { start?: { line?: number } } }).position?.start?.line;
      throw new GuideInvalide(fichier, `${raison}${ligne ? ` (ligne ${ligne} du corps)` : ''}`);
    };

    const visiter = (noeud: Noeud) => {
      const refus = TYPES_REFUSES[noeud.type];
      if (refus) refuser(noeud, refus);

      if (noeud.type === 'mdxJsxFlowElement' || noeud.type === 'mdxJsxTextElement') {
        const nom = noeud.name ?? '';
        if (!(COMPOSANTS_AUTORISES as readonly string[]).includes(nom)) {
          refuser(noeud, `composant « <${nom || '>'}${nom ? '>' : ''} » hors de la liste fermée (${COMPOSANTS_AUTORISES.join(', ')})`);
        }
        for (const attribut of noeud.attributes ?? []) {
          if (attribut.type !== 'mdxJsxAttribute' || (attribut.value !== null && typeof attribut.value !== 'string')) {
            refuser(noeud, `attribut calculé refusé sur <${nom}> : un guide n’exécute aucun code`);
          }
        }
      }

      if (noeud.type === 'link' || noeud.type === 'definition') {
        const url = noeud.url ?? '';
        if (url.startsWith('https://')) {
          // Externe : laissé tel quel (une source officielle, un texte de loi).
        } else if (url.startsWith('#')) {
          // Ancre interne à la page.
        } else {
          const defaut = cheminInterneValide(url);
          if (defaut) refuser(noeud, `lien refusé — ${defaut}`);
          releve.liens.push(url);
        }
      }

      if (noeud.type === 'heading' && noeud.depth === 1) {
        refuser(noeud, 'titre de premier niveau (« # ») refusé : le titre du guide vient de l’en-tête');
      }
      if (noeud.type === 'heading' && noeud.depth === 2) {
        const ancre = ancreDeLaPartie(releve.sommaire.length + 1);
        releve.sommaire.push({ ancre, titre: texteDe(noeud).trim() });
        noeud.data = { ...noeud.data, hProperties: { ...noeud.data?.hProperties, id: ancre } };
      }

      for (const enfant of noeud.children ?? []) visiter(enfant);
    };

    visiter(arbre);
    file.data.releveDuGuide = releve;
  };
}

/** Lit, valide et compile UN guide. Lève une {@link GuideInvalide} au premier défaut. */
export async function lireLeGuide(source: string, fichier: string, langue: LangueDeGuide): Promise<Guide> {
  const { enTete, corps } = lireEnTete(source, fichier);

  let compile_: Awaited<ReturnType<typeof compile>>;
  try {
    compile_ = await compile(corps, {
      outputFormat: 'function-body',
      development: false,
      remarkPlugins: [gardeDuGuide(fichier)],
    });
  } catch (e) {
    if (e instanceof GuideInvalide) throw e;
    throw new GuideInvalide(fichier, `MDX illisible — ${(e as Error).message}`);
  }

  const releve = compile_.data.releveDuGuide as Releve;
  if (releve.sommaire.length === 0) throw new GuideInvalide(fichier, 'aucune partie (« ## ») : le sommaire serait vide');

  const mots = corps.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
  return {
    ...enTete,
    langue,
    fichier,
    code: String(compile_),
    sommaire: releve.sommaire,
    liens: releve.liens,
    minutes: Math.max(1, Math.round(mots / 200)),
  };
}

/** Les guides, par slug puis par langue. */
export type IndexDesGuides = ReadonlyMap<string, Readonly<Record<LangueDeGuide, Guide>>>;

/**
 * Lit TOUS les guides de `racine` et vérifie l'ensemble : un fichier par slug et par langue
 * (`<slug>.mdx`), les DEUX langues pour chaque slug, la même date et le même relecteur des deux
 * côtés (une relecture signe les deux versions — et le `lastmod` du sitemap est alors UNE date),
 * et des guides liés qui existent.
 */
export async function lireLesGuides(racine: string = RACINE_DES_GUIDES): Promise<IndexDesGuides> {
  const parSlug = new Map<string, Partial<Record<LangueDeGuide, Guide>>>();
  const relatif = (langue: string, nom: string) => `content/guides/${langue}/${nom}`;

  for (const langue of LANGUES_DES_GUIDES) {
    // Un dossier de langue ABSENT lève : c'est le symptôme d'une image dont `content/guides/` n'a pas
    // été copié (`outputFileTracingIncludes`), qui servirait sinon des 404 et un sitemap vide, en silence.
    let noms: string[];
    try {
      noms = readdirSync(join(racine, langue));
    } catch (e) {
      throw new GuideInvalide(relatif(langue, ''), `dossier illisible — ${(e as Error).message}`);
    }
    for (const nom of noms.sort()) {
      const fichier = relatif(langue, nom);
      if (!nom.endsWith('.mdx')) throw new GuideInvalide(fichier, 'seuls des fichiers .mdx vivent ici');
      const guide = await lireLeGuide(readFileSync(join(racine, langue, nom), 'utf8'), fichier, langue);
      if (`${guide.slug}.mdx` !== nom) throw new GuideInvalide(fichier, `le fichier doit s’appeler « ${guide.slug}.mdx » (son slug)`);
      parSlug.set(guide.slug, { ...parSlug.get(guide.slug), [langue]: guide });
    }
  }

  const index = new Map<string, Record<LangueDeGuide, Guide>>();
  for (const [slug, versions] of parSlug) {
    for (const langue of LANGUES_DES_GUIDES) {
      if (!versions[langue]) {
        const autre = LANGUES_DES_GUIDES.find((l) => versions[l])!;
        throw new GuideInvalide(relatif(autre, `${slug}.mdx`), `la version « ${langue} » manque (${relatif(langue, `${slug}.mdx`)})`);
      }
    }
    const { fr, en } = versions as Record<LangueDeGuide, Guide>;
    if (fr.updated !== en.updated) throw new GuideInvalide(en.fichier, `« updated » (${en.updated}) diffère de la version fr (${fr.updated})`);
    if (fr.reviewedBy !== en.reviewedBy) throw new GuideInvalide(en.fichier, `« reviewedBy » diffère de la version fr`);
    if (fr.reviewedOn !== en.reviewedOn) throw new GuideInvalide(en.fichier, `« reviewedOn » diffère de la version fr`);
    if (fr.theme !== en.theme) throw new GuideInvalide(en.fichier, `« theme » diffère de la version fr`);
    index.set(slug, { fr, en });
  }

  for (const versions of index.values()) {
    for (const guide of Object.values(versions)) {
      for (const lie of guide.related.guides) {
        if (!index.has(lie)) throw new GuideInvalide(guide.fichier, `related.guides — « ${lie} » n’existe pas`);
      }
    }
  }

  return index;
}

let enMemoire: Promise<IndexDesGuides> | null = null;

/**
 * Les guides du dépôt, lus une fois par processus. Les fichiers ne changent qu'avec l'image ;
 * hors production, ils sont relus à chaque appel (édition sous `next dev`).
 */
export function chargerLesGuides(): Promise<IndexDesGuides> {
  if (process.env.NODE_ENV !== 'production') return lireLesGuides();
  enMemoire ??= lireLesGuides().catch((e: unknown) => {
    enMemoire = null;
    throw e;
  });
  return enMemoire;
}

/** Un guide par slug et langue — le slug de l'URL est CHERCHÉ dans l'index, jamais joint à un chemin. */
export async function guideDe(slug: string, langue: LangueDeGuide): Promise<Guide | null> {
  return (await chargerLesGuides()).get(slug)?.[langue] ?? null;
}

/** Les guides d'une langue, le plus récent d'abord (puis par titre). */
export async function guidesDeLaLangue(langue: LangueDeGuide): Promise<readonly Guide[]> {
  return [...(await chargerLesGuides()).values()]
    .map((v) => v[langue])
    .sort((a, b) => b.updated.localeCompare(a.updated) || a.title.localeCompare(b.title, langue));
}

/** « Relus et signés », dit de l'ensemble, n'est vrai que si CHAQUE guide porte sa date de relecture (TCK-3466). */
export const tousRelus = (guides: readonly Guide[]): boolean => guides.length > 0 && guides.every((g) => g.reviewedOn !== null);
