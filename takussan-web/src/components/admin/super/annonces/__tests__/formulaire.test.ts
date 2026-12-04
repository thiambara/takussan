import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Announcement } from '@/types/super-admin';

import { DUREE_PROPOSEE_MS, dupliquer, emptyForm, isoToLocalInput, segmentDe, toForm, toPayload } from '../formulaire';

/**
 * TCK-3055 — les dérivations PURES du composeur d'annonces : brouillon par défaut (AC1), fin proposée à 7 jours (AC2),
 * wolof vide jamais envoyé (AC3), le public réémis à l'identique (critères compris), « Dupliquer » sans dates (AC8).
 * Absorbe les dérivations de `AnnouncementsConsole.test.tsx` (heure locale sous un fuseau simulé).
 */

const MAINTENANT = new Date('2026-12-03T10:00:00.000Z');

const annonce: Announcement = {
  id: 7,
  title: { fr: 'Maintenance samedi', en: 'Maintenance on Saturday', wo: null },
  body: { fr: 'Coupure de 2 h', en: '2 h outage', wo: null },
  severity: 'warning',
  segment: { audiences: ['tenants'], roles: ['owner'], agency_ids: [12, 99], rollout_percentage: 50 },
  starts_at: '2026-12-01T08:00:00.000Z',
  ends_at: '2026-12-10T23:59:00.000Z',
  is_active: true,
  state: 'live',
  created_by: 1,
  created_at: null,
  updated_at: null,
};

afterEach(() => vi.restoreAllMocks());

describe('une annonce neuve', () => {
  it('AC1 — est un BROUILLON : `is_active` faux à l’envoi', () => {
    const form = emptyForm(MAINTENANT);
    expect(form.isActive).toBe(false);
    expect(toPayload({ ...form, titleFr: 'a', titleEn: 'b', bodyFr: 'c', bodyEn: 'd' }, MAINTENANT).is_active).toBe(false);
  });

  it('AC2 — début « dès la publication », fin proposée à début + 7 jours ; effacée, `ends_at: null`', () => {
    const form = emptyForm(MAINTENANT);
    expect(form.startsAt).toBe('');
    const corps = toPayload(form, MAINTENANT);
    expect(corps.starts_at).toBe(MAINTENANT.toISOString());
    expect(new Date(corps.ends_at!).getTime() - MAINTENANT.getTime()).toBe(DUREE_PROPOSEE_MS);
    expect(toPayload({ ...form, endsAt: '' }, MAINTENANT).ends_at).toBeNull();
  });

  it('AC3 — wolof vide : ni `title.wo` ni `body.wo` ; écrit, il part', () => {
    const corps = toPayload({ ...emptyForm(MAINTENANT), titleWo: '  ', bodyWo: '' }, MAINTENANT);
    expect(corps.title).not.toHaveProperty('wo');
    expect(corps.body).not.toHaveProperty('wo');
    const ecrit = toPayload({ ...emptyForm(MAINTENANT), titleWo: 'Xibaar', bodyWo: 'Ndaw' }, MAINTENANT);
    expect(ecrit.title.wo).toBe('Xibaar');
    expect(ecrit.body.wo).toBe('Ndaw');
  });

  it('rien de ciblé : `segment: {}` (jamais des listes vides) ; une part de 0 reste 0 %', () => {
    expect(segmentDe(emptyForm(MAINTENANT))).toEqual({});
    expect(segmentDe({ ...emptyForm(MAINTENANT), rollout: '0' })).toEqual({ rollout_percentage: 0 });
  });
});

describe('une annonce enregistrée', () => {
  it('le public est réémis À L’IDENTIQUE, critères et agences inconnues compris', () => {
    expect(segmentDe(toForm(annonce))).toEqual(annonce.segment);
  });

  it('AC8 — « Dupliquer » : le message et le public, en brouillon, sans dates', () => {
    const copie = dupliquer(annonce);
    expect(copie).toMatchObject({ titleFr: 'Maintenance samedi', severity: 'warning', isActive: false, startsAt: '', endsAt: '' });
    expect(segmentDe(copie)).toEqual(annonce.segment);
  });
});

describe('isoToLocalInput', () => {
  it('rend l’heure LOCALE dans le champ, pas l’UTC — éprouvé sous un fuseau simulé', () => {
    vi.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(-60);
    expect(isoToLocalInput('2026-08-01T08:00:00.000Z')).toBe('2026-08-01T09:00');
  });

  it('rend une chaîne vide sur une date absente ou illisible', () => {
    expect(isoToLocalInput(null)).toBe('');
    expect(isoToLocalInput('pas une date')).toBe('');
  });
});
