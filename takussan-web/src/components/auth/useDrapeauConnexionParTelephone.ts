'use client';

import { useEffect, useState } from 'react';

import { connexionParTelephoneActive } from '@/lib/connexion-telephone';

/** Le drapeau `phone_login` (ADR-0033) : `null` tant qu'il n'est pas lu, `false` au moindre doute. */
export function useDrapeauConnexionParTelephone(): boolean | null {
  const [actif, setActif] = useState<boolean | null>(null);
  useEffect(() => {
    let annule = false;
    void connexionParTelephoneActive().then((oui) => {
      if (!annule) setActif(oui);
    });
    return () => {
      annule = true;
    };
  }, []);
  return actif;
}
