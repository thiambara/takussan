/**
 * La configuration de la mesure d'audience — Umami auto-hébergé, sans cookie (TCK-3024,
 * ADR-0141 § 6). Lue par le SERVEUR, au rendu du layout public, sur le patron de
 * `COMPTES_SOCIAUX` (`src/lib/jsonld-site.ts`, TCK-3020).
 *
 * ⚠ **Des clés d'EXÉCUTION, jamais des `NEXT_PUBLIC_*`** : Next les inlinerait au build, et
 * `scripts/check-front-env-keys.mjs` refuse toute `NEXT_PUBLIC_*` (ADR-0069 § 3). Elles n'entrent
 * pas dans `ConfigPublique` : le layout public les passe en props à `MesureAudience`, qui les
 * écrit sur la balise du script. Ni l'une ni l'autre n'est un secret — l'identifiant du site part
 * en clair dans chaque page mesurée, comme dans celle de tout site qui emploie Umami.
 *
 * **Absentes, vides ou mal formées : aucun script** (développement, CI, préproduction tant que
 * l'action `docs/deploiement/actions/2026-11-28-instance-umami.md` n'est pas faite). Une valeur mal
 * formée est rejetée BRUYAMMENT au journal du serveur, jamais devinée, et ne fait pas tomber la page.
 */

export const VARIABLE_SCRIPT_UMAMI = 'UMAMI_SCRIPT_URL';
export const VARIABLE_SITE_UMAMI = 'UMAMI_WEBSITE_ID';

export type ConfigurationMesureAudience = {
  /** L'adresse du script du traqueur, `https://stats.takussan.com/script.js`. */
  readonly src: string;
  /** L'identifiant du site dans l'instance Umami (un UUID). */
  readonly siteId: string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BOUCLE_LOCALE = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * Une adresse de script admise : `https://` absolue, avec un hôte, un chemin en `.js`, sans
 * identifiants ni requête. `http://` n'est admis que vers la boucle locale (essai d'une instance
 * sur le poste).
 */
function estUneAdresseDeScript(valeur: string): boolean {
  let url: URL;
  try {
    url = new URL(valeur);
  } catch {
    return false;
  }
  const https = url.protocol === 'https:' && valeur.startsWith('https://');
  const locale = url.protocol === 'http:' && BOUCLE_LOCALE.has(url.hostname);
  if (!https && !locale) return false;
  if (url.hostname === '' || url.username !== '' || url.password !== '') return false;
  if (url.search !== '' || url.hash !== '') return false;
  return url.pathname.endsWith('.js');
}

type SourcesMesureAudience = {
  readonly scriptUrl: string | undefined;
  readonly siteId: string | undefined;
};

/** Analyse PURE — éprouvable sans toucher à `process.env`. Rend la configuration, ou le refus. */
export function analyserConfigurationMesureAudience(
  sources: SourcesMesureAudience,
): { readonly configuration: ConfigurationMesureAudience | null; readonly refus: string | null } {
  const src = sources.scriptUrl?.trim() ?? '';
  const siteId = sources.siteId?.trim() ?? '';
  if (src === '' && siteId === '') return { configuration: null, refus: null };
  if (src === '' || siteId === '') {
    const absente = src === '' ? VARIABLE_SCRIPT_UMAMI : VARIABLE_SITE_UMAMI;
    return { configuration: null, refus: `${absente} absente alors que l'autre clé est posée` };
  }
  if (!estUneAdresseDeScript(src)) {
    return { configuration: null, refus: `${VARIABLE_SCRIPT_UMAMI} refusée (attendu : une URL https:// vers un .js)` };
  }
  if (!UUID.test(siteId)) {
    return { configuration: null, refus: `${VARIABLE_SITE_UMAMI} refusée (attendu : un UUID)` };
  }
  return { configuration: { src, siteId: siteId.toLowerCase() }, refus: null };
}

/**
 * La configuration, lue À L'APPEL (une fonction, jamais une constante de module : elle figerait la
 * valeur de la machine de build). `null` = aucun script.
 */
export function configurationMesureAudience(
  sources: SourcesMesureAudience = {
    scriptUrl: process.env.UMAMI_SCRIPT_URL,
    siteId: process.env.UMAMI_WEBSITE_ID,
  },
): ConfigurationMesureAudience | null {
  const { configuration, refus } = analyserConfigurationMesureAudience(sources);
  if (refus) console.error(`[mesure-audience] ${refus} — aucun script de mesure servi.`);
  return configuration;
}
