/**
 * TCK-3948 (P322.08, ADR-0149) — la garde : une écriture NUE d'un écran de `/app` (`apiRequest`, `appelBff` ou `fetch`
 * attendus hors d'une mutation) se marque, ou dit ici pourquoi aucune page gardée n'en dépend.
 *
 * Lecture lexicale : les fichiers des écrans de `/app`, moins ce qu'une mutation de React Query enveloppe (le cache la
 * marque déjà), moins les lectures en `POST` d'un `useQuery`. Une fonction d'écriture de `src/lib` compte à son APPEL. Une
 * action serveur n'est pas vue : ce n'est pas une écriture du navigateur.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { nommer, RACINE_SRC, sourcesDe } from '@/test/analyse-statique';
import { estIgnoreParGit } from '@/test/ignores-git.mjs';

const ECRITURE = /\bmethod:\s*'(?:POST|PUT|PATCH|DELETE)'/;
const HORS_DE_APP = /^components\/(?:admin\/super|admin-tags|boost\/admin|auth|pay|radar-claim|lien-d-action|onboarding|publication)\//;

/** Fichier → pourquoi son écriture nue ne périme aucune page gardée. */
const EXCUSES: Readonly<Record<string, string>> = {
  'components/billing/AdminAgencySubscriptionPanel.tsx': 'monté par la console seule',
  'components/boost/impressions-affichees.ts': 'mesure d’audience',
  'components/contact/WhatsAppButton.tsx': 'mesure d’un clic',
  'components/favorites/suivi/GesteWhatsApp.tsx': 'mesure d’un clic',
  'components/search/journal-de-recherche.ts': 'mesure d’une recherche',
  'components/layout/EspaceAccessible.tsx': 'le document se recharge en entier',
  'components/layout/PreferencesDuMenu.tsx': 'le menu vit dans la coque, qu’aucun retour ne remplace',
  'components/leases/creation/ApercuDuContrat.tsx': 'un aperçu : rien n’est écrit',
  'components/messages/ChatView.tsx': 'l’assistant du fil, lu au navigateur ; l’envoi d’un message est une mutation',
  'components/messages/copilote/CeQueVousAvezManque.tsx': 'l’assistant du fil, lu au navigateur',
  'components/messages/copilote/PromessesDuMessage.tsx': 'l’assistant du fil, lu au navigateur',
  'components/messages/copilote/TranscriptionDeLaNote.tsx': 'l’assistant du fil, lu au navigateur',
  'components/bookings/useIdentiteParTelephone.ts': 'tunnel public : une entrée en session',
  'components/notifications/DigestUnsubscribeAction.tsx': 'page publique de désinscription',
  'components/profile/security/ComptesConnectesSection.tsx': 'retient un départ dans le navigateur ; la liaison est une mutation',
  'components/profile/security/RetourDeLiaison.tsx': 'relit ce départ',
  'hooks/useAccueilsVus.ts': 'une fenêtre d’accueil fermée, lue par la coque',
  'hooks/useProfiles.ts': 'la fonction d’une mutation du même fichier',
  'hooks/useRepriseDeSession.ts': 'une session, pas une donnée',
  'hooks/useWizardDraft.ts': 'un brouillon, lu au navigateur',
};

function parentheseFermante(source: string, ouvrante: number): number {
  let profondeur = 0;
  for (let i = ouvrante; i < source.length; i++) {
    if (source[i] === '(') profondeur++;
    if (source[i] === ')' && --profondeur === 0) return i;
  }
  return source.length;
}

/** Les appels de `noms`, chacun de sa première à sa dernière parenthèse. */
function appels(source: string, noms: string): (readonly [number, number])[] {
  return [...source.matchAll(new RegExp(`\\b(?:${noms})(?:<[\\s\\S]{0,400}?>)?\\(`, 'g'))].map((m) => {
    const ouvrante = m.index + m[0].length - 1;
    return [ouvrante, parentheseFermante(source, ouvrante)] as const;
  });
}

