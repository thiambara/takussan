'use client';

import dynamic from 'next/dynamic';
import { useState, type ComponentType } from 'react';

/**
 * TCK-4105 (ADR-0178) — un dialogue dont le code se charge à sa PREMIÈRE ouverture, et qui reste monté ensuite (son
 * animation de fermeture, sa saisie). Ses appelants ne changent pas : mêmes props, `ouvert` lit celle qui l'ouvre.
 *
 * Un fichier par dialogue, sous `components/dialogues-a-la-demande/` : react-hook-form et zod pesaient 90 à 125 Ko gzip sur
 * des fiches qui n'en montrent que le bouton. Un seul fichier pour tous donnerait à chaque écran le dictionnaire de tous.
 */
export function aLOuverture<P extends object>(
  charger: () => Promise<ComponentType<P>>,
  ouvert: (props: P) => boolean,
): ComponentType<P> {
  const Dialogue = dynamic(charger, { ssr: false }) as ComponentType<P>;
  return function DialogueALOuverture(props: P) {
    const ouvertIci = ouvert(props);
    const [dejaOuvert, setDejaOuvert] = useState(ouvertIci);
    if (ouvertIci && !dejaOuvert) setDejaOuvert(true);
    return ouvertIci || dejaOuvert ? <Dialogue {...props} /> : null;
  };
}
