/**
 * TCK-3990 (P344.05) — l'annonce versée est au compte qui l'a versée : un autre ne la voit pas, et en commencer une ne
 * l'écrase pas. Le moteur est en mémoire ; celui d'IndexedDB partage la même interface et n'est pas joué ici (jsdom n'en a pas).
 */
import { describe, expect, it } from 'vitest';

import { DUREE_DE_GARDE_MS, moteurEnMemoire, ouvrirBrouillonLocal } from '../brouillon-local';

const CLE = 'property-create-wizard:publication';
const photo = (nom: string) => ({ id: nom, fichier: new File([nom], `${nom}.jpg`, { type: 'image/jpeg' }) });
const noms = (annonce: { photos: readonly { id: string }[] } | null) => annonce?.photos.map((p) => p.id) ?? null;

async function versee(compte: number | undefined, nom = 'salon', maintenant = () => 0) {
  const moteur = moteurEnMemoire();
  const b = ouvrirBrouillonLocal({ moteur, maintenant });
  await b.ecrireValeurs(5, { type: 'studio', city: 'Dakar' });
  await b.ecrirePhotos([photo(nom)]);
  await b.marquerVerse(CLE, compte);
  return { moteur, ouvrir: (quand = 0) => ouvrirBrouillonLocal({ moteur, maintenant: () => quand }) };
}

describe('l’annonce versée et son compte', () => {
  it('se rend au compte qui l’a versée, à aucun autre', async () => {
    const { ouvrir } = await versee(1);
    expect(noms(await ouvrir().annonceVersee(1))).toEqual(['salon']);
    expect(await ouvrir().annonceVersee(2)).toBeNull();
    await ouvrir().effacerVersee(2);
    expect(noms(await ouvrir().annonceVersee(1))).toEqual(['salon']);
    await ouvrir().effacerVersee(1);
    expect(await ouvrir().ouvrir()).toMatchObject({ valeurs: null, photos: [], verse: null });
  });

  it('une marque d’avant ne dit pas de compte : rendue comme telle, à l’appelant de juger', async () => {
    const { ouvrir } = await versee(undefined);
    expect((await ouvrir().annonceVersee(2))?.marque.compte).toBeUndefined();
  });

  it('mise de côté : une autre annonce commence vide, s’efface seule, et la première reste à son compte', async () => {
    const { ouvrir } = await versee(1);
    await ouvrir().mettreDeCote();
    expect(await ouvrir().ouvrir()).toMatchObject({ valeurs: null, photos: [], verse: null });

    const autre = ouvrir();
    await autre.ecrireValeurs(2, { type: 'villa' });
    await autre.ecrirePhotos([photo('jardin')]);
    await autre.marquerVerse(CLE, 2);
    expect(noms(await ouvrir().annonceVersee(1))).toEqual(['salon']);
    expect(noms(await ouvrir().annonceVersee(2))).toEqual(['jardin']);

    await ouvrir().effacer();
    expect(await ouvrir().annonceVersee(2)).toBeNull();
    expect(noms(await ouvrir().annonceVersee(1))).toEqual(['salon']);
    await ouvrir().effacerVersee(1);
    expect(await ouvrir().annonceVersee(1)).toBeNull();
  });

  it('mettre de côté deux fois ne perd pas les photos (deux onglets, ou un effet rejoué)', async () => {
    const { ouvrir } = await versee(1);
    await Promise.all([ouvrir().mettreDeCote(), ouvrir().mettreDeCote()]);
    expect(noms(await ouvrir().annonceVersee(1))).toEqual(['salon']);
  });

  it('de côté aussi, trente jours sans geste l’effacent', async () => {
    const { ouvrir } = await versee(1);
    await ouvrir().mettreDeCote();
    expect(noms(await ouvrir(DUREE_DE_GARDE_MS).annonceVersee(1))).toEqual(['salon']);
    expect(await ouvrir(DUREE_DE_GARDE_MS + 1).annonceVersee(1)).toBeNull();
  });
});
