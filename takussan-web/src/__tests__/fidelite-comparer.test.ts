// @vitest-environment jsdom
/**
 * TCK-2684 — la logique de comparaison de l'outil de fidélité (`scripts/fidelite/comparer.mjs`),
 * éprouvée sur fixtures JSON, sans Chrome : la CI n'a ni l'application servie ni la base de démo.
 *
 * Fixtures : deux relevés RÉELS de la maquette `app-notifications/a/1` (« Historique »), téléphone,
 * pris par l'outil le 2026-11-11 — l'un tel quel, l'autre après les six perturbations de l'essai E2
 * (annexe D, § 4.2 ; `scripts/fidelite/fixtures/perturber-e2.txt`, chacune vérifiée avant → après).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { choisir, comparerReleves, egalCouleur, ecartsDe, extraireLibelles, motifsDeDisposition, motifsDeRejet, rapportMarkdown, TOLERANCES } from '../../scripts/fidelite/comparer.mjs';

const ICI = join(__dirname, '../../scripts/fidelite');
const lire = (f: string) => JSON.parse(readFileSync(join(ICI, f), 'utf8'));
const maquette = lire('fixtures/notifications-a-1-telephone.json');
const perturbe = lire('fixtures/notifications-a-1-telephone-perturbe.json');
const fiche = lire('fixtures/roles-sensibilite.json');
const coque = lire('roles-coque.json');
const libelles = extraireLibelles(JSON.parse(readFileSync(join(__dirname, '../messages/fr.json'), 'utf8')));
/**
 * TCK-2738 — les deux fixtures sont des relevés de MAQUETTE, l'un tenant lieu de produit : leur barre
 * d'onglets ne porte pas `data-slot="barre-onglets"`, que le rôle commun vise côté produit. Le côté
 * produit de ce rôle reprend donc ici le sélecteur de la maquette ; le sélecteur réel est éprouvé
 * plus bas (« le rôle commun vise la barre d'onglets par son slot »).
 */
type Role = { nom: string; maquette: unknown; produit: unknown };
const rolesDeCoqueDesFixtures = (coque.roles as Role[]).map((r) =>
  r.nom === "coque · barre d'onglets" ? { ...r, produit: r.maquette } : r,
);
const roles = { ...fiche, roles: [...rolesDeCoqueDesFixtures, ...fiche.roles], zones: coque.zones };

type Ligne = { origine: string; nom: string; statut: string; ecarts: { propriete: string }[] };
const ecartsDuRapport = (lignes: Ligne[]) => lignes.filter((l) => l.statut === 'écart').flatMap((l) => l.ecarts.map((e) => `${l.nom} :: ${e.propriete}`));

/** Les six écarts injectés : l'élément (tel que le rapport le nomme) et la propriété. */
const SIX = [
  ["coque · barre d'onglets", 'hauteur'],
  ['ligne « Bien à valider » › texte 1', 'graisse'],
  ['intertitre de jour › texte 1', 'couleur'],
  ['Tout', 'marge gauche'],
  ['Confirmer', 'rayon'],
  ['Répondre', 'couleur de bordure'],
] as const;

/**
 * Les seuls éléments que les perturbations touchent (un écart ailleurs serait un faux positif).
 * « Cette semaine » est le texte de l'intertitre de jour : depuis TCK-2634 c'est un libellé de
 * `fr.json` (`notifications.jours.semaine`), donc une ancre automatique, et la couleur perturbée de
 * l'intertitre y est vue une seconde fois — le même élément, pas un intrus.
 */
const ELEMENTS_PERTURBES = ["coque · barre d'onglets", 'ligne « Bien à valider »', 'intertitre de jour', 'Cette semaine', 'Tout', 'Confirmer', 'Répondre'];

