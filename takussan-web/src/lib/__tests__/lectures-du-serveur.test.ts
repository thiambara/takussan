/**
 * TCK-4105 (ADR-0178) — le registre des lectures d'un rendu du serveur, et leur réception par le navigateur.
 *
 * L'invariant : le premier rendu du navigateur redit le HTML reçu. Une donnée que le HTML montre est au cache AVANT, une
 * donnée que le HTML ne montre pas n'y entre qu'au montage de son lecteur, et n'est pas redemandée.
 */
import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { RegistreDesLectures, recevoirLesLectures, scriptDesLectures, type Livraison } from '../lectures-du-serveur';
import { oublierLeCacheDEspace } from '../cache-d-espace';
import { oublierLesLecturesRecues } from '../lectures-recues';

const client = () => new QueryClient({ defaultOptions: { queries: { staleTime: 30_000 } } });
/** Ce que fait un hook de lecture pendant un rendu : il crée son observateur, sans s'abonner. */
const lire = (c: QueryClient, cle: string, queryFn: () => Promise<unknown>, enabled = true) =>
  new QueryObserver(c, { queryKey: [cle], queryFn, enabled, retry: 3 }).getCurrentResult();
const cles = (etat: Livraison['attendues'] | undefined) => etat?.queries.map((q) => q.queryKey[0]) ?? [];

describe('le rendu du serveur', () => {
  it('lance ensemble les lectures de la fenêtre, et les livre comme attendues', async () => {
    const c = client();
    const registre = new RegistreDesLectures(c);
    const a = vi.fn(async () => 'A');
    const b = vi.fn(async () => 'B');

    registre.ouvrir();
    lire(c, 'a', a);
    lire(c, 'b', b);
    const attente = registre.fermer();
    expect(a).toHaveBeenCalledOnce();
    expect(b).toHaveBeenCalledOnce();
    await attente;

    // La reprise du composant : plus rien à attendre, rien de relancé.
    registre.ouvrir();
    expect(lire(c, 'a', a).data).toBe('A');
    lire(c, 'b', b);
    expect(registre.fermer()).toBeNull();
    expect(a).toHaveBeenCalledOnce();

    const livraison = registre.vider();
    expect(cles(livraison?.attendues)).toEqual(['a', 'b']);
    expect(livraison?.enPlus).toBeNull();
    expect(registre.vider()).toBeNull();
  });

  it('une lecture hors fenêtre part avec le reste, et arrive « en plus »', async () => {
    const c = client();
    const registre = new RegistreDesLectures(c);
    lire(c, 'pastille', async () => 3);
    await registre.lancerLeReste();
    const livraison = registre.vider();
    expect(livraison?.attendues).toBeNull();
    expect(cles(livraison?.enPlus)).toEqual(['pastille']);
  });

  it('ni une lecture désactivée, ni un échec ne partent ; l’échec redevient une lecture à faire', async () => {
    const c = client();
    const registre = new RegistreDesLectures(c);
    const desactivee = vi.fn(async () => 1);
    const enEchec = vi.fn(async () => Promise.reject(new Error('503')));
    registre.ouvrir();
    lire(c, 'desactivee', desactivee, false);
    lire(c, 'panne', enEchec);
    await registre.fermer();
    expect(desactivee).not.toHaveBeenCalled();
    expect(enEchec).toHaveBeenCalledOnce();
    expect(c.getQueryState(['panne'])).toMatchObject({ status: 'pending', error: null });
    expect(registre.vider()).toBeNull();
  });

  it('une clé voulue par un lecteur part, même si un autre, inscrit après, s’en abstient', async () => {
    const c = client();
    const registre = new RegistreDesLectures(c);
    lire(c, 'visites', async () => 2);
    new QueryObserver(c, { queryKey: ['visites'], queryFn: async () => 2, enabled: false }).getOptimisticResult(
      c.defaultQueryOptions({ queryKey: ['visites'], queryFn: async () => 2, enabled: false }) as never,
    );
    await registre.lancerLeReste();
    expect(cles(registre.vider()?.enPlus)).toEqual(['visites']);
  });

  it('une lecture trop lente ne retient pas la page, et sa réponse tardive n’est pas dite attendue', async () => {
    const c = client();
    const registre = new RegistreDesLectures(c, 20);
    let repondre: (v: string) => void = () => {};
    const lente = () => new Promise<string>((r) => (repondre = r));
    registre.ouvrir();
    lire(c, 'lente', lente);
    await registre.fermer();
    registre.ouvrir();
    expect(lire(c, 'lente', lente).isPending).toBe(true); // le HTML montre le squelette
    expect(registre.fermer()).toBeNull();
    repondre('tard');
    await vi.waitFor(() => expect(c.getQueryData(['lente'])).toBe('tard'));
    const livraison = registre.vider();
    expect(livraison?.attendues).toBeNull();
    expect(cles(livraison?.enPlus)).toEqual(['lente']);
  });

  it('le script ne se ferme pas sur une donnée, et reste lisible', () => {
    const piege = '</script><script>alert(1)</script>\u2028';
    const c = client();
    c.setQueryData(['x'], piege);
    const registre = { attendues: { mutations: [], queries: [{ queryKey: ['x'], queryHash: '["x"]', state: { data: piege } }] }, enPlus: null };
    const script = scriptDesLectures(registre as unknown as Livraison);
    expect(script).not.toContain('</script');
    const self: { __lectures?: Livraison[] } = {};
    new Function('self', script)(self);
    expect((self.__lectures?.[0]?.attendues?.queries[0]?.state.data as string)).toBe(piege);
  });
});

