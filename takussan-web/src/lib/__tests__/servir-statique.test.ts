/** TCK-4105 — les fichiers statiques en Brotli, devant le serveur de Next : il garde tout ce qu'il ne reconnaît pas. */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { brotliCompressSync, brotliDecompressSync, gzipSync } from 'node:zlib';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { devantNext, encodageChoisi, inventaire } from '../../../docker/servir-statique.mjs';

const CONTENU = 'console.log("bonjour");'.repeat(50);
let dossier: string;
let serveur: http.Server;
let port: number;

/** `fetch` décompresse et cache l'encodage : ici on lit les octets reçus. */
const demander = (chemin: string, enTetes: Record<string, string> = {}, method = 'GET') =>
  new Promise<{ headers: http.IncomingHttpHeaders; corps: Buffer }>((resoudre, rejeter) => {
    http
      .request({ port, path: chemin, method, headers: enTetes }, (res) => {
        const morceaux: Buffer[] = [];
        res.on('data', (m: Buffer) => morceaux.push(m)).on('end', () => resoudre({ headers: res.headers, corps: Buffer.concat(morceaux) }));
      })
      .on('error', rejeter)
      .end();
  });

beforeAll(async () => {
  dossier = mkdtempSync(path.join(tmpdir(), 'statique-'));
  mkdirSync(path.join(dossier, 'chunks'));
  writeFileSync(path.join(dossier, 'chunks/a.js'), CONTENU);
  writeFileSync(path.join(dossier, 'chunks/a.js.br'), brotliCompressSync(CONTENU));
  writeFileSync(path.join(dossier, 'chunks/a.js.gz'), gzipSync(CONTENU));
  const next: http.RequestListener = (_req, res) => void res.writeHead(200, { 'X-Servi-Par': 'next' }).end('next');
  serveur = http.createServer(devantNext(next, inventaire(dossier)));
  await new Promise<void>((pret) => serveur.listen(0, '127.0.0.1', pret));
  port = (serveur.address() as AddressInfo).port;
});
afterAll(() => {
  serveur.close();
  rmSync(dossier, { recursive: true });
});

describe('les fichiers statiques compressés', () => {
  it('Brotli au navigateur qui l’accepte, le même contenu, en cache un an', async () => {
    const { headers, corps } = await demander('/_next/static/chunks/a.js', { 'accept-encoding': 'gzip, deflate, br' });
    expect(headers['content-encoding']).toBe('br');
    expect(headers['cache-control']).toContain('immutable');
    expect(headers.vary).toBe('Accept-Encoding');
    expect(brotliDecompressSync(corps).toString()).toBe(CONTENU);
  });

  it('HEAD : les mêmes en-têtes, aucun octet', async () => {
    const { headers, corps } = await demander('/_next/static/chunks/a.js', { 'accept-encoding': 'br' }, 'HEAD');
    expect(Number(headers['content-length'])).toBeGreaterThan(0);
    expect(corps).toHaveLength(0);
  });

  it.each([
    ['aucun encodage accepté', '/_next/static/chunks/a.js', {}],
    ['une plage d’octets', '/_next/static/chunks/a.js', { 'accept-encoding': 'br', range: 'bytes=0-10' }],
    ['un fichier sans variante', '/_next/static/chunks/b.js', { 'accept-encoding': 'br' }],
    ['un chemin qui remonte', '/_next/static/../../etc/passwd', { 'accept-encoding': 'br' }],
    ['une page', '/fr', { 'accept-encoding': 'br' }],
  ])('%s : Next répond', async (_nom, chemin, enTetes) => {
    expect((await demander(chemin, enTetes)).headers['x-servi-par']).toBe('next');
  });

  it('`;q=0` est un refus', () => {
    const variantes = { br: true, gzip: true };
    expect(encodageChoisi('br;q=0, gzip', variantes)).toBe('gzip');
    expect(encodageChoisi('GZIP;q=0.8, BR', variantes)).toBe('br');
    expect(encodageChoisi(undefined, variantes)).toBeNull();
  });
});
