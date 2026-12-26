/**
 * Un client de requêtes frais autour d'un arbre, pour un test écrit avant `rendre` qui double `AuthContext` lui-même :
 * une écriture périme désormais des lectures (`useEcriture`, ADR-0150). Un test neuf monte par `rendre` (TCK-3010).
 * Le client vit dans l'état : un `rerender` garde le même.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';

function Requetes({ children }: { readonly children: ReactNode }) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } }));
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

export const avecRequetes = (ui: ReactNode) => <Requetes>{ui}</Requetes>;
