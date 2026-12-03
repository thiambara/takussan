import { apiRequest } from '@/lib/api';
import type { LectureAmorcee } from '@/lib/queries/lectures-amorcees';
import { CLE_ACCUEIL_CONSOLE, type AccueilConsole } from '@/lib/queries/accueil-console-cles';

/**
 * TCK-1828 (P136.05), TCK-3038 — l'accueil de `/super-admin` lu par la page serveur, avec le jeton de l'opérateur, et
 * amorcé dans TanStack (`AmorceLectures`) : il rend ses données au premier affichage. UNE lecture
 * (`GET /api/admin/console/home`) au lieu des six d'avant. En échec, rien n'est amorcé : le navigateur la lit.
 */
export async function lireAccueilConsole(token: string): Promise<LectureAmorcee[]> {
  try {
    const { data } = await apiRequest<{ data: AccueilConsole }>('/api/admin/console/home', { token });
    return [{ cle: [...CLE_ACCUEIL_CONSOLE], donnee: data, lueA: Date.now() }];
  } catch {
    return [];
  }
}