describe('fidélité — déterminisme', () => {
  it('un relevé comparé à lui-même rend 0 écart et 0 absent', () => {
    const r = comparerReleves(maquette, maquette, { roles, libelles });
    expect(r.compte.ecarts).toBe(0);
    expect(r.compte.absentsDuProduit + r.compte.absentsDeLaMaquette).toBe(0);
    expect(r.compte.conformes).toBeGreaterThan(40);
  });

  it('deux comparaisons des mêmes relevés rendent le même rapport, sans modifier les entrées', () => {
    const avant = JSON.stringify(maquette);
    const a = comparerReleves(maquette, perturbe, { roles, libelles });
    const b = comparerReleves(maquette, perturbe, { roles, libelles });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(rapportMarkdown(maquette, perturbe, a, null)).toBe(rapportMarkdown(maquette, perturbe, b, null));
    expect(JSON.stringify(maquette)).toBe(avant);
  });
});

describe('fidélité — sensibilité (E2 : six écarts injectés)', () => {
  const r = comparerReleves(maquette, perturbe, { roles, libelles });
  const ecarts = ecartsDuRapport(r.lignes);

  it.each(SIX)('rapporte « %s » sur la propriété « %s »', (element, propriete) => {
    expect(ecarts.some((e) => e.startsWith(element) && e.endsWith(`:: ${propriete}`))).toBe(true);
  });

  it('aucun écart hors des six éléments perturbés, aucun absent', () => {
    const intrus = ecarts.filter((e) => !ELEMENTS_PERTURBES.some((el) => e.startsWith(el)));
    expect(intrus).toEqual([]);
    expect(r.compte.absentsDuProduit + r.compte.absentsDeLaMaquette).toBe(0);
  });
});

describe('fidélité — tolérances (annexe D, § 6.3)', () => {
  const boite = maquette.noeuds.find((n: { type: string; cle: string }) => n.type === 'boite' && n.cle === 'Confirmer');
  const texte = maquette.noeuds.find((n: { type: string; cle: string }) => n.type === 'texte' && n.cle === 'Tout');
  const icone = maquette.noeuds.find((n: { type: string }) => n.type === 'icone');
  const avec = <T extends { r: object }>(n: T, patch: object) => ({ ...n, ...patch });

  it('dimension : ±1 px passe, 2 px rapporte', () => {
    expect(ecartsDe(boite, avec(boite, { r: { ...boite.r, h: boite.r.h + 1 } }))).toEqual([]);
    expect(ecartsDe(boite, avec(boite, { r: { ...boite.r, h: boite.r.h + 2 } })).map((e) => e.propriete)).toEqual(['hauteur']);
  });

  it('position : ±2 px passe, 3 px rapporte', () => {
    expect(ecartsDe(boite, avec(boite, { r: { ...boite.r, y: boite.r.y + 2 } }))).toEqual([]);
    expect(ecartsDe(boite, avec(boite, { r: { ...boite.r, y: boite.r.y + 3 } })).map((e) => e.propriete)).toEqual(['y']);
  });

  it('marge : ±1 px passe, 2 px rapporte', () => {
    const m = [...boite.marges];
    m[3] += 1;
    expect(ecartsDe(boite, avec(boite, { marges: m }))).toEqual([]);
    m[3] += 1;
    expect(ecartsDe(boite, avec(boite, { marges: m })).map((e) => e.propriete)).toEqual(['marge gauche']);
  });

  it('couleur : ±3/255 par canal passe, 4 rapporte ; alpha ±0,02', () => {
    expect(egalCouleur([10, 10, 10, 1], [13, 7, 10, 1])).toBe(true);
    expect(egalCouleur([10, 10, 10, 1], [14, 10, 10, 1])).toBe(false);
    expect(egalCouleur([10, 10, 10, 0.5], [10, 10, 10, 0.52])).toBe(true);
    expect(egalCouleur([10, 10, 10, 0.5], [10, 10, 10, 0.53])).toBe(false);
    expect(egalCouleur(null, [10, 10, 10, 1])).toBe(false);
  });

  it('police, taille, graisse, casse : exactes', () => {
    expect(ecartsDe(texte, avec(texte, { taille: texte.taille + 0.5 })).map((e) => e.propriete)).toEqual(['taille de police']);
    expect(ecartsDe(texte, avec(texte, { police: 'Arial' })).map((e) => e.propriete)).toEqual(['police']);
    expect(ecartsDe(texte, avec(texte, { casse: 'uppercase' })).map((e) => e.propriete)).toEqual(['casse']);
  });

  it('rayon, bordure, ombre : exacts', () => {
    expect(ecartsDe(boite, avec(boite, { rayon: boite.rayon.map((x: number) => x + 0.5) })).map((e) => e.propriete)).toEqual(['rayon']);
    expect(ecartsDe(boite, avec(boite, { bords: [2, 2, 2, 2] })).map((e) => e.propriete)).toContain('bordure');
    expect(ecartsDe(boite, avec(boite, { ombre: 'rgba(0, 0, 0, 0.1) 0px 1px 2px 0px' })).map((e) => e.propriete)).toEqual(['ombre']);
  });

  it('icône : taille et trait exacts', () => {
    expect(ecartsDe(icone, avec(icone, { r: { ...icone.r, w: icone.r.w + 1 } })).map((e) => e.propriete)).toEqual(['largeur']);
    expect(ecartsDe(icone, avec(icone, { trait: '2.5' })).map((e) => e.propriete)).toEqual(['trait']);
  });

  it('TCK-2685 — le trait calculé (« 1.5px ») et l’attribut gelé (« 1.5 ») sont le même trait ; 1.5 ≠ 1.75', () => {
    expect(ecartsDe(avec(icone, { trait: '1.5' }), avec(icone, { trait: '1.5px' }))).toEqual([]);
    expect(ecartsDe(avec(icone, { trait: '1.75' }), avec(icone, { trait: '1.5px' })).map((e) => e.propriete)).toEqual(['trait']);
  });

  it('les tolérances par défaut sont celles d’ADR-0106 § 5', () => {
    expect(TOLERANCES).toMatchObject({ position: 2, taille: 1, marge: 1, couleur: 3, alpha: 0.02, zone: 0.5 });
  });
});

