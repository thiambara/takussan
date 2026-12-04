'use client';

import { useEffect, useId, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Search, X } from 'lucide-react';

import { Input } from '@/components/ui/input';
import { nomDeLaPersonne } from '@/components/admin/super/utilisateurs/personne';
import { useQui } from '@/components/admin/super/utilisateurs/useQui';
import { searchAccounts, type CompteTrouve } from '@/lib/queries/privacy-requests';
import { cn } from '@/lib/utils';

/** Le délai de saisie avant de chercher : une requête par pause, pas une par lettre. */
const DELAI_DE_SAISIE_MS = 250;
const LETTRES_MINIMUM = 2;

interface RechercheDeCompteProps {
  readonly id: string;
  readonly choisi: CompteTrouve | null;
  readonly onChoisir: (compte: CompteTrouve | null) => void;
  readonly describedBy?: string;
  readonly invalide?: boolean;
}

/** « Ousmane Sarr » puis « Bailleur · Thiès Properties · 78 120 55 63 » : qui, puis de quoi le joindre. */
export function useLigneDeCompte() {
  const qui = useQui();
  return (c: CompteTrouve) => [qui(c.who ?? [], 'liste'), c.phone ?? c.email].filter(Boolean).join(' · ');
}

/**
 * TCK-3089 — **le compte concerné se cherche, il ne se recopie pas** : par nom, téléphone ou e-mail
 * (`GET admin/users?filter[search]=`), choisi dans une liste qui dit qui est la personne. Jamais un identifiant
 * numérique saisi. Sert le dialogue « Enregistrer une demande reçue » et « Rattacher un compte » du panneau.
 */
export function RechercheDeCompte({ id, choisi, onChoisir, describedBy, invalide }: RechercheDeCompteProps) {
  const t = useTranslations('superAdmin.privacyRequests.compte');
  const ligne = useLigneDeCompte();
  const listeId = useId();
  const [saisie, setSaisie] = useState('');
  const [cherche, setCherche] = useState('');

  useEffect(() => {
    const minuterie = setTimeout(() => setCherche(saisie.trim()), DELAI_DE_SAISIE_MS);
    return () => clearTimeout(minuterie);
  }, [saisie]);

  const recherche = useQuery({
    queryKey: ['super-admin', 'privacy-requests', 'comptes', cherche],
    queryFn: ({ signal }) => searchAccounts(cherche, signal),
    enabled: choisi === null && cherche.length >= LETTRES_MINIMUM,
    staleTime: 30_000,
  });

  if (choisi) {
    return (
      <div className="flex items-center gap-3 rounded-lg border border-border px-3 py-2" data-testid="compte-choisi">
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium">{nomDeLaPersonne(choisi)}</span>
          <span className="block truncate text-detail text-muted-foreground">{ligne(choisi)}</span>
        </span>
        <button
          type="button"
          className="inline-flex size-8 flex-none items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          aria-label={t('retirer', { nom: nomDeLaPersonne(choisi) })}
          onClick={() => {
            onChoisir(null);
            setSaisie('');
            setCherche('');
          }}
        >
          <X className="size-4 stroke-2" aria-hidden="true" />
        </button>
      </div>
    );
  }

  const resultats = recherche.data?.data ?? [];
  const ouverte = cherche.length >= LETTRES_MINIMUM && cherche === saisie.trim() && recherche.isSuccess;

  return (
    <div className="relative">
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground stroke-2" aria-hidden="true" />
      <Input
        id={id}
        profil="recherche"
        className="pl-9"
        value={saisie}
        onChange={(e) => setSaisie(e.target.value)}
        placeholder={t('placeholder')}
        role="combobox"
        aria-expanded={ouverte}
        aria-controls={listeId}
        aria-autocomplete="list"
        aria-describedby={describedBy}
        aria-invalid={invalide || undefined}
      />
      {ouverte ? (
        <ul
          id={listeId}
          role="listbox"
          aria-label={t('resultats')}
          className="mt-1 overflow-hidden rounded-lg border border-border bg-card shadow-lg"
          data-testid="comptes-trouves"
        >
          {resultats.length === 0 ? (
            <li className="px-3 py-2.5 text-sm text-muted-foreground">{t('aucun')}</li>
          ) : (
            resultats.map((c, i) => (
              <li key={c.id} role="option" aria-selected={false}>
                <button
                  type="button"
                  onClick={() => onChoisir(c)}
                  className={cn(
                    'flex min-h-11 w-full items-center gap-3 px-3 text-left text-sm hover:bg-primary/[0.06] focus-visible:bg-primary/[0.06] focus-visible:outline-none',
                    i > 0 && 'border-t border-border',
                  )}
                >
                  <span className="flex-none font-medium">{nomDeLaPersonne(c)}</span>
                  <span className="min-w-0 truncate text-muted-foreground">{ligne(c)}</span>
                </button>
              </li>
            ))
          )}
        </ul>
      ) : null}
    </div>
  );
}
