'use client';

import { createContext, useContext, useEffect, type ReactNode } from 'react';

export type RapportExportable = 'growth' | 'revenue' | 'cohorts' | 'funnel';

export interface ExportDeclare {
  readonly report: RapportExportable;
  readonly params: Record<string, string | number>;
}

const Contexte = createContext<((declaration: ExportDeclare | null) => void) | null>(null);

/**
 * TCK-3047 — « Exporter » vit dans l'en-tête de Rapports, mais seul l'onglet actif sait quelle fenêtre il affiche :
 * l'onglet DÉCLARE son export (rapport et paramètres, EXACTEMENT ceux de sa requête), l'en-tête le lit. Un onglet
 * démonté retire sa déclaration.
 */
export function FournisseurDExport({
  declarer,
  children,
}: {
  readonly declarer: (declaration: ExportDeclare | null) => void;
  readonly children: ReactNode;
}) {
  return <Contexte.Provider value={declarer}>{children}</Contexte.Provider>;
}

/** Un onglet déclare la fenêtre qu'il affiche. Sans fournisseur (test d'un onglet seul) : rien. */
export function useDeclarerExport(report: RapportExportable, params: Record<string, string | number>): void {
  const declarer = useContext(Contexte);
  const cle = JSON.stringify(params);
  useEffect(() => {
    if (!declarer) return undefined;
    declarer({ report, params: JSON.parse(cle) as Record<string, string | number> });
    return () => declarer(null);
  }, [declarer, report, cle]);
}