describe('fidélité — échec bruyant', () => {
  const attendu = { W: 390, H: 844, rem: [16], spacingPx: 4 };
  const bon = { rem: 16, spacingPx: 4, polices: 'loaded', largeur: 390, hauteur: 844, echelle: 1, noeuds: 80 };

  it('un relevé conforme ne porte aucun motif', () => {
    expect(motifsDeRejet(bon, attendu)).toEqual([]);
  });

  it.each([
    ['échelle < 1', { echelle: 0.73 }],
    ['largeur', { largeur: 1438 }],
    ['rem', { rem: 14.4 }],
    ['densité', { spacingPx: 3.6 }],
    ['polices', { polices: 'loading' }],
    ['relevé vide', { noeuds: 0 }],
    ['404', { statut: 404 }],
  ])('refuse : %s', (_, patch) => {
    expect(motifsDeRejet({ ...bon, ...patch }, attendu)).toHaveLength(1);
  });

  it('refuse une redirection et un écran que la visionneuse a résolu ailleurs', () => {
    expect(motifsDeRejet({ ...bon, chemin: '/auth/login' }, { ...attendu, chemin: '/app/notifications' })).toHaveLength(1);
    expect(motifsDeRejet({ ...bon, ecranObtenu: 'app-accueil/a/0' }, { ...attendu, ecran: 'app-inconnue/a/0' })).toHaveLength(1);
  });

  it('le bureau accepte rem 14,4 (avant TCK-2692) ou 16 (après), toujours à densité ×0,9', () => {
    const bureau = { W: 1440, H: 900, rem: [14.4, 16], spacingPx: 3.6 };
    const b = { ...bon, largeur: 1440, hauteur: 900 };
    expect(motifsDeRejet({ ...b, rem: 14.4, spacingPx: 3.6 }, bureau)).toEqual([]);
    expect(motifsDeRejet({ ...b, rem: 16, spacingPx: 3.6 }, bureau)).toEqual([]);
    expect(motifsDeRejet({ ...b, rem: 16, spacingPx: 4 }, bureau)).toHaveLength(1);
  });

  it('refuse deux relevés d’appareils différents', () => {
    expect(() => comparerReleves(maquette, { ...maquette, appareil: 'bureau-1440', W: 1440, H: 900 })).toThrow(/incomparables/);
  });

  it('refuse la disposition d’un client là où l’écran est celui d’un locataire (AC8)', () => {
    const personas = lire('personas.json');
    const locataire = personas.dispositions.locataire;
    const client = personas.dispositions.client;
    expect(motifsDeDisposition(['/app', '/app/payments', '/app/maintenance', '/app/messages'], locataire, 'locataire')).toEqual([]);
    expect(motifsDeDisposition(['/app', '/app/favorites', '/app/visits', '/app/messages'], locataire, 'locataire').length).toBeGreaterThan(0);
    expect(motifsDeDisposition(['/app', '/app/favorites', '/app/visits', '/app/messages'], client, 'client')).toEqual([]);
    expect(motifsDeDisposition(['/app', '/app/payments', '/app/maintenance', '/app/messages'], client, 'client').length).toBeGreaterThan(0);
  });
});

