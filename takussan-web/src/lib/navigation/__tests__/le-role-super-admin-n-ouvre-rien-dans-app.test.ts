/**
 * ADR-0144 § 3 et § 4 (TCK-3091) — dans `/app`, le super-admin est un compte comme un autre : son rôle
 * n'ouvre aucun écran, aucun champ, aucun sélecteur d'agence, aucune donnée que son profil actif n'ouvre
 * pas. La vue de toutes les agences vit dans la console, et le rôle n'y garde que l'IDENTITÉ.
 *
 * Le recensement : aucun fichier de `src/app/(dashboard)` ni de `src/components` (hors de la console,
 * `src/components/admin/super`) ne teste le rôle — `isSuperAdmin(` ou le littéral `'super_admin'` — hors
 * de la liste blanche ci-dessous, chaque entrée motivée. Un appelant neuf rougit : qu'il passe par le
 * profil actif, ou qu'il dise ici en quoi c'est l'identité.
 *
 * Les commentaires sont retirés avant la recherche : un docblock qui raconte l'histoire du rôle n'ouvre rien.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

const RACINES = ['app/(dashboard)', 'components'];
const EXCLUS = ['components/admin/super/'];

/** Le chemin sous `src/` → pourquoi le test du rôle y est l'identité, et n'ouvre rien dans `/app`. */
const LISTE_BLANCHE: Readonly<Record<string, string>> = {
  'components/layout/AppSidebar.tsx':
    "l'entrée « Console plateforme » (TCK-610) : le chemin vers la console, rien de `/app`",
  'components/maintenance/AvisDeMaintenance.tsx':
    "pendant une fenêtre `down`, l'opérateur n'est ni renvoyé sur `/maintenance` ni recouvert : il doit pouvoir rejoindre la console",
  'components/billing/AdminAgencySubscriptionPanel.tsx':
    "monté par la fiche d'agence de la console seule ; teste le NIVEAU d'opérateur (`usePeutAgir`), pas le rôle de `/app`",
  'components/profile/ProfileHeader.tsx':
    'la clé de libellé `profile.roles.super_admin` (table exhaustive `Record<UserRole, …>`) : un nom affiché, aucune porte',
  'components/profile/ProfileAdminSection.tsx':
    'la même table de libellés ; le rôle affiché est `getPrimaryAgencyRole`, sans l’identité d’opérateur',
  'components/reporting/ReportingShell.tsx':
    'monté par les rapports de la console seule ; teste le NIVEAU d’opérateur pour la pastille, pas le rôle de `/app`',
};

const MOTIF = /\bisSuperAdmin\s*\(|['"`]super_admin['"`]/;

function sansCommentaires(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
}

function fichiers(dossier: string): string[] {
  return readdirSync(dossier).flatMap((nom) => {
    const chemin = join(dossier, nom);
    if (statSync(chemin).isDirectory()) return nom === '__tests__' ? [] : fichiers(chemin);
    return /\.tsx?$/.test(nom) && !/\.test\.tsx?$/.test(nom) ? [chemin] : [];
  });
}

function appelants(): string[] {
  return RACINES.flatMap((racine) => fichiers(join(SRC, racine)))
    .map((chemin) => relative(SRC, chemin).split(sep).join('/'))
    .filter((chemin) => !EXCLUS.some((exclu) => chemin.startsWith(exclu)))
    .filter((chemin) => MOTIF.test(sansCommentaires(readFileSync(join(SRC, chemin), 'utf8'))))
    .sort();
}

describe('le rôle super_admin n’ouvre rien dans /app (ADR-0144)', () => {
  it('aucun fichier de /app ne teste le rôle hors de la liste blanche de l’identité', () => {
    expect(appelants().filter((chemin) => !(chemin in LISTE_BLANCHE))).toEqual([]);
  });

  it('chaque entrée de la liste blanche teste encore le rôle : une entrée morte se retire', () => {
    expect(Object.keys(LISTE_BLANCHE).filter((chemin) => !appelants().includes(chemin))).toEqual([]);
  });

  it('le recensement voit un appel au rôle et ignore un commentaire', () => {
    expect(MOTIF.test(sansCommentaires("if (isSuperAdmin(user.roles)) return 'tout';"))).toBe(true);
    expect(MOTIF.test(sansCommentaires("const x = roles.includes('super_admin');"))).toBe(true);
    expect(MOTIF.test(sansCommentaires('/** le super-admin : isSuperAdmin(roles) */\n// roles.includes("super_admin")'))).toBe(false);
  });
});
