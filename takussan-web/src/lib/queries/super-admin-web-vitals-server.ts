import { apiRequest } from '@/lib/api';
import type { LectureAmorcee } from '@/lib/queries/lectures-amorcees';

import { CLES_SIGNAUX_WEB, type SignauxWebDesVisiteurs } from './super-admin-web-vitals';

/**
 * TCK-3079 — la lecture serveur amorcée de la Vitesse du site : la page lit avec le jeton de l'opérateur et l'amorce
 * dans TanStack (`AmorceLectures`), sous la clé du navigateur. En échec, rien n'est amorcé : le navigateur relit, et
 * une panne y rend « Lecture momentanément indisponible ». `apiRequest` : l'appelant écrit `/api`. Module serveur à
 * part (patron `accueil-console` / `accueil-console-cles`) : le composant client n'embarque pas `apiRequest`.
 */
export async function lireSignauxWeb(token: string): Promise<LectureAmorcee[]> {
  try {
    const donnee = await apiRequest<SignauxWebDesVisiteurs>('/api/admin/web-vitals', { token });
    return [{ cle: [...CLES_SIGNAUX_WEB.tout], donnee, lueA: Date.now() }];
  } catch {
    return [];
  }
}