describe('fidélité — le rôle commun vise la barre d’onglets par son slot (TCK-2738)', () => {
  /**
   * L'accueil admin au téléphone, réduit à ce qui comptait : la carte « Impayés » (171×128), qui
   * défile SOUS la barre fixe, contient elle aussi « Menu » dans sa clé de texte — et c'est la plus
   * petite boîte d'au moins 56 px qui le contient. `boiteDe: "Menu"` la retenait, pas la barre.
   */
  const texte = (id: number, cle: string, r: { x: number; y: number; w: number; h: number }) => ({ id, type: 'texte', cle, r });
  const boite = (id: number, cle: string, r: { x: number; y: number; w: number; h: number }, slot: string | null = null) => ({ id, type: 'boite', cle, r, slot, fid: null, tag: 'div' });
  const noeuds = [
    boite(0, 'page', { x: 0, y: 0, w: 390, h: 844 }),
    boite(1, 'Impayés Menu', { x: 16, y: 700, w: 171, h: 128 }),
    texte(2, 'Menu', { x: 40, y: 760, w: 40, h: 20 }),
    boite(3, 'Accueil Argent Biens Messages Menu', { x: 0, y: 780, w: 390, h: 64 }, 'barre-onglets'),
    texte(4, 'Menu', { x: 330, y: 800, w: 40, h: 20 }),
  ];
  const role = (coque.roles as Role[]).find((r) => r.nom === "coque · barre d'onglets")!;

  it('côté produit, la barre (`data-slot="barre-onglets"`, 64 px en bas du viewport), pas la carte « Impayés »', () => {
    const n = choisir(noeuds, role.produit) as { id: number; r: { y: number; h: number } } | null;
    expect(n?.id).toBe(3);
    expect(n!.r.y + n!.r.h).toBe(844);
  });

  it('témoin : l’ancien sélecteur `boiteDe: "Menu"` retient bien la carte', () => {
    expect((choisir(noeuds, { boiteDe: 'Menu', min: 56 }) as { id: number }).id).toBe(1);
  });
});

describe('fidélité — la barre latérale du bureau est la colonne, pas le cadre (TCK-2828)', () => {
  /**
   * L'accueil admin à 1280 (relevé réel du 2026-11-13), réduit à ses quatre boîtes pleine hauteur,
   * dans l'ordre du relevé : le cadre (`body` côté produit, `div` côté maquette) passe le premier,
   * puis la colonne `aside` (272) et le `main` (1008). La zone `{ y: 0, h: 900, wMin: 200 }` seule
   * retenait le cadre : les écarts « barre latérale » mesuraient le 1280×900 entier.
   */
  const boite = (id: number, tag: string, r: { x: number; y: number; w: number; h: number }) => ({ id, type: 'boite', cle: tag, r, slot: null, fid: null, tag });
  const noeuds = [
    boite(0, 'body', { x: 0, y: 0, w: 1280, h: 900 }),
    boite(1, 'div', { x: 0, y: 0, w: 1280, h: 900 }),
    boite(2, 'aside', { x: 0, y: 0, w: 272, h: 900 }),
    boite(3, 'main', { x: 272, y: 0, w: 1008, h: 900 }),
  ];
  const role = (coque.roles as Role[]).find((r) => r.nom === 'coque · barre latérale')!;

  it.each(['maquette', 'produit'] as const)('côté %s, la colonne (272 de large), pas le cadre 1280', (cote) => {
    const n = choisir(noeuds, role[cote]) as { id: number; r: { w: number } } | null;
    expect(n?.id).toBe(2);
    expect(n!.r.w).toBe(272);
  });

  it('témoin : sans borne de largeur, la zone retient le cadre', () => {
    expect((choisir(noeuds, { zone: { y: 0, h: 900, tol: 40, wMin: 200 } }) as { id: number }).id).toBe(0);
  });

  it('`wMax` écarte toute boîte plus large', () => {
    expect(choisir(noeuds, { zone: { y: 0, h: 900, tol: 40, wMin: 200, wMax: 271 } })).toBeNull();
  });
});

