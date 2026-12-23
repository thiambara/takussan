import { appelBff } from '@/lib/bff';
import { cheminApi } from '@/lib/chemin-api';

/**
 * TCK-2844 (ADR-0109) — la photo d'un quartier, posée par le super-admin depuis `/super-admin/geo`.
 *
 * Tout passe par le relais same-origin `app/api/super-admin/[...path]` (→ `/api/admin/…`), comme la
 * file des propositions (`super-admin-propositions.ts`) : le jeton reste dans le cookie httpOnly. Un
 * envoi multipart y part en octets, sous le délai des fichiers (`relayerVersApi`).
 *
 * TCK-3057 — la liste des quartiers approuvés a quitté ce module (`referentiels.ts`, avec l'état des textes).
 */

/** Les types acceptés par l'API (`GeoCoverUploadRequest` : `mimes:jpeg,png,webp`). */
export const TYPES_DE_PHOTO = ['image/jpeg', 'image/png', 'image/webp'] as const;

/** 10 Mo, la borne de l'API (`max:10240`, en kilo-octets). */
export const PHOTO_MAX_OCTETS = 10 * 1024 * 1024;

export type SourceDePhoto = 'upload' | 'wikimedia';

/** Une proposition de Wikimedia Commons, déjà filtrée par l'API (aucune attribution exigée). */
export interface PropositionWikimedia {
  readonly title: string;
  readonly thumb_url: string;
  readonly width: number;
  readonly height: number;
  readonly author: string | null;
  readonly license: string | null;
  readonly page_url: string;
}

export interface PropositionsWikimedia {
  readonly data: PropositionWikimedia[];
  /** Commons en panne ou trop lent : liste vide, statut 200. */
  readonly indisponible: boolean;
}

/** Les clés de cache des photos — fabrique (CLAUDE.md du front : pas de clé composée en ligne). La liste des quartiers
 * et leur fiche vivent sous `referentielsKeys` (TCK-3057). */
export const photosDeQuartierKeys = {
  all: ['super-admin', 'geo', 'photos'] as const,
  propositions: (id: number) => [...photosDeQuartierKeys.all, 'propositions', id] as const,
};

export async function lirePropositionsWikimedia(id: number): Promise<PropositionsWikimedia> {
  const corps = await appelBff<{ data?: PropositionWikimedia[]; meta?: { unavailable?: boolean } }>(cheminApi`/api/super-admin/geo/neighborhoods/${id}/cover/suggestions`);
  return { data: corps.data ?? [], indisponible: corps.meta?.unavailable === true };
}

/** Le contrôle côté client, avant tout envoi : le type, puis la taille. `null` si le fichier passe. */
export function refusDuFichier(fichier: File): 'type' | 'size' | null {
  if (!(TYPES_DE_PHOTO as readonly string[]).includes(fichier.type)) return 'type';
  if (fichier.size > PHOTO_MAX_OCTETS) return 'size';
  return null;
}

/** Envoi d'un fichier (multipart `file`). La table et la fiche se relisent (`referentielsKeys`, TCK-3057). */
export async function envoyerPhoto(id: number, fichier: File): Promise<void> {
  const donnees = new FormData();
  donnees.append('file', fichier);
  await appelBff<unknown>(cheminApi`/api/super-admin/geo/neighborhoods/${id}/cover`, { method: 'POST', body: donnees });
}

/** Import d'une proposition PAR SON TITRE, jamais par URL : le serveur relit le fichier sur Commons. */
export async function importerDeWikimedia(id: number, titre: string): Promise<void> {
  await appelBff<unknown>(cheminApi`/api/super-admin/geo/neighborhoods/${id}/cover/import`, {
    method: 'POST',
    body: { source: 'wikimedia', title: titre },
  });
}

export async function retirerPhoto(id: number): Promise<void> {
  await appelBff<null>(cheminApi`/api/super-admin/geo/neighborhoods/${id}/cover`, { method: 'DELETE' });
}

/**
 * La recherche Unsplash du quartier et de sa ville, en nouvel onglet (ADR-0109 §2 : aucune
 * intégration de l'API). Le slug est translittéré : « Sacré-Cœur Dakar » → `sacre-coeur-dakar`
 * (NFD ne décompose ni `œ` ni `æ`).
 */
export function lienUnsplash(quartier: string, ville: string): string {
  const slug = `${quartier} ${ville}`
    .replace(/œ/g, 'oe')
    .replace(/Œ/g, 'Oe')
    .replace(/æ/g, 'ae')
    .replace(/Æ/g, 'Ae')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `https://unsplash.com/s/photos/${slug}`;
}
