/**
 * CE QU'IGNORE GIT NE COMPTE POUR AUCUNE GARDE (TCK-3093).
 *
 * Le porteur garde des maquettes statiques en LOCAL, sous `src/app/[locale]/(public)/playground/`, exclues par
 * `.git/info/exclude` et jamais commitées. Les gardes qui balaient `src/` les jugeaient comme du code livré : rouges
 * en local, vertes en CI (qui ne les a pas). Un rouge qui ne dit rien du dépôt apprend à ignorer les rouges.
 *
 * La règle tient en une ligne, et ne nomme aucun dossier : un fichier que git ignore (`.gitignore` comme
 * `info/exclude`) n'est pas du dépôt. Un fichier NON SUIVI mais non ignoré — le travail en cours, pas encore ajouté —
 * reste jugé. Hors d'un dépôt, ou si git échoue, rien n'est exclu : l'erreur va du côté strict.
 *
 * Ce module est lu par les gardes racine (`scripts/check-*.mjs`), par celles du front (`takussan-web/scripts/`) et
 * par les tests : un seul lecteur, sans dépendance.
 */
import { execFileSync } from 'node:child_process';
import { dirname, relative, resolve, sep } from 'node:path';

/**
 * Le prédicat « git ignore ce chemin », calculé une fois pour tout le dépôt qui contient `depuis`.
 *
 * `--directory` rend un dossier ignoré en une entrée (`node_modules/`, `playground/maquettes/`) au lieu de ses
 * fichiers : un chemin est ignoré s'il est listé, ou s'il vit sous un dossier listé. `--others` ne liste que des
 * fichiers non suivis : un fichier SUIVI n'est jamais exclu, même s'il correspond à un motif d'ignorance.
 *
 * @param {string} [depuis] un répertoire du dépôt (défaut : le répertoire courant)
 * @returns {(chemin: string) => boolean}
 */
export function ignoresParGit(depuis = process.cwd()) {
  const { fichiers, dossiers } = entreesIgnorees(depuis);
  const ignores = new Set([...fichiers, ...dossiers]);
  // Le chemin, puis chacun de ses ancêtres : une recherche par niveau, et non une comparaison à chacun des milliers
  // de dossiers ignorés (5 456 sur ce dépôt) — un balayage de `src/` appelle ce prédicat des milliers de fois.
  return (chemin) => {
    for (let courant = resolve(chemin); ; courant = dirname(courant)) {
      if (ignores.has(courant)) return true;
      if (dirname(courant) === courant) return false;
    }
  };
}

/**
 * Les fichiers et dossiers ignorés du dépôt qui contient `depuis`, en chemins absolus (dossiers sans séparateur final).
 * Hors d'un dépôt, ou si git échoue : aucun.
 *
 * @param {string} depuis
 * @returns {{ fichiers: Set<string>, dossiers: string[] }}
 */
function entreesIgnorees(depuis) {
  /** @type {Set<string>} */
  const fichiers = new Set();
  /** @type {string[]} */
  const dossiers = [];
  const options = /** @type {const} */ ({ encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 });
  /** @type {string} */
  let racine;
  /** @type {string} */
  let sortie;
  try {
    // `--show-cdup` et non `--show-toplevel` : ce dernier rend le chemin RÉEL (`/private/var/…` sous macOS) quand
    // l'appelant écrit `/var/…` ; le chemin relatif garde l'orthographe de l'appelant.
    const remonter = execFileSync('git', ['rev-parse', '--show-cdup'], { ...options, cwd: depuis }).trim();
    racine = resolve(depuis, remonter);
    sortie = execFileSync(
      'git',
      ['ls-files', '--others', '--ignored', '--exclude-standard', '--directory', '-z'],
      { ...options, cwd: racine },
    );
  } catch {
    return { fichiers, dossiers };
  }
  // `--directory` liste AUSSI un dossier non suivi qui ne fait que CONTENIR un ignoré (`src/app/` autour d'un
  // `src/app/[locale]/(public)/brouillons/` exclu) : le prendre pour ignoré exclurait du travail en cours. Git ne
  // descend jamais dans un dossier vraiment ignoré : un dossier listé qui a une autre entrée listée SOUS lui n'est
  // qu'un contenant, et il est écarté (`git check-ignore` dit la même chose, en 0,8 s sur ce dépôt).
  const entrees = sortie.split('\0').filter(Boolean).sort();
  const ignorees = entrees.filter((entree, k) => !(entree.endsWith('/') && entrees[k + 1]?.startsWith(entree)));
  for (const entree of ignorees) {
    if (!entree) continue;
    if (entree.endsWith('/')) dossiers.push(resolve(racine, entree));
    else fichiers.add(resolve(racine, entree));
  }
  return { fichiers, dossiers };
}

/**
 * Les mêmes entrées, en motifs d'ignorance RELATIFS à `base` (`dossier/**`, `fichier`) — pour un outil qui prend des
 * motifs et non un prédicat, comme la configuration d'ESLint. Ce qui vit hors de `base` est écarté.
 *
 * @param {string} base le répertoire auquel les motifs sont relatifs (celui de la configuration)
 * @returns {string[]}
 */
export function motifsIgnoresParGit(base) {
  const absolue = resolve(base);
  const lus = entreesIgnorees(absolue);
  // Un chemin de l'App Router porte des métacaractères de glob — `[locale]` serait une classe de caractères : chaque
  // segment est échappé pour être lu à la lettre.
  /** @param {string} cheminRelatif */
  const motif = (cheminRelatif) => cheminRelatif.split(sep).map((s) => s.replace(/[[\]{}()*?!+@\\]/g, '\\$&')).join('/');
  /** @type {string[]} */
  const motifs = [];
  for (const dossier of lus.dossiers) {
    if (dossier.startsWith(absolue + sep)) motifs.push(`${motif(relative(absolue, dossier))}/**`);
  }
  for (const fichier of lus.fichiers) {
    if (fichier.startsWith(absolue + sep)) motifs.push(motif(relative(absolue, fichier)));
  }
  return motifs.sort();
}

/** Le prédicat du dépôt courant, calculé au premier appel. */
/** @type {((chemin: string) => boolean) | undefined} */
let duDepot;

/**
 * `true` si git ignore `chemin` dans le dépôt du répertoire courant.
 *
 * @param {string} chemin
 * @returns {boolean}
 */
export function estIgnoreParGit(chemin) {
  duDepot ??= ignoresParGit();
  return duDepot(chemin);
}
