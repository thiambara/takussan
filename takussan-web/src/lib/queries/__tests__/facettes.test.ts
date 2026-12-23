import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  compteDuLieu,
  domainesDeLaListe,
  FRAICHEUR_DOMAINE_VILLES,
  nomDeVillePartage,
  quartiersDeLaVille,
  SEUIL_QUARTIER_INDEXABLE,
  SEUIL_VILLE_INDEXABLE,
  villesAvecComptes,
  villesDuCatalogue,
} from '../facettes';

/**
 * TCK-433 (passe 2) — **le module qui DÉCIDE « domaine inconnaissable » n'était éprouvé par rien.**
 *
 * Le seul test qui le touchait le REMPLAÇAIT par un double (`vi.mock('@/lib/queries/facettes')`) :
 * aucune de ses lignes ne s'exécutait. Ce qui était testé, c'était la RÉACTION du consommateur à
 * `villes: null` — pas la DÉCISION de le rendre. Deux ablations l'ont montré : neutraliser la
 * branche `truncated` laissait 84 tests verts, et faire rendre au `catch` une Map vide au lieu de
 * `null` en laissait 72.
 *
 * La conséquence de la première est la plus lourde : un domaine TRONQUÉ serait employé comme s'il
 * était complet, ce qui déclarerait non canonique chaque ville n'ayant pas tenu sous le plafond —
 * exactement ce que le docblock du module dit qu'il ne faut jamais faire.
 *
 * *Un module jumeau testé (`sitemap-catalogue.ts`) et un module de décision qui ne l'est pas, ce
 * n'est pas une asymétrie de couverture : c'est le second qui porte le jugement.*
 */

const appels: string[] = [];

function servir(charge: unknown, { ok = true }: { ok?: boolean } = {}) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      appels.push(url);
      return { ok, status: ok ? 200 : 503, json: async () => charge } as unknown as Response;
    }),
  );
}

function reponse(
  villes: readonly { value: string; count: number }[],
  truncated = false,
) {
  return { data: villes, meta: { truncated } };
}

let journal: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  appels.length = 0;
  journal = vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  journal.mockRestore();
});

describe('villesDuCatalogue — réponse normale', () => {
  it('P35.04 — deux graphies d’une même ville : la plus fréquente, servie la première, est gardée', async () => {
    // L'API trie par compte décroissant. Une `Map` qui laisse le dernier `set` gagner retenait
    // « SALY » (2) comme graphie canonique de la page, au lieu de « Saly » (40).
    servir(reponse([{ value: 'Saly', count: 40 }, { value: 'SALY', count: 2 }]));

    const domaine = await villesDuCatalogue();

    expect(domaine!.get('saly')).toBe('Saly');
  });

  it('rend une Map peuplée, sans rien journaliser', async () => {
    servir(reponse([{ value: 'Dakar', count: 199 }, { value: 'Thiès', count: 7 }]));

    const domaine = await villesDuCatalogue();

    expect(domaine).toBeInstanceOf(Map);
    expect(domaine!.size).toBe(2);
    expect(journal).not.toHaveBeenCalled();
  });

  it('interroge le bon endpoint, avec la fraîcheur déclarée', async () => {
    servir(reponse([{ value: 'Dakar', count: 1 }]));

    await villesDuCatalogue();

    expect(appels[0]).toContain('/public/properties/cities');
    // `revalidate` partage une réponse par heure au lieu d'un aller-retour par rendu : c'est ce
    // qui rend tenable un appel réseau dans la `generateMetadata` de la page la plus parcourue.
    const init = (globalThis.fetch as unknown as { mock: { calls: unknown[][] } }).mock.calls[0]![1];
    expect((init as { next?: { revalidate?: number } }).next?.revalidate).toBe(
      FRAICHEUR_DOMAINE_VILLES,
    );
  });

  it('un catalogue VIDE rend une Map vide — c’est une réponse, pas une panne', async () => {
    servir(reponse([]));

    const domaine = await villesDuCatalogue();

    expect(domaine).toBeInstanceOf(Map);
    expect(domaine!.size).toBe(0);
    expect(journal).not.toHaveBeenCalled();
  });
});

describe('nomDeVillePartage — TCK-3130 (P256.05)', () => {
  it('rend ce que l’API dit de la ville, casse repliée', async () => {
    servir({ data: [{ value: 'Vélingara', count: 5, shared_name: true }, { value: 'Dakar', count: 9, shared_name: false }], meta: { truncated: false } });
    expect(await nomDeVillePartage('VÉLINGARA')).toBe(true);
    expect(await nomDeVillePartage('Dakar')).toBe(false);
    expect(await nomDeVillePartage('Atlantis')).toBe(false);
  });

  it('une panne n’affirme rien', async () => {
    servir({}, { ok: false });
    expect(await nomDeVillePartage('Vélingara')).toBe(false);
  });
});

