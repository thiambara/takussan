// @vitest-environment node
/**
 * TCK-3023 — le générateur commun des images de partage.
 *
 * Environnement `node` : `ImageResponse` rend par Satori et resvg, que jsdom ne sert pas. La photo vient d'un
 * VRAI serveur HTTP local (aucun `fetch` doublé) : c'est le chemin réel, téléchargement et réencodage compris.
 */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import {
  TAILLE_IMAGE_DE_PARTAGE,
  TYPE_IMAGE_DE_PARTAGE,
  TYPE_IMAGE_DU_SITE,
  imageDePartage,
  imageEnDonnees,
} from '../image-de-partage';

/**
 * Une vraie photo JPEG, fabriquée par sharp : aucune dépendance à un fichier du dépôt. La première version lisait
 * `public/maquettes/salon-2.jpg`, un dossier local exclu de git — vert sur le poste, introuvable en CI.
 */
let PHOTO: Buffer;

let serveur: Server;
let origine: string;

beforeAll(async () => {
  PHOTO = await sharp({
    create: { width: 1600, height: 1000, channels: 3, background: { r: 168, g: 83, b: 50 } },
  })
    .jpeg({ quality: 80 })
    .toBuffer();
  serveur = createServer((req, res) => {
    if (req.url === '/photo.jpg') {
      res.writeHead(200, { 'content-type': 'image/jpeg' });
      res.end(PHOTO);
      return;
    }
    if (req.url === '/page.html') {
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end('<html></html>');
      return;
    }
    res.writeHead(500);
    res.end();
  });
  await new Promise<void>((ok) => serveur.listen(0, '127.0.0.1', ok));
  origine = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}`;
});

afterAll(() => new Promise<void>((ok) => serveur.close(() => ok())));

async function dimensions(reponse: Response) {
  const octets = Buffer.from(await reponse.arrayBuffer());
  const meta = await sharp(octets).metadata();
  return { format: meta.format, width: meta.width, height: meta.height, octets: octets.byteLength };
}

describe('imageDePartage (TCK-3023)', () => {
  it('rend une carte JPEG de 1200 × 630, photo comprise, sous 300 Kio', async () => {
    const reponse = await imageDePartage({
      surtitre: 'En location',
      principal: '350 000 F CFA',
      complement: '/ mois',
      lieu: 'Mermoz · Dakar',
      detail: 'Appartement lumineux de trois pièces avec terrasse',
      photo: `${origine}/photo.jpg`,
    });

    expect(reponse.headers.get('content-type')).toBe(TYPE_IMAGE_DE_PARTAGE);
    const d = await dimensions(reponse);
    expect(d).toMatchObject({ format: 'jpeg', ...TAILLE_IMAGE_DE_PARTAGE });
    // WhatsApp ignore une image trop lourde : le plafond est ce qui se lit dans la vignette.
    expect(d.octets).toBeLessThan(300 * 1024);
  });

  it('une photo qui ne vient pas laisse partir la carte, sans elle', async () => {
    const reponse = await imageDePartage({ principal: 'Agence Teranga', photo: `${origine}/absente.jpg` });
    expect(await dimensions(reponse)).toMatchObject({ format: 'jpeg', ...TAILLE_IMAGE_DE_PARTAGE });
  });

  it('sans carte, l’image du site (PNG du logo)', async () => {
    const reponse = await imageDePartage(null);
    expect(reponse.headers.get('content-type')).toBe(TYPE_IMAGE_DU_SITE);
    expect(await dimensions(reponse)).toMatchObject({ format: 'png', ...TAILLE_IMAGE_DE_PARTAGE });
  });

  it('une carte qui ne se rend pas (police absente) retombe sur l’image du site, jamais sur une erreur', async () => {
    // Le cas réel : une image construite sans les polices du dépôt. Le module est rechargé avec une lecture de
    // fichier qui échoue ; le reste (Satori, sharp) est le vrai.
    vi.resetModules();
    vi.doMock('node:fs/promises', async (original) => ({
      ...(await original<typeof import('node:fs/promises')>()),
      readFile: async () => {
        throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
      },
    }));
    const journal = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const { imageDePartage: sansPolices } = await import('../image-de-partage');
      const reponse = await sansPolices({ principal: '350 000 F CFA', lieu: 'Mermoz · Dakar' });
      expect(reponse.status).toBe(200);
      expect(reponse.headers.get('content-type')).toBe(TYPE_IMAGE_DU_SITE);
      expect(await dimensions(reponse)).toMatchObject({ format: 'png', ...TAILLE_IMAGE_DE_PARTAGE });
      expect(journal).toHaveBeenCalled();
    } finally {
      journal.mockRestore();
      vi.doUnmock('node:fs/promises');
      vi.resetModules();
    }
  });
});

describe('imageEnDonnees (TCK-3023)', () => {
  it('rend la photo en data: JPEG, et null sur un statut, un type ou une adresse fautifs', async () => {
    expect(await imageEnDonnees(`${origine}/photo.jpg`)).toMatch(/^data:image\/jpeg;base64,/);
    expect(await imageEnDonnees(`${origine}/photo.jpg`, 'vignette')).toMatch(/^data:image\/png;base64,/);
    expect(await imageEnDonnees(`${origine}/absente.jpg`)).toBeNull();
    expect(await imageEnDonnees(`${origine}/page.html`)).toBeNull();
    expect(await imageEnDonnees('http://127.0.0.1:1/rien.jpg')).toBeNull();
    expect(await imageEnDonnees(null)).toBeNull();
  });
});