describe('la réception par le navigateur', () => {
  afterEach(() => vi.unstubAllGlobals());

  async function livrer(attendues: string[], enPlus: string[]): Promise<Livraison> {
    const c = client();
    const registre = new RegistreDesLectures(c);
    registre.ouvrir();
    for (const k of attendues) lire(c, k, async () => `${k} du serveur`);
    await registre.fermer();
    for (const k of enPlus) lire(c, k, async () => `${k} du serveur`);
    await registre.lancerLeReste();
    return registre.vider()!;
  }

  it('l’attendue est là au premier rendu ; celle en plus entre au montage de son lecteur, sans requête', async () => {
    const livraison = await livrer(['page'], ['pastille']);
    vi.stubGlobal('window', { __lectures: [livraison] });
    const c = client();
    recevoirLesLectures(c);

    expect(c.getQueryData(['page'])).toBe('page du serveur');
    expect(c.getQueryData(['pastille'])).toBeUndefined(); // le HTML montrait un squelette

    const queryFn = vi.fn(async () => 'relue');
    const observateur = new QueryObserver(c, { queryKey: ['pastille'], queryFn });
    expect(observateur.getCurrentResult().isPending).toBe(true);
    const fin = observateur.subscribe(() => {});
    expect(observateur.getCurrentResult().data).toBe('pastille du serveur');
    expect(queryFn).not.toHaveBeenCalled();
    fin();
  });

  it('une livraison qui suit le montage entre aussitôt', async () => {
    const livraison = await livrer([], ['tardive']);
    const fenetre: { __lectures?: Livraison[] } = {};
    vi.stubGlobal('window', fenetre);
    const c = client();
    recevoirLesLectures(c);
    const fin = new QueryObserver(c, { queryKey: ['tardive'], queryFn: () => new Promise(() => {}) }).subscribe(() => {});
    fenetre.__lectures!.push(livraison);
    expect(c.getQueryData(['tardive'])).toBe('tardive du serveur');
    fin();
  });

  it('un changement d’espace oublie ce que la page a reçu : rien de l’ancien ne rentre, ni au montage d’un lecteur, ni avec la coque remontée', async () => {
    vi.stubGlobal('window', { __lectures: [await livrer(['page'], ['pastille'])] });
    const c = client();
    recevoirLesLectures(c);
    await oublierLeCacheDEspace(c);

    const queryFn = vi.fn(async () => 'nouvel espace');
    const observateur = new QueryObserver(c, { queryKey: ['pastille'], queryFn });
    const fin = observateur.subscribe(() => {});
    await vi.waitFor(() => expect(observateur.getCurrentResult().data).toBe('nouvel espace'));
    expect(queryFn).toHaveBeenCalledTimes(1);
    fin();

    recevoirLesLectures(c);
    expect(c.getQueryData(['page'])).toBeUndefined();
  });

  it('après l’oubli, une livraison encore en route entre toujours', async () => {
    const fenetre: { __lectures?: Livraison[] } = {};
    vi.stubGlobal('window', fenetre);
    const c = client();
    recevoirLesLectures(c);
    oublierLesLecturesRecues();
    fenetre.__lectures!.push(await livrer(['suivante'], []));
    expect(c.getQueryData(['suivante'])).toBe('suivante du serveur');
  });
});
