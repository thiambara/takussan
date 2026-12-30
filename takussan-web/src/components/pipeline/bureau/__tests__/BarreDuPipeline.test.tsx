import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { CrmTagOption } from '@/components/customer-dashboard/CustomerListFilters';
import { lirePipeline } from '@/lib/crm/pipeline';
import { withIntl } from '@/test/intl';

import { BarreDuPipeline } from '../BarreDuPipeline';

/** TCK-3392 (P286.07) — le filtre par étiquette du pipeline : des étiquettes illisibles (`null`) se disent. */
const refresh = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));

function ouvrir(crmTags: readonly CrmTagOption[] | null) {
  render(
    withIntl(
      <BarreDuPipeline
        etat={lirePipeline({ tags: 'vip' }, { personnel: true, admin: false, agence: false })}
        vue="etapes"
        portees={null}
        porteeLibelle={null}
        choisirPortee={vi.fn()}
        crmTags={crmTags}
        poser={vi.fn()}
      />,
    ),
  );
  fireEvent.click(screen.getByRole('button', { name: /vip/i }));
}

describe('BarreDuPipeline — le filtre par étiquette', () => {
  it('illisibles : l’échec et « Réessayer », et « Toutes les étiquettes » efface toujours le filtre posé', () => {
    ouvrir(null);
    expect(screen.getByRole('alert')).toHaveTextContent('Une erreur est survenue');
    expect(screen.getByRole('button', { name: 'Toutes les étiquettes' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('lues : aucune alerte', () => {
    ouvrir([{ id: 1, name: 'vip', slug: 'vip', color: null }]);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