/** Les fonctions exportées qui écrivent, dans un module : une par bloc `export`. */
function fonctionsQuiEcrivent(source: string): string[] {
  const exportees = [...source.matchAll(/^export (?:async )?(?:function (\w+)|const (\w+) = )/gm)];
  return exportees.flatMap((m, i) => {
    const nom = m[1] ?? m[2]!;
    return !/^use[A-Z]/.test(nom) && ECRITURE.test(source.slice(m.index, exportees[i + 1]?.index)) ? [nom] : [];
  });
}

function ecrituresNues(source: string, fonctions: ReadonlySet<string>): number {
  const enveloppes = appels(source, 'use\\w*Mutation|useQuery|useInfiniteQuery|useQueries');
  const nue = ([debut]: readonly [number, number]) => !enveloppes.some(([a, b]) => debut > a && debut < b);
  const directes = appels(source, 'apiRequest|appelBff|fetch').filter(([a, b]) => ECRITURE.test(source.slice(a, b)));
  const importees = [...source.matchAll(/^import (?!type)[^;]*?\{([^}]*)\}[^;]*;/gm)]
    .flatMap((m) => m[1]!.split(',').map((n) => n.trim()))
    .filter((n) => fonctions.has(n));
  const parModule = importees.length > 0 ? appels(source, importees.join('|')) : [];
  return [...directes, ...parModule].filter(nue).length;
}

const marques = (source: string) => [...source.matchAll(/\bmarquerUneEcriture\(\)/g)].length;

const lire = (fichier: string) => ({ nom: nommer(fichier), source: readFileSync(fichier, 'utf8') });
const duDepot = (racine: string) =>
  sourcesDe(join(RACINE_SRC, racine))
    .filter((f) => !f.includes('__tests__') && !estIgnoreParGit(f))
    .map(lire);
const fonctions = new Set([...duDepot('lib'), ...duDepot('components').filter((f) => f.nom.endsWith('.ts'))].flatMap((f) => fonctionsQuiEcrivent(f.source)));
const nues = [...duDepot('components'), ...duDepot('hooks'), ...duDepot('app/(dashboard)')]
  .filter((f) => !HORS_DE_APP.test(f.nom))
  .map((f) => ({ ...f, compte: ecrituresNues(f.source, fonctions) }))
  .filter((f) => f.compte > 0);

describe('une écriture nue d’un écran de /app se marque (ADR-0149)', () => {
  it('le lecteur voit une écriture nue, et pas celle d’une mutation, d’une lecture en POST ou d’un GET', () => {
    const f = new Set(['versUnBail']);
    expect(ecrituresNues("await apiRequest<X>('/api/a', { method: 'POST' });", f)).toBe(1);
    expect(ecrituresNues("import { versUnBail } from '@/lib/x';\nawait versUnBail(token, id);", f)).toBe(1);
    expect(ecrituresNues("useMutation<A, B>({ mutationFn: () => apiRequest('/api/a', { method: 'POST' }) });", f)).toBe(0);
    expect(ecrituresNues("useQuery({ queryFn: () => apiRequest('/api/a', { method: 'POST' }) });", f)).toBe(0);
    expect(ecrituresNues("await apiRequest('/api/a', { token });", f)).toBe(0);
  });

  it('chaque écriture nue a sa marque', () => {
    expect(nues.some((f) => f.nom === 'components/leases/DepositRefundModal.tsx')).toBe(true);
    const muettes = nues.filter((f) => !(f.nom in EXCUSES) && marques(f.source) < f.compte).map((f) => `${f.nom} : ${f.compte} écriture(s) nue(s), ${marques(f.source)} marque(s)`);
    expect(muettes, 'Appelle `marquerUneEcriture()` au succès, ou passe par `useApiMutation`.').toEqual([]);
  });

  it('aucune excuse périmée', () => {
    expect(Object.keys(EXCUSES).filter((nom) => !nues.some((f) => f.nom === nom))).toEqual([]);
  });
});
