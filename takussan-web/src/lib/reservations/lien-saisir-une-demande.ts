/**
 * TCK-3951 — l'adresse de la saisie d'une demande pour un client, le bien déjà choisi : la page
 * Réservations, feuille ouverte (`BookingsList`). La fiche publique et le tunnel y mènent le personnel.
 */
export const PARAM_SAISIR = 'saisir';

export function lienSaisirUneDemande(propertyId: number): string {
  return `/app/bookings?${PARAM_SAISIR}=${propertyId}`;
}
