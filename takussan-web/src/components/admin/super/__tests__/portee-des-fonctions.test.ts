import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';

import fr from '@/messages/fr.json';

import { estServi, phraseDeLaPortee, porteeDeLaFonction, type MotsDeLaPortee } from '../portee-des-fonctions';

/**
 * TCK-3075 (AC4) — la phrase « Ouverte à » dit ce que l'API fait. `takussan-api/tests/fixtures/portee-des-fonctions.json`
 * est lu ici et par `FeatureFlagIndexTest` (contre `FeatureFlagEvaluator::evaluate()`) : chaque compte du fichier est
 * servi, ou non, par la portée que la console écrit — lue segment par segment, en « ou ».
 */

interface Compte {
  readonly nom: string;
  readonly roles: string[];
  readonly agences_du_compte: string[];
  readonly dans_le_seau: boolean;
  readonly servi: boolean;
}
interface Cas {
  readonly nom: string;
  readonly enabled: boolean;
  readonly segments: { roles: string[]; agences: string[]; rollout_percentage: number };
  readonly comptes: Compte[];
}

const FIXTURE: { cas: Cas[] } = JSON.parse(
  readFileSync(join(process.cwd(), '..', 'takussan-api', 'tests', 'fixtures', 'portee-des-fonctions.json'), 'utf8'),
);
const IDS: Record<string, number> = { A: 1, B: 2 };
const NOMS: Record<number, string> = { 1: 'Dakar Immo', 2: 'Thiès Properties' };

const t = createTranslator({ locale: 'fr', messages: fr, namespace: 'superAdmin.featureFlags' });
const MOTS: MotsDeLaPortee = {
  personne: t('portee.personne'),
  tous: t('portee.tous'),
  groupeDuRole: (role) => t(`roles.${role}.groupe` as 'roles.agent.groupe'),
  comptesDe: (agences) => t('portee.comptesDe', { agences }),
  agenceSansNom: (id) => t('portee.agenceSansNom', { id }),
  part: (part, seule) => (seule ? t('portee.part', { part }) : t('portee.partAutres', { part })),
  locale: 'fr',
};

const porteeDuCas = (cas: Cas) =>
  porteeDeLaFonction({
    enabled: cas.enabled,
    segments: {
      roles: cas.segments.roles,
      agency_ids: cas.segments.agences.map((a) => IDS[a]),
      rollout_percentage: cas.segments.rollout_percentage,
      agencies: cas.segments.agences.map((a) => ({ id: IDS[a], name: NOMS[IDS[a]] })),
    },
  });

describe('la portée partagée avec evaluate()', () => {
  for (const cas of FIXTURE.cas) {
    it(cas.nom, () => {
      const portee = porteeDuCas(cas);
      for (const compte of cas.comptes) {
        const juge = {
          roles: compte.roles,
          agences: compte.agences_du_compte.map((a) => IDS[a]),
          seau: compte.dans_le_seau ? 0 : 99,
        };
        expect(estServi(portee, juge), compte.nom).toBe(compte.servi);
      }
    });
  }
});

describe('AC4 — la phrase nomme chaque segment séparément', () => {
  const ac4 = FIXTURE.cas[0];

  it('« Les agents · Les comptes de Dakar Immo · 30 % des autres comptes », jamais « 30 % des agents »', () => {
    const phrase = phraseDeLaPortee(porteeDuCas(ac4), MOTS);
    expect(phrase).toBe('Les agents · Les comptes de Dakar Immo · 30 % des autres comptes');
    expect(phrase).not.toContain('30 % des agents');
  });

  it('personne, tout le monde, deux rôles, une part seule', () => {
    expect(phraseDeLaPortee(porteeDeLaFonction({ enabled: false, segments: { roles: ['agent'] } }), MOTS)).toBe('Personne');
    expect(phraseDeLaPortee(porteeDeLaFonction({ enabled: true, segments: { roles: [], agency_ids: [], rollout_percentage: 0 } }), MOTS)).toBe('Tout le monde');
    expect(phraseDeLaPortee(porteeDeLaFonction({ enabled: true, segments: { roles: ['agency_admin', 'agent'] } }), MOTS)).toBe(
      'Les administrateurs d’agence et les agents',
    );
    expect(phraseDeLaPortee(porteeDeLaFonction({ enabled: true, segments: { rollout_percentage: 30 } }), MOTS)).toBe('30 % des comptes');
    expect(phraseDeLaPortee(porteeDeLaFonction({ enabled: true, segments: { agency_ids: [9] } }), MOTS)).toBe('Les comptes de l’agence n° 9');
  });

  it('une fonction lue sans compte : ciblée, elle n’est ouverte à personne ; sans segment, à tout le monde', () => {
    expect(porteeDeLaFonction({ enabled: true, globalOnly: true, segments: { roles: ['agent'] } })).toEqual({ genre: 'personne' });
    expect(porteeDeLaFonction({ enabled: true, globalOnly: true, segments: {} })).toEqual({ genre: 'tous' });
  });
});
