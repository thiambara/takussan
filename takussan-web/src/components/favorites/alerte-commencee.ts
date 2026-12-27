import { garderLaSaisie, lireLaSaisie, oublierLaSaisie } from '@/lib/saisie-gardee';

/**
 * TCK-4083 (P383.01) — l'alerte qu'un visiteur commençait quand il a choisi de se connecter : ses
 * critères, son nom, sa case d'alerte et la page où la reprendre. Ni e-mail ni numéro : un compte n'en a pas besoin.
 */
export interface AlerteCommencee {
  readonly chemin: string;
  readonly criteria: Record<string, unknown>;
  readonly name: string;
  readonly alerte: boolean;
}

const CLE = 'alerte';

export function garderLAlerte(alerte: AlerteCommencee): void {
  garderLaSaisie(CLE, { ...alerte });
}

/** L'alerte commencée sur cette page, qu'elle oublie en la rendant ; celle d'une autre page reste. */
export function reprendreLAlerte(chemin: string): AlerteCommencee | null {
  const garde = lireLaSaisie(CLE);
  if (garde === null || garde.chemin !== chemin || typeof garde.name !== 'string') return null;
  if (typeof garde.criteria !== 'object' || garde.criteria === null || Array.isArray(garde.criteria)) return null;
  oublierLaSaisie(CLE);
  return { chemin, criteria: garde.criteria as Record<string, unknown>, name: garde.name, alerte: garde.alerte === true };
}