describe('villesDuCatalogue — le REPLI DE CASSE des clés', () => {
  it('indexe en minuscules et garde la casse du CATALOGUE en valeur', async () => {
    servir(reponse([{ value: 'Dakar', count: 199 }, { value: 'Saint-Louis', count: 5 }]));

    const domaine = await villesDuCatalogue();

    expect(domaine!.get('dakar')).toBe('Dakar');
    expect(domaine!.get('saint-louis')).toBe('Saint-Louis');
    // La clé est repliée, pas la valeur : sans cette asymétrie, `?city=dakar` et `?city=Dakar`
    // produiraient deux canoniques.
    expect(domaine!.get('Dakar')).toBeUndefined();
  });

  it('replie aussi les caractères accentués', async () => {
    servir(reponse([{ value: 'Thiès', count: 7 }]));

    const domaine = await villesDuCatalogue();

    expect(domaine!.get('thiès')).toBe('Thiès');
    // ⚠ Les ACCENTS ne sont pas repliés, délibérément (ADR-0025 : `Café` ≠ `Cafe`).
    // `?city=Thies` se repliera donc sur la page nue. C'est figé ici pour que le jour où
    // quelqu'un veut le changer, il voie que c'était une décision.
    expect(domaine!.get('thies')).toBeUndefined();
  });

  it('ignore une ville vide plutôt que d’indexer la chaîne vide', async () => {
    servir(reponse([{ value: '', count: 3 }, { value: 'Dakar', count: 3 }]));

    const domaine = await villesDuCatalogue();

    expect(domaine!.size).toBe(1);
    expect(domaine!.has('')).toBe(false);
  });
});

describe('villesDuCatalogue — P35.05, le SEUIL de la page de ville', () => {
  it('une ville sous `SEUIL_VILLE_INDEXABLE` biens n’entre pas au domaine, comme un quartier', async () => {
    servir(reponse([
      { value: 'Dakar', count: SEUIL_VILLE_INDEXABLE },
      { value: 'Thiès', count: SEUIL_VILLE_INDEXABLE - 1 },
    ]));

    const domaine = await villesDuCatalogue();

    expect(SEUIL_VILLE_INDEXABLE).toBe(3);
    expect([...domaine!.values()]).toEqual(['Dakar']);
  });
});

describe('villesDuCatalogue — DOMAINE INCONNAISSABLE', () => {
  it('`truncated: true` rend `null` et le JOURNALISE', async () => {
    /*
     * ⚠ Le cas le plus lourd. Un domaine tronqué employé comme s'il était complet déclarerait
     * non canonique chaque ville qui n'a pas tenu sous le plafond — c'est-à-dire décider du
     * périmètre d'indexation par un effet de bord du plafond serveur.
     */
    servir(reponse([{ value: 'Dakar', count: 199 }], true));

    const domaine = await villesDuCatalogue();

    expect(domaine).toBeNull();
    expect(journal).toHaveBeenCalledTimes(1);
    expect(String(journal.mock.calls[0]![0])).toContain('TRONQUÉ');
  });

  it('une réponse en ERREUR rend `null` et le journalise', async () => {
    servir({}, { ok: false });

    const domaine = await villesDuCatalogue();

    expect(domaine).toBeNull();
    expect(journal).toHaveBeenCalledTimes(1);
  });

  it('une PANNE RÉSEAU rend `null` et le journalise', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('fetch failed');
      }),
    );

    const domaine = await villesDuCatalogue();

    expect(domaine).toBeNull();
    expect(journal).toHaveBeenCalledTimes(1);
    expect(String(journal.mock.calls[0]![0])).toContain('indisponible');
  });

  it('`null` n’est JAMAIS confondu avec une Map vide', async () => {
    // Les deux font replier chez l'appelant, mais ils ne veulent pas dire la même chose : `null`
    // = « on ne sait pas », Map vide = « le catalogue n'a aucune ville ». Seul le premier se
    // journalise, et un `catch` qui rendrait `new Map()` effacerait la distinction en silence.
    servir(reponse([], true));
    expect(await villesDuCatalogue()).toBeNull();

    vi.unstubAllGlobals();
    servir(reponse([]));
    expect(await villesDuCatalogue()).toBeInstanceOf(Map);
  });
});

/**
 * TCK-598 · AC11 (contrainte 12) — **le seuil se juge ICI, et nulle part ailleurs.** La canonique,
 * le titre et le sitemap ne voient que le domaine que ce module rend : un quartier qui n'y est pas
 * se replie partout à la fois.
 */
