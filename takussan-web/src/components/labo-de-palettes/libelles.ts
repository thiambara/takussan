import type fr from '@/messages/fr.json';

/**
 * TCK-3094 — les libellés du labo de palettes, résolus par le SERVEUR (`libelles-serveur.ts`) et
 * passés en props.
 *
 * Pourquoi pas `useTranslations` : le labo est monté par le layout racine, et un espace lu par un
 * composant client de la racine entre dans le dictionnaire de la frontière `.` — servi à TOUTES les
 * pages, production comprise, où le labo n'existe pas (`scripts/check-i18n-namespaces.mjs`). Lus par
 * `getTranslations`, ils ne voyagent que dans le document des environnements où le labo est rendu.
 */
export type LibellesDuLabo = (typeof fr)['laboDePalettes'];

export type Traduire = (cle: string, valeurs?: Readonly<Record<string, string>>) => string;

/** Un `t()` minimal : chemin pointé, `{nom}` remplacé ; une clé introuvable se rend telle quelle. */
export function traducteur(libelles: LibellesDuLabo): Traduire {
  return (cle, valeurs) => {
    const trouve = cle.split('.').reduce<unknown>(
      (o, k) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined),
      libelles,
    );
    const texte = typeof trouve === 'string' ? trouve : cle;
    return valeurs ? texte.replace(/\{(\w+)\}/g, (brut, nom: string) => valeurs[nom] ?? brut) : texte;
  };
}
