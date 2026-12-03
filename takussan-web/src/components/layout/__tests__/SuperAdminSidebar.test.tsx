import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { doublerLApi } from '@/test/api-simulee';
import { SUPER_ADMIN } from '@/test/habilitations';
import { rendre } from '@/test/rendu';
import { SuperAdminSidebar } from '../SuperAdminSidebar';
import { FILES, servirLesFiles, SUPPORT, VIEWER } from './niveaux-de-console';

vi.mock('next/navigation', () => ({ usePathname: () => '/super-admin' }));

const api = doublerLApi();

/** TCK-360 puis TCK-3035 — les pastilles de file de la colonne, portées par l'inventaire (`compteur`). */
describe('SuperAdminSidebar — pastilles de file', () => {
  it('porte un compte sur KYC, Passages en agence et Modération, lu dans les files de la coque', async () => {
    servirLesFiles(api, { kyc: 5, moderation: 9, passages: 2, echecs: 0 });
    rendre(<SuperAdminSidebar />, { gestes: SUPER_ADMIN });

    const nav = within(screen.getByRole('navigation'));
    expect(await nav.findByLabelText('5 en attente')).toBeInTheDocument();
    expect(nav.getByRole('link', { name: /KYC/ })).toContainElement(nav.getByLabelText('5 en attente'));
    expect(await nav.findByLabelText('9 en attente')).toBeInTheDocument();
    expect(nav.getByRole('link', { name: /Passages en agence/ })).toContainElement(await nav.findByLabelText('2 en attente'));

    await api.auRepos();
    // Une requête par file, et seulement pour les entrées qui en portent une : `enabled` retient les autres.
    expect(api.appels(FILES.kyc)).toHaveLength(1);
    expect(api.appels(FILES.kyc)[0]!.requete.get('per_page')).toBe('1');
    expect(api.appels(FILES.passages)).toHaveLength(1);
    expect(api.appels(FILES.moderation)).toHaveLength(1);
    expect(api.appels().map((a) => a.chemin).sort()).toEqual([FILES.passages, FILES.kyc, FILES.moderation].sort());
  });

  /**
   * AC3 — un `viewer` ne voit ni KYC, ni Passages, ni Tâches en échec : aucune de leurs requêtes ne part. Une
   * pastille montée pour une entrée filtrée lancerait la requête quand même — et l'API la refuserait.
   */
  it('un viewer ne lance aucune requête de file réservée', async () => {
    servirLesFiles(api);
    rendre(<SuperAdminSidebar />, { gestes: VIEWER });

    await api.auRepos();
    expect(api.appels()).toEqual([]);
  });

  it('un support ne lance que la file de la modération, la seule que son niveau ouvre', async () => {
    servirLesFiles(api);
    rendre(<SuperAdminSidebar />, { gestes: SUPPORT });

    await api.auRepos();
    expect(api.appels().map((a) => a.chemin)).toEqual([FILES.moderation]);
  });

  /**
   * TCK-365 — les tâches en échec sont atteignables depuis la colonne, sans rien déplier : un onglet de Santé.
   * Le libellé est lu dans le vrai dictionnaire : une clé mal écrite se rendrait brute.
   */
  it('mène aux tâches en échec, sous Santé', async () => {
    servirLesFiles(api);
    rendre(<SuperAdminSidebar />, { gestes: SUPER_ADMIN });

    const lien = within(screen.getByRole('navigation'))
      .getAllByRole('link')
      .find((a) => a.getAttribute('href') === '/super-admin/system/jobs');
    expect(lien, 'aucun lien vers /super-admin/system/jobs').toBeDefined();
    expect(lien).toHaveTextContent('Tâches en échec');
    expect(screen.getByRole('link', { name: 'Santé' }).parentElement).toContainElement(lien!);
    await api.auRepos();
  });
});