describe('fidélité — la colonne de la console : donnée hors compte, contenu apparié par ligne (clôture, 2026-12-04)', () => {
  /**
   * La colonne de la console réduite à ce qui la faisait rougir : une pastille « 8 » présente dans la
   * maquette seule (un état de la base), le compte `sr-only` (1 × 1) que le produit pose à côté de sa
   * pastille, et le pied de l'opérateur (« MD » / « Mariama Diallo » contre « TS » / « Takussan … »).
   * L'appariement par ordre de lecture glissait d'un rang : « 8 » se comparait au compte `sr-only`.
   */
  type R = { x: number; y: number; w: number; h: number };
  const typo = { police: 'dmSansExt', taille: 13, graisse: 400, interligne: 19.5, espacement: 0, couleur: [76, 70, 65, 1], casse: 'none', chiffres: 'normal' };
  const texte = (id: number, cle: string, r: R, s = {}) => ({ id, type: 'texte', cle, tag: 'span', r, dans: [0], ...typo, ...s });
  const colonne = {
    id: 0,
    type: 'boite',
    cle: 'colonne',
    tag: 'aside',
    r: { x: 56, y: 4, w: 224, h: 896 },
    slot: 'colonne-de-la-console',
    fid: null,
    fond: [255, 255, 255, 1],
    bords: [0, 1, 0, 0],
    couleurBord: [235, 229, 213, 1],
    rayon: [0, 0, 0, 0],
    ombre: null,
    marges: [0, 0, 0, 0],
    ecart: 0,
  };
  const releve = (noeuds: unknown[]) => ({ appareil: 'bureau-1440', W: 1440, H: 900, rem: 14.4, densite: 0.9, noeuds });
  const pied = { taille: 12, graisse: 600, interligne: 18, couleur: [93, 110, 79, 1] };
  const maquette = releve([
    colonne,
    texte(1, 'Annonces', { x: 95, y: 200, w: 60, h: 19.5 }),
    texte(2, '8', { x: 246.6, y: 208.7, w: 18, h: 18 }, { taille: 11, graisse: 600 }),
    texte(3, 'MD', { x: 66.8, y: 854.5, w: 32, h: 32 }, pied),
    texte(4, 'Mariama Diallo', { x: 107.8, y: 850.6, w: 100, h: 16.3 }),
  ]);
  const produit = releve(
    [
      { ...colonne, id: 10 },
      texte(11, 'Annonces', { x: 95, y: 200, w: 60, h: 19.5 }),
      texte(12, '2023 en attente', { x: 248.6, y: 151.2, w: 1, h: 1 }),
      texte(13, 'TS', { x: 66.8, y: 854.5, w: 32, h: 32 }, pied),
      texte(14, 'Takussan SuperAdmin', { x: 107.8, y: 850.6, w: 137, h: 16.3 }),
    ].map((n) => ({ ...n, dans: [10] })),
  );
  const fiche = {
    roles: [{ appareil: 'desktop', nom: 'colonne', maquette: { slot: 'colonne-de-la-console' }, produit: { slot: 'colonne-de-la-console' } }],
    zones: [{ appareil: 'desktop', nom: 'colonne', role: 'colonne', sauf: [{ nom: 'nom de l’opérateur', x: 51, y: 845, w: 145, h: 20 }] }],
    alias: { Annonces: 'Radar' },
  };
  const res = comparerReleves(maquette, produit, { roles: fiche, libelles: new Set() });
  const ligne = (debut: string) => res.lignes.find((l: Ligne) => l.nom.startsWith(debut)) as Ligne;

  it('le pied s’apparie par sa ligne : initiales contre initiales, nom contre nom — conformes', () => {
    expect(ligne('colonne › texte 3').statut).toBe('conforme');
    expect(ligne('colonne › texte 4').statut).toBe('conforme');
  });

  it('la pastille présente d’un seul côté est « absente du produit », et rien d’autre ne glisse', () => {
    expect(ligne('colonne › texte 2').statut).toBe('absent du produit');
    expect(res.compte.ecarts).toBe(0);
  });

  it('un alias de l’ancre (« Annonces » → « Radar ») n’empêche pas le libellé littéral de s’apparier dans un rôle', () => {
    expect(ligne('colonne › texte 1').statut).toBe('conforme');
  });

  it('la zone porte ses rectangles `sauf`, posés depuis le coin de la boîte du rôle', () => {
    expect(res.zones).toEqual([{ nom: 'colonne', x: 56, y: 4, w: 224, h: 896, sauf: [{ nom: 'nom de l’opérateur', x: 107, y: 849, w: 145, h: 20 }] }]);
  });

  it('`sauf` retire ses pixels du compte, et un écart HORS du masque compte toujours (ablation)', async () => {
    const { comparerImages } = await import('../../scripts/fidelite/images.mjs');
    const sharp = (await import('sharp')).default;
    const { mkdtempSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const dir = mkdtempSync(join(tmpdir(), 'fid-sauf-'));
    const L = 40;
    const image = async (nom: string, rouges: R[]) => {
      const px = Buffer.alloc(L * L * 4, 255);
      for (const r of rouges) for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) px.set([255, 0, 0, 255], (y * L + x) * 4);
      await sharp(px, { raw: { width: L, height: L, channels: 4 } }).png().toFile(join(dir, nom));
      return join(dir, nom);
    };
    const m = await image('m.png', []);
    const zone = { nom: 'z', x: 0, y: 0, w: 20, h: 20, sauf: [{ nom: 'donnée', x: 0, y: 0, w: 10, h: 10 }] };
    // Différence DANS le masque seulement : 0 %, sur 300 px comptés (400 − 100) — DPR 1 ici.
    const dedans = await comparerImages(m, await image('p1.png', [{ x: 2, y: 2, w: 6, h: 6 }]), dir, [zone], 1);
    expect(dedans.parZone[0].part).toBe(0);
    // Ablation : la même différence HORS du masque se compte (36 / 300 = 12 %).
    const dehors = await comparerImages(m, await image('p2.png', [{ x: 12, y: 12, w: 6, h: 6 }]), dir, [zone], 1);
    expect(dehors.parZone[0].part).toBe(12);
    // Témoin : sans `sauf`, la différence du masque compte (36 / 400 = 9 %).
    const sans = await comparerImages(m, join(dir, 'p1.png'), dir, [{ ...zone, sauf: undefined }], 1);
    expect(sans.parZone[0].part).toBe(9);
  });
});

describe('fidélité — `boiteDe` départage par `tag` (barre d’onglets de la console, clôture 2026-12-04)', () => {
  const boite = (id: number, tag: string, y: number) => ({ id, type: 'boite', cle: 'x', r: { x: 0, y, w: 390, h: 64 }, slot: null, fid: null, tag });
  const noeuds = [boite(0, 'div', 774), boite(1, 'nav', 780), { id: 2, type: 'texte', cle: 'Menu', r: { x: 330, y: 820, w: 30, h: 14 } }];
  it('avec `tag: "nav"`, la barre ; sans, la ligne qui défile dessous (même aire, première relevée)', () => {
    expect((choisir(noeuds, { boiteDe: 'Menu', min: 56, tag: 'nav' }) as { id: number }).id).toBe(1);
    expect((choisir(noeuds, { boiteDe: 'Menu', min: 56 }) as { id: number }).id).toBe(0);
  });
});
