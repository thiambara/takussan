import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import SuperAdminRadarTargetRevisionsPage, { generateMetadata } from '../page';

// TCK-3037 — la garde de page serveur juge les gestes de l'opérateur ; ce fichier éprouve la page derrière elle.
vi.mock('@/lib/navigation/garde-de-page-de-console-server', () => ({ garderPageDeConsole: async () => null }));


/** TCK-2470 — la page des révisions rend l'historique des révisions de la demande. */
vi.mock('next-intl/server', () => ({
  getTranslations: async (espace: string) => (cle: string) => `${espace}.${cle}`,
}));
vi.mock('@/components/admin/super/radar/cibles/RevisionsDemande', () => ({
  RevisionsDemande: () => <div data-testid="revisions" />,
}));

describe('/super-admin/radar/targets/revisions (TCK-2470)', () => {
  it('rend l\'historique des révisions', async () => {
    render(await SuperAdminRadarTargetRevisionsPage());
    expect(screen.getByTestId('revisions')).toBeInTheDocument();
  });

  it('le titre de l\'onglet vient des messages des révisions', async () => {
    expect(await generateMetadata()).toEqual({ title: 'superAdmin.pages.radar.targets.revisions.metaTitle' });
  });
});
