'use client';

import { useReportWebVitals } from 'next/web-vitals';

import { rapporterLaMesure } from '@/lib/mesure-des-visiteurs/signaux-web';

/**
 * TCK-3025 (ADR-0141 § 6) — monte la mesure des Core Web Vitals des visiteurs. Monté par le seul
 * layout du site public ; la règle d'envoi (surface publique, aucun identifiant, `sendBeacon`) vit
 * dans {@link rapporterLaMesure}. `next/web-vitals` porte déjà la bibliothèque `web-vitals` :
 * aucune dépendance de plus. Rien n'est rendu.
 */
export function SignauxWebDesVisiteurs() {
  useReportWebVitals(rapporterLaMesure);
  return null;
}
