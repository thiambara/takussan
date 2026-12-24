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

export type DemandeOuverte = VisiteAVenir & { readonly type: 'visite' };
