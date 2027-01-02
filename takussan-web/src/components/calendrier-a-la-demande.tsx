"use client";

import dynamic from "next/dynamic";

/**
 * TCK-4105 — le calendrier des champs de date, chargé quand un champ s'approche ou s'ouvre : `react-day-picker` et les
 * langues de date-fns pesaient 34 Ko gzip sur une trentaine d'écrans qui ne montrent qu'un bouton.
 */
export const chargerLeCalendrier = () => import("@/components/ui/calendar").then((m) => m.Calendar);

export const Calendar = dynamic(chargerLeCalendrier, {
  ssr: false,
  // La place de six semaines : le panneau ne change pas de taille quand le calendrier arrive.
  loading: () => <div className="h-[19.5rem] w-[17.5rem]" aria-busy="true" />,
});
