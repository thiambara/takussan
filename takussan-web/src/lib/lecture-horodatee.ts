/**
 * Une lecture faite par le serveur, et l'heure où elle est partie : prise AVANT l'envoi, pour qu'une écriture survenue pendant
 * la lecture ne passe pas pour lue. La liste qui en part (`useListeAmorcee`) la compare à celle du navigateur (ADR-0150 § 4).
 */
export async function lectureHorodatee<T>(lire: () => Promise<T>): Promise<{ readonly donnees: T; readonly lueA: number }> {
  const lueA = Date.now();
  return { donnees: await lire(), lueA };
}
