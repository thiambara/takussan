import { origineSite } from '@/lib/config-publique';

/**
 * Les OUTILS DE PRÉPRODUCTION — le labo de palettes d'abord (TCK-3094) — ne se montrent qu'en local
 * et sur la préproduction. Jamais en production.
 *
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 * POURQUOI UNE LISTE BLANCHE D'HÔTES, ET NI CLÉ D'ENVIRONNEMENT NI `NEXT_PUBLIC_*`
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 *
 * L'image est UNE par commit (ADR-0069 § 3) : la même sert la préproduction et servira la production.
 * Une `NEXT_PUBLIC_*` serait inlinée au build, donc identique partout ; une clé d'exécution de plus
 * exigerait une action dans Dokploy et un élargissement de `scripts/check-front-env-keys.mjs`. Ce qui
 * distingue déjà les deux environnements, c'est `SITE_URL`, que le conteneur exige — lu ici par
 * `origineSite()`, son seul lecteur.
 *
 * La porte est FERMÉE PAR DÉFAUT : seuls un hôte de la liste ou `next dev` l'ouvrent. Sans `SITE_URL`,
 * `origineSite()` rend l'origine de PRODUCTION — c'est donc `NODE_ENV` qui ouvre `next dev`, jamais
 * l'absence de configuration. L'hôte se compare EXACTEMENT : `preview.takussan.com.exemple.test`
 * n'ouvre rien.
 *
 * `localhost` et `127.0.0.1` couvrent l'image lancée en local (`deploy/takussan/smoke-web.sh`), qui
 * tourne en `NODE_ENV=production`.
 */
export const HOTES_DE_PREPRODUCTION: readonly string[] = ['preview.takussan.com', 'localhost', '127.0.0.1'];

export interface SourcesOutilsDePreproduction {
  readonly nodeEnv: string | undefined;
  readonly origine: string;
}

export function resoudreOutilsDePreproduction({ nodeEnv, origine }: SourcesOutilsDePreproduction): boolean {
  if (nodeEnv === 'development') return true;
  try {
    return HOTES_DE_PREPRODUCTION.includes(new URL(origine).hostname);
  } catch {
    return false;
  }
}

/** Serveur seulement : lit l'environnement à l'appel. */
export function outilsDePreproductionVisibles(): boolean {
  return resoudreOutilsDePreproduction({ nodeEnv: process.env.NODE_ENV, origine: origineSite() });
}
