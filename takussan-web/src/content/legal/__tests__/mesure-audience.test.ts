import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import * as privacy from '@/content/legal/privacy';

/**
 * TCK-3024 · AC3 (ADR-0141 § 6) — la politique nomme l'outil de mesure, dit qu'il ne pose aucun cookie, sa
 * finalité et sa durée ; et cette durée est celle que la purge du déploiement applique (un texte juridique
 * ne promet que ce que le code fait).
 */
describe('politique de confidentialité — la mesure d’audience (Umami)', () => {
  it('nomme Umami et dit l’absence de cookie, en français et en anglais', () => {
    expect(privacy.fr).toContain('**Umami**');
    expect(privacy.fr).toContain('**Il ne pose aucun cookie et n’écrit rien sur votre appareil.**');
    expect(privacy.en).toContain('**Umami**');
    expect(privacy.en).toContain('**It sets no cookie and writes nothing on your device.**');
  });

  it('dit ce qui n’est pas mesuré : l’espace connecté et les pages à lien personnel', () => {
    expect(privacy.fr).toContain('Rien n’est mesuré dans votre espace connecté, sur les pages de votre compte (réservations, favoris, comparateur, alertes de recherche, désinscriptions), ni sur les pages ouvertes par un lien personnel');
    expect(privacy.en).toContain('Nothing is measured in your signed-in space, on your account pages (bookings, favourites, comparison, search alerts, unsubscribes), or on pages opened through a personal link');
  });

  it('ne promet plus la seule absence de cookie « publicitaire » pour la mesure', () => {
    expect(privacy.fr).not.toContain('sans cookie de suivi publicitaire');
    expect(privacy.en).not.toContain('without advertising tracking cookies');
  });

  it('dit la finalité et la durée, et le cookie absent du § 8', () => {
    expect(privacy.fr).toContain('- **Mesure d’audience** : 13 mois, puis suppression automatique');
    expect(privacy.en).toContain('- **Audience measurement**: 13 months, then automatic deletion');
    expect(privacy.fr).toContain('La mesure d’audience (Umami, § 2.2) **n’ajoute aucun élément à cette liste**');
    expect(privacy.en).toContain('Audience measurement (Umami, § 2.2) **adds nothing to this list**');
  });

  it('la durée annoncée est celle de la purge de deploy/takussan/compose.umami.yml', () => {
    const compose = readFileSync(join(process.cwd(), '..', 'deploy', 'takussan', 'compose.umami.yml'), 'utf8');
    const duree = compose.match(/RETENTION_MOIS: \$\{UMAMI_RETENTION_MOIS:-(\d+)\}/)?.[1];
    expect(duree).toBe('13');
    expect(compose).toContain('SALT_ROTATION: day');
  });
});
