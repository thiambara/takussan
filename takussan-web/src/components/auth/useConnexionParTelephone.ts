'use client';

import { useEffect, useState } from 'react';

import { connexionParTelephoneActive } from '@/lib/connexion-telephone';

import { useVoiesDuServeur } from './VoiesDeConnexionProvider';

/**
 * TCK-589 — `true` quand l'API propose la connexion par téléphone (`phone_login`).
 *
 * TCK-4105 — sous `(auth)`, le serveur l'a lu avec la page : la réponse est là au premier rendu. Ailleurs,
 * `false` tant que la réponse n'est pas là, et sur toute erreur : drapeau éteint, les pages de
 * connexion et d'inscription restent EXACTEMENT celles d'avant (AC2b).
 */
export function useConnexionParTelephone(): boolean {
  const duServeur = useVoiesDuServeur()?.telephone;
  const [active, setActive] = useState(duServeur ?? false);

  useEffect(() => {
    if (duServeur !== undefined) return;
    let annule = false;
    void connexionParTelephoneActive().then((oui) => {
      if (!annule) setActive(oui);
    });
    return () => {
      annule = true;
    };
  }, [duServeur]);

  return active;
}
