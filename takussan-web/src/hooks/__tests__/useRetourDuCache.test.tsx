/**
 * P319.04 (TCK-3683) — le crochet des départs vers un autre site ou un chargement complet : une page rendue par le cache
 * d'historique (`pageshow`, `persisted`) garde l'attente posée au départ. Et la garde : tout fichier qui part ainsi
 * l'emploie, ou dit ici pourquoi il n'en a pas besoin.
 */
import { readFileSync } from 'node:fs';
import { relative, sep } from 'node:path';

import { act } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { RACINE_SRC, sourcesDe } from '@/test/analyse-statique';
import { rendreLeHook } from '@/test/rendu';

import { useRetourDuCache } from '../useRetourDuCache';

const pageshow = (persisted: boolean) =>
  act(() => {
    window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted }));
  });

describe('useRetourDuCache', () => {
  it('appelle le geste du dernier rendu sur une page restaurée, jamais sur un chargement ordinaire ni après le démontage', () => {
    const premier = vi.fn();
    const dernier = vi.fn();
    let geste = premier;
    const { rerender, unmount } = rendreLeHook(() => useRetourDuCache(geste));
    geste = dernier;
    rerender();

    pageshow(false);
    expect(dernier).not.toHaveBeenCalled();
    pageshow(true);
    expect(dernier).toHaveBeenCalledTimes(1);
    expect(premier).not.toHaveBeenCalled();

    unmount();
    pageshow(true);
    expect(dernier).toHaveBeenCalledTimes(1);
  });
});

/** Un départ de l'onglet courant ; `onglet.location` ou `fenetre.location` n'en sont pas. */
const DEPART = /\bwindow\.location\.(?:assign\(|replace\(|href\s*=(?!=))/;
const CROCHET = /\buseRetourDuCache\(/;

/** Les départs qui ne laissent aucune attente derrière eux, et pourquoi. Liste fermée. */
const SANS_ATTENTE: Readonly<Record<string, string>> = {
  'app/[locale]/(public)/properties/[slug]/components/useAppelDuBien.ts': '`tel:` ne quitte pas la page',
  'app/(dashboard)/app/AutreEspaceDeLIntrouvable.tsx': 'recharge la même adresse : l’entrée d’historique est remplacée, « Précédent » ne la rend pas',
  'components/payments/useLancerLePaiement.ts': 'l’attente est celle de la requête, finie avant le départ',
  'components/contact/WhatsAppButton.tsx': 'l’attente est rendue dans le `finally`',
  'components/favorites/suivi/GesteWhatsApp.tsx': 'l’attente est rendue dans le `finally`',
  'components/leads/boite/DemandeOuverte.tsx': 'un choix de menu, sans attente',
  'components/admin/super/user-detail.tsx': 'le dialogue est refermé avant le départ',
  'components/admin/super/ImpersonationBanner.tsx': 'l’attente est celle de la requête, finie avant le départ',
  'components/admin/equipe/partage-whatsapp.ts': 'une fonction, sans état',
  'lib/charger-la-page.ts': 'l’entrée d’historique est remplacée : « Précédent » ne rend pas la page quittée',
};

describe('les départs par `window.location`', () => {
  const departs = sourcesDe(RACINE_SRC)
    .map((chemin) => ({ fichier: relative(RACINE_SRC, chemin).split(sep).join('/'), source: readFileSync(chemin, 'utf8') }))
    .filter(({ source }) => DEPART.test(source));

  it('emploient `useRetourDuCache`, ou sont nommés avec leur raison', () => {
    expect(departs.length).toBeGreaterThan(0);
    expect(departs.filter(({ fichier, source }) => !CROCHET.test(source) && !(fichier in SANS_ATTENTE)).map((d) => d.fichier)).toEqual([]);
  });

  it('la liste des exceptions ne garde aucun fichier qui ne part plus, ou qui emploie le crochet', () => {
    const encore = new Set(departs.filter(({ source }) => !CROCHET.test(source)).map((d) => d.fichier));
    expect(Object.keys(SANS_ATTENTE).filter((fichier) => !encore.has(fichier))).toEqual([]);
  });
});
