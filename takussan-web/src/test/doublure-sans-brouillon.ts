import type { UseWizardDraftResult } from '@/hooks/useWizardDraft';

/**
 * TCK-3381 — `useWizardDraft` d'une personne sans brouillon (404), pour les tests qui n'en parlent pas. Sans elle, la
 * lecture échoue faute de réseau, et l'écran dit cet échec à la place du formulaire.
 *
 * `vi.mock('@/hooks/useWizardDraft', () => import('@/test/doublure-sans-brouillon'));`
 */
const SANS_BROUILLON: UseWizardDraftResult<never> = {
  isLoading: false,
  isSaving: false,
  error: null,
  lectureEnEchec: null,
  relire: () => {},
  draft: null,
  save: () => {},
  flush: async () => ({ ok: true, ecrit: false }),
  clear: async () => true,
};

export const useWizardDraft = () => SANS_BROUILLON;
