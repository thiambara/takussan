/**
 * TCK-1270 (P146.05) — le journal des webhooks d'une intégration traduit le statut de chaque ligne
 * par le dictionnaire existant (`superAdmin.payments.journal.statuses`), et ne rend la valeur brute
 * que pour un statut inconnu. L'API ne pose que quatre valeurs (`IntegrationWebhookLog.php`).
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// TCK-3076 — le statut traduit des notifications reçues d'une intégration est éprouvé par
// `super-admin/integrations/__tests__/page.test.tsx` (le journal vit dans le panneau).

describe('AgencyUpgradeRequestStatus — une seule déclaration (TCK-1270, P146.05)', () => {
  it('le type n’est déclaré qu’une fois dans `src`', () => {
    const racine = resolve(__dirname, '../../../..');
    const declarations: string[] = [];
    const parcourir = (dossier: string) => {
      for (const nom of readdirSync(dossier)) {
        const chemin = join(dossier, nom);
        if (statSync(chemin).isDirectory()) {
          if (nom !== '__tests__' && nom !== 'node_modules') parcourir(chemin);
        } else if (/\.tsx?$/.test(nom) && /export type AgencyUpgradeRequestStatus\s*=/.test(readFileSync(chemin, 'utf8'))) {
          declarations.push(chemin.slice(racine.length + 1));
        }
      }
    };
    parcourir(racine);
    expect(declarations).toEqual(['types/agency-upgrade.ts']);
  });
});
