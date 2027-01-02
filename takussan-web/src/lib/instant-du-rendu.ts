/** L'heure d'un rendu du serveur, celle que `LecturesDuServeur` fait redire au navigateur pendant l'hydratation (ADR-0178). */
export const instantDuRendu = (): number => Date.now();