describe('quartiersDeLaVille — le seuil et le domaine', () => {
  it('ne retient que les quartiers d’au moins SEUIL_QUARTIER_INDEXABLE biens', async () => {
    expect(SEUIL_QUARTIER_INDEXABLE).toBe(3);
    servir(reponse([
      { value: 'Mermoz', count: 3 },
      { value: 'Ouakam', count: 2 },
      { value: '', count: 9 },
    ]));

    const domaine = await quartiersDeLaVille('Dakar');

    expect([...domaine!.entries()]).toEqual([['mermoz', 'Mermoz']]);
    expect(journal).not.toHaveBeenCalled();
  });

  it('interroge l’endpoint des quartiers de CETTE ville, encodée, en appel partagé et en cache', async () => {
    servir(reponse([]));

    await quartiersDeLaVille('Thiès & co');

    expect(appels[0]).toContain('/public/properties/neighborhoods?city=Thi%C3%A8s%20%26%20co');
    const init = (globalThis.fetch as unknown as { mock: { calls: unknown[][] } }).mock.calls[0]![1] as {
      next?: { revalidate?: number };
      headers?: Record<string, string>;
    };
    expect(init.next?.revalidate).toBe(FRAICHEUR_DOMAINE_VILLES);
    expect(init.headers?.['X-Forwarded-For']).toBeUndefined();
  });

  it('un domaine TRONQUÉ ou une panne rendent `null` et se journalisent', async () => {
    servir(reponse([{ value: 'Mermoz', count: 40 }], true));
    expect(await quartiersDeLaVille('Dakar')).toBeNull();

    vi.unstubAllGlobals();
    servir({}, { ok: false });
    expect(await quartiersDeLaVille('Dakar')).toBeNull();

    expect(journal).toHaveBeenCalledTimes(2);
  });
});

describe('villesAvecComptes — la source du sitemap refuse un domaine tronqué', () => {
  it('rend les villes avec leur compte, sans la ville vide', async () => {
    servir(reponse([{ value: 'Dakar', count: 12 }, { value: '', count: 1 }]));
    expect(await villesAvecComptes()).toEqual([{ value: 'Dakar', count: 12 }]);
  });

  it('LÈVE sur un domaine tronqué : un sitemap qui en tairait la moitié mentirait', async () => {
    servir(reponse([{ value: 'Dakar', count: 12 }], true));
    await expect(villesAvecComptes()).rejects.toThrow(/TRONQUÉ/);
  });
});

describe('domainesDeLaListe — le domaine des quartiers ne se paie que s’il sert', () => {
  function servirParUrl() {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        appels.push(url);
        const charge = url.includes('/neighborhoods')
          ? reponse([{ value: 'Mermoz', count: 5 }])
          : reponse([{ value: 'Dakar', count: 12 }]);
        return { ok: true, status: 200, json: async () => charge } as unknown as Response;
      }),
    );
  }

  it('sans quartier dans l’URL : aucun appel aux quartiers, `quartiers: null`', async () => {
    servirParUrl();
    const domaines = await domainesDeLaListe(new URLSearchParams('city=Dakar'));
    expect(appels.some((u) => u.includes('/neighborhoods'))).toBe(false);
    expect(domaines.quartiers).toBeNull();
  });

  it('avec une ville HORS domaine : aucun appel aux quartiers', async () => {
    servirParUrl();
    await domainesDeLaListe(new URLSearchParams('city=Zzz&location=Mermoz'));
    expect(appels.some((u) => u.includes('/neighborhoods'))).toBe(false);
  });

  it('avec ville et quartier : les quartiers de la ville en graphie du CATALOGUE', async () => {
    servirParUrl();
    const domaines = await domainesDeLaListe(new URLSearchParams('city=DAKAR&location=mermoz'));
    expect(appels.find((u) => u.includes('/neighborhoods'))).toContain('city=Dakar');
    expect(domaines.quartiers!.get('mermoz')).toBe('Mermoz');
    expect(domaines.villes!.get('dakar')).toBe('Dakar');
  });
});

describe('TCK-841 (P35.03) — compteDuLieu, le nombre de biens publics d’une ville ou d’un quartier', () => {
  it('la ville : son compte au domaine des villes, casse repliée', async () => {
    servir(reponse([{ value: 'Dakar', count: 198 }, { value: 'Thiès', count: 7 }]));
    expect(await compteDuLieu('dakar')).toBe(198);
    expect(appels[0]).toContain('/public/properties/cities');
  });

  it('le quartier : son compte au domaine des quartiers de SA ville, par le même appel que le domaine', async () => {
    servir(reponse([{ value: 'Mermoz', count: 12 }, { value: 'Ngor', count: 4 }]));
    expect(await compteDuLieu('Dakar', 'ngor')).toBe(4);
    expect(appels[0]).toContain('/public/properties/neighborhoods?city=Dakar');
  });

  it('un lieu absent, ou une panne : aucun compte, et rien n’est levé', async () => {
    servir(reponse([{ value: 'Dakar', count: 198 }]));
    expect(await compteDuLieu('Saly')).toBeUndefined();

    vi.unstubAllGlobals();
    servir({}, { ok: false });
    expect(await compteDuLieu('Dakar')).toBeUndefined();
  });
});
