/** La largeur supposée d'après l'agent : un téléphone (390 px) ou un ordinateur (1 440 px). Une tablette ne se dit pas. */
export function largeurSelonLAgent(agent: string | null): number | null {
  if (!agent || /iPad|Tablet|Android(?!.*Mobile)/i.test(agent)) return null;
  return /Mobi|iPhone/i.test(agent) ? 24.375 : 90;
}
