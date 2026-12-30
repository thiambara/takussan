import { appelBff } from '@/lib/bff';
import { cheminApi } from '@/lib/chemin-api';

/**
 * TCK-3027 (ADR-0141 § 5) — les textes d'un lieu (ville, quartier) dans la console super-admin, par le relais
 * same-origin `app/api/super-admin/[...path]` (→ `/api/admin/places/{type}/{id}/texts/{locale}`).
 *
 * Un brouillon n'est jamais servi au public. Toute écriture du contenu (enregistrer, rédiger un brouillon)
 * remet le texte en brouillon, même publié ; seul `publierTexte` le publie, au nom de l'appelant, qui signe.
 *
 * ⚠ Ni `fields[]` ni `include=` : `AdminPlaceTextController` rend une forme FIXE.
 */

/** Pas d'onglet wolof : le wolof est en pause (décision du 2026-10-16). */
export const LANGUES_DE_TEXTE = ['fr', 'en'] as const;
export type LangueDeTexte = (typeof LANGUES_DE_TEXTE)[number];

export type TypeDeLieu = 'city' | 'neighborhood';

/** Les bornes de l'API (`UpdatePlaceTextRequest`). */
export const INTRO_MAX = 320;
export const CORPS_MAX = 6000;
export const SIGNATURE_MAX = 120;

export interface TexteDeLieu {
  readonly locale: LangueDeTexte;
  readonly intro: string;
  readonly body: string;
  readonly author_name: string;
  readonly status: 'draft' | 'published';
  readonly reviewed_by: { readonly id: number; readonly name: string } | null;
  readonly reviewed_at: string | null;
  readonly published_at: string | null;
  readonly updated_at: string | null;
}

export interface TexteDuLieuLu {
  readonly place: {
    readonly type: TypeDeLieu;
    readonly id: number;
    readonly name: string;
    readonly city: string | null;
    /** Le chemin SANS langue de la page publique (`/places/dakar/mermoz`). */
    readonly public_path: string;
  };
  readonly locale: LangueDeTexte;
  readonly text: TexteDeLieu | null;
}

export interface SaisieDeTexte {
  readonly intro: string;
  readonly body: string;
  readonly author_name: string;
}

export const textesDeLieuKeys = {
  all: ['super-admin', 'places', 'texts'] as const,
  texte: (type: TypeDeLieu, id: number, locale: LangueDeTexte) => [...textesDeLieuKeys.all, type, id, locale] as const,
};

function chemin(type: TypeDeLieu, id: number, locale: LangueDeTexte, suite = ''): string {
  return cheminApi`/api/super-admin/places/${type}/${id}/texts/${locale}` + suite;
}

export async function lireTexte(type: TypeDeLieu, id: number, locale: LangueDeTexte): Promise<TexteDuLieuLu> {
  return (await appelBff<{ data: TexteDuLieuLu }>(chemin(type, id, locale))).data;
}

/**
 * P330.06 (ADR-0153) — `versionLue` : l'`updated_at` lu, `null` quand il n'y avait pas de texte. Un texte changé depuis est
 * refusé (409 `place_text.changed`), et rien n'est écrit. Même règle pour le brouillon de l'IA.
 */
export async function enregistrerTexte(type: TypeDeLieu, id: number, locale: LangueDeTexte, saisie: SaisieDeTexte, versionLue: string | null): Promise<TexteDuLieuLu> {
  return (await appelBff<{ data: TexteDuLieuLu }>(chemin(type, id, locale), { method: 'PUT', body: { ...saisie, updated_at: versionLue } })).data;
}

/** Le brouillon de l'IA REMPLACE le texte de cette langue, et le remet en brouillon s'il était publié. */
export async function redigerBrouillon(type: TypeDeLieu, id: number, locale: LangueDeTexte, versionLue: string | null): Promise<TexteDuLieuLu> {
  return (await appelBff<{ data: TexteDuLieuLu }>(chemin(type, id, locale, '/draft'), { method: 'POST', body: { updated_at: versionLue } })).data;
}

/**
 * Publier, c'est signer la version LUE : `versionLue` est l'`updated_at` que l'écran affiche. Un texte changé depuis
 * (autre onglet, autre opérateur) est refusé par l'API (409 `place_text.changed`).
 */
export async function publierTexte(type: TypeDeLieu, id: number, locale: LangueDeTexte, versionLue: string): Promise<TexteDuLieuLu> {
  return (await appelBff<{ data: TexteDuLieuLu }>(chemin(type, id, locale, '/publish'), { method: 'POST', body: { updated_at: versionLue } })).data;
}

export async function depublierTexte(type: TypeDeLieu, id: number, locale: LangueDeTexte): Promise<TexteDuLieuLu> {
  return (await appelBff<{ data: TexteDuLieuLu }>(chemin(type, id, locale, '/unpublish'), { method: 'POST' })).data;
}
