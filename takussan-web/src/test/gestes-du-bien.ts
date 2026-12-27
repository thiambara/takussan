import { GESTES_DU_BIEN, type AptitudesDuBien } from '@/lib/biens/gestes-du-bien';

/** P257.03 — les `abilities` d'un bien dont le lecteur tient tous les gestes : l'administrateur de l'agence. */
export const TOUS_LES_GESTES_DU_BIEN: AptitudesDuBien = Object.fromEntries(GESTES_DU_BIEN.map((geste) => [geste, true]));
