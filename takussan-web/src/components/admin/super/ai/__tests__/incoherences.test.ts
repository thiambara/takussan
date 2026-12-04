import { describe, expect, it } from 'vitest';

import type { AiProvider, AiRoleRow, AiUsageRow } from '@/types/super-admin';

import { chaineSansFournisseurPret, domaineDe, rolesEnIncoherence, usagesEnIncoherence, usagesParDomaine } from '../incoherences';

/** TCK-3078 — la fonction pure de l'incohérence « usage actif sur un fournisseur sans clé » (AC1), et les domaines. */

const PRET: AiProvider = { key: 'anthropic', legal_name: 'Anthropic', key_present: true, selectable: true, reason: null, host: null, models: ['modele-a'] };
const SANS_CLE: AiProvider = { key: 'voyage', legal_name: 'Voyage AI', key_present: false, selectable: false, reason: 'key_missing', host: null, models: ['modele-v'] };
const FOURNISSEURS = [PRET, SANS_CLE];

const usage = (key: string, chain: AiUsageRow['chain'], extra: Partial<AiUsageRow> = {}): AiUsageRow => ({
  key, role: 'embedding', prompt_version: 1, max_data_class: 'publique', authority: 'x', enabled: true, forced: null,
  daily_budget_usd: '1.5', default_daily_budget_usd: '1.5', spent_today_usd: '0', chain, ...extra,
});
const voyage = { provider: 'voyage', model: 'modele-v', max_tokens: null };
const anthropic = { provider: 'anthropic', model: 'modele-a', max_tokens: null };

describe('usagesEnIncoherence (AC1)', () => {
  it('jeu de l’audit : radar.embedding actif sur Voyage AI sans clé — nommé par son rôle et son fournisseur', () => {
    const [i, ...reste] = usagesEnIncoherence([usage('radar.embedding', [voyage])], FOURNISSEURS);
    expect(reste).toEqual([]);
    expect(i.usage.key).toBe('radar.embedding');
    expect(i.role).toBe('embedding');
    expect(i.fournisseur).toBe('Voyage AI');
  });

  it('clé posée (« Prêt ») → aucune incohérence', () => {
    expect(usagesEnIncoherence([usage('radar.embedding', [voyage])], [PRET, { ...SANS_CLE, key_present: true, selectable: true, reason: null }])).toEqual([]);
  });

  it('un maillon de repli « Prêt » suffit : pas d’incohérence', () => {
    expect(usagesEnIncoherence([usage('radar.embedding', [voyage, anthropic])], FOURNISSEURS)).toEqual([]);
  });

  it('un usage coupé n’est pas en incohérence (il ne tourne pas)', () => {
    expect(usagesEnIncoherence([usage('radar.embedding', [voyage], { enabled: false })], FOURNISSEURS)).toEqual([]);
  });

  it('une chaîne vide n’en est pas une (« Aucun modèle », pas un fournisseur sans clé)', () => {
    expect(chaineSansFournisseurPret([], FOURNISSEURS)).toBe(false);
    expect(usagesEnIncoherence([usage('fil.transcription', [])], FOURNISSEURS)).toEqual([]);
  });

  it('un fournisseur qui n’est plus déclaré n’est pas « Prêt » ; il est nommé par sa clé', () => {
    const [i] = usagesEnIncoherence([usage('radar.embedding', [{ provider: 'disparu', model: 'm', max_tokens: null }])], FOURNISSEURS);
    expect(i.fournisseur).toBe('disparu');
  });

  it('un forçage sur un fournisseur sans clé : la chaîne de l’usage (le seul modèle forcé) fait foi', () => {
    const force = usage('radar.extraction', [voyage], { role: 'extraction', forced: voyage });
    expect(usagesEnIncoherence([force], FOURNISSEURS).map((x) => x.usage.key)).toEqual(['radar.extraction']);
  });
});

describe('rolesEnIncoherence', () => {
  const role = (r: AiRoleRow['role'], chain: AiRoleRow['chain']): AiRoleRow => ({ role: r, source: 'config', chain, updated_at: null });

  it('le rôle dont la chaîne n’a aucun fournisseur prêt et qu’un usage actif emprunte', () => {
    const roles = [role('embedding', [voyage]), role('extraction', [anthropic])];
    expect([...rolesEnIncoherence(roles, [usage('radar.embedding', [voyage])], FOURNISSEURS)]).toEqual(['embedding']);
  });

  it('personne ne l’emprunte (coupé, ou forcé ailleurs) : pas de ligne en warning', () => {
    const roles = [role('embedding', [voyage])];
    expect([...rolesEnIncoherence(roles, [usage('radar.embedding', [voyage], { enabled: false })], FOURNISSEURS)]).toEqual([]);
    expect([...rolesEnIncoherence(roles, [usage('radar.embedding', [anthropic], { forced: anthropic })], FOURNISSEURS)]).toEqual([]);
  });
});

describe('domaines', () => {
  it('par le préfixe de la clé ; un préfixe inconnu va dans « autres »', () => {
    expect(domaineDe('radar.extraction')).toBe('radar');
    expect(domaineDe('fil.resume')).toBe('fil');
    expect(domaineDe('places.texte')).toBe('places');
    expect(domaineDe('essai.extraction')).toBe('autres');
  });

  it('groupés dans l’ordre fixe des domaines, sans domaine vide', () => {
    const groupes = usagesParDomaine([usage('socle.test_connexion', []), usage('radar.extraction', []), usage('essai.x', []), usage('radar.cibles', [])]);
    expect(groupes.map((g) => [g.domaine, g.usages.map((u) => u.key)])).toEqual([
      ['radar', ['radar.extraction', 'radar.cibles']],
      ['socle', ['socle.test_connexion']],
      ['autres', ['essai.x']],
    ]);
  });
});
