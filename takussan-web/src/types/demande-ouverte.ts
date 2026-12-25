/** TCK-3540 (P300.07) — une demande encore ouverte sur un bien, que le lecteur peut clore (`App\Services\Property\DemandesOuvertes`). */
export interface VisiteAVenir {
  readonly id: number;
  /** `null` : la visite n'a ni fiche, ni compte, ni nom saisi. */
  readonly name: string | null;
  readonly status: 'scheduled' | 'confirmed';
  readonly scheduled_at: string | null;
  /** La tranche d'une visite dont l'heure n'est pas fixée ; `scheduled_at` n'en porte alors que le jour. */
  readonly preferred_window: 'morning' | 'afternoon' | 'evening' | null;
}

/**
 * TCK-3542 (P300.08) — une candidature ou une offre encore ouverte ; `gesture` : ce que ce lecteur peut en faire.
 * TCK-3775 (P327.04) — ou un séjour non terminé, avec ses dates ; confirmé, il se lit sans geste (`null`).
 */
export interface ReservationOuverte {
  readonly id: number;
  readonly kind: 'application' | 'offer' | 'stay';
  readonly name: string | null;
  readonly status: 'pending' | 'confirmed';
  readonly gesture: 'reject' | 'cancel' | null;
  /** Les dates d'un séjour ; `null` pour une candidature ou une offre. */
  readonly start_date?: string | null;
  readonly end_date?: string | null;
}

/** `GET /api/properties/{id}/open-requests`. */
export interface DemandesOuvertesDuBien {
  readonly bookings: readonly ReservationOuverte[];
  readonly visits: readonly VisiteAVenir[];
}

export type DemandeOuverte = (VisiteAVenir & { readonly type: 'visite' }) | (ReservationOuverte & { readonly type: 'reservation' });
