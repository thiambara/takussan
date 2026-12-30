/**
 * P287.01 — les messages d'un 422 dont la clé n'a pas de champ AFFICHÉ (`metadata.…`, `zones.0`, un champ replié) :
 * rangés par champ, personne ne les lirait. Le premier message de chaque clé, sans doublon, dans l'ordre de l'API.
 */
export function erreursSansChamp(
  erreurs: Readonly<Record<string, readonly string[]>>,
  champsAffiches: readonly string[],
): string[] {
  const messages = Object.entries(erreurs)
    .filter(([cle]) => !champsAffiches.includes(cle))
    .map(([, raisons]) => raisons[0])
    .filter((raison): raison is string => typeof raison === 'string' && raison !== '');
  return [...new Set(messages)];
}
