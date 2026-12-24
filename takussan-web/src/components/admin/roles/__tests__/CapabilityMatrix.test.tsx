import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { withIntl } from '@/test/intl';
import { CapabilityMatrix } from '../CapabilityMatrix';
import type { AgencyRoleBaseType, CapabilityCatalogue } from '@/types/agency-role';

/**
 * Catalogue réduit, mais de la MÊME forme que `GET /api/capabilities` :
 * `platform_reserved` à côté de `domains`, pas dedans.
 */
const CATALOGUE: CapabilityCatalogue = {
  domains: [
    { domain: 'properties', capabilities: ['properties.create', 'properties.publish', 'properties.moderate'] },
    { domain: 'team', capabilities: ['team.invite', 'team.assign_role'] },
  ],
  total: 5,
  platform_reserved: ['properties.moderate'],
};

/**
 * La case d'une capacité, trouvée par son code. TCK-2676 : le code n'est plus un texte de
 * l'écran — il vit dans le `title` de la ligne (infobulle) et de la case.
 */
function box(capability: string): HTMLInputElement {
  const label = document.querySelector(`label[data-capability="${capability}"]`);
  if (!(label instanceof HTMLElement)) throw new Error(`Aucune ligne pour ${capability}`);
  return within(label).getByRole('checkbox') as HTMLInputElement;
}

describe('<CapabilityMatrix>', () => {
  it('grise les capacités réservées à la plateforme au lieu de les masquer', () => {
    render(
      withIntl(
        <CapabilityMatrix catalogue={CATALOGUE} value={[]} onChange={vi.fn()} />,
      ),
    );

    // Visible — la masquer laisserait sans réponse « pourquoi je n'ai pas
    // cette capacité ? ».
    expect(screen.getByText('Modérer les biens')).toBeInTheDocument();
    expect(box('properties.moderate')).toBeDisabled();
    expect(box('properties.create')).toBeEnabled();
    expect(screen.getByText('Réservé à la plateforme')).toBeInTheDocument();
  });

  it("n'émet jamais une capacité réservée, même sur un clic direct", async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(
      withIntl(
        <CapabilityMatrix catalogue={CATALOGUE} value={[]} onChange={onChange} />,
      ),
    );

    await user.click(box('properties.moderate'));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('« Tout cocher » exclut les réservées plateforme', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(
      withIntl(
        <CapabilityMatrix catalogue={CATALOGUE} value={[]} onChange={onChange} />,
      ),
    );

    await user.click(screen.getByRole('button', { name: 'Tout cocher' }));

    expect(onChange).toHaveBeenCalledTimes(1);
    const emitted = onChange.mock.calls[0][0] as string[];
    expect(emitted).not.toContain('properties.moderate');
    expect(emitted).toEqual(
      expect.arrayContaining(['properties.create', 'properties.publish', 'team.invite', 'team.assign_role']),
    );
  });

  it('compte « x sur y » sur les seules capacités attribuables', () => {
    render(
      withIntl(
        <CapabilityMatrix
          catalogue={CATALOGUE}
          value={['properties.create', 'properties.publish', 'team.invite', 'team.assign_role']}
          onChange={vi.fn()}
        />,
      ),
    );

    // 4 attribuables sur 5 au catalogue : `properties.moderate` est hors
    // du dénominateur, sinon le compteur plafonnerait à 4/5 pour un rôle
    // qui a pourtant tout ce qu'il PEUT avoir.
    expect(screen.getByTestId('capability-matrix-count')).toHaveTextContent(
      '4 sur 4 capacités accordées',
    );
  });

  it('bascule une capacité et rend la liste complète, pas le delta', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(
      withIntl(
        <CapabilityMatrix
          catalogue={CATALOGUE}
          value={['properties.create']}
          onChange={onChange}
        />,
      ),
    );

    await user.click(box('team.invite'));
    // `PUT .../capabilities` est un REMPLACEMENT : envoyer le seul ajout
    // effacerait tout le reste.
    expect(onChange).toHaveBeenCalledWith(['properties.create', 'team.invite']);
  });

  it('rend tout non modifiable en lecture seule, et retire les raccourcis', () => {
    render(
      withIntl(
        <CapabilityMatrix
          catalogue={CATALOGUE}
          value={['properties.create']}
          onChange={vi.fn()}
          readOnly
        />,
      ),
    );

    expect(box('properties.create')).toBeDisabled();
    expect(box('team.invite')).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Tout cocher' })).not.toBeInTheDocument();
  });

  it('replie un domaine sans toucher aux valeurs cochées', async () => {
    const user = userEvent.setup();
    render(
      withIntl(
        <CapabilityMatrix
          catalogue={CATALOGUE}
          value={['team.invite']}
          onChange={vi.fn()}
        />,
      ),
    );

    const toggle = screen.getByRole('button', { name: /domaine Équipe/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');

    await user.click(toggle);

    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Inviter un membre')).not.toBeInTheDocument();
    // Le compteur global ne bouge pas : replier n'est pas décocher.
    expect(screen.getByTestId('capability-matrix-count')).toHaveTextContent(
      '1 sur 4 capacités accordées',
    );
  });

  it('une capacité absente du dictionnaire se lit « Autre capacité », son code au survol (TCK-2676)', () => {
    render(
      withIntl(
        <CapabilityMatrix
          catalogue={{
            domains: [{ domain: 'quantum', capabilities: ['quantum.entangle'] }],
            total: 1,
            platform_reserved: [],
          }}
          value={[]}
          onChange={vi.fn()}
        />,
      ),
    );

    // Un cas ajouté au catalogue côté serveur ne fait pas tomber l'écran en attendant sa
    // traduction — et ne s'y écrit pas non plus en code brut.
    expect(screen.getByText('Autre capacité')).toBeInTheDocument();
    expect(screen.queryByText('quantum.entangle')).not.toBeInTheDocument();
    expect(box('quantum.entangle').closest('label')).toHaveAttribute('title', 'quantum.entangle');
    expect(screen.getByText('quantum')).toBeInTheDocument();
  });

  /**
   * TCK-587 (AC10), revu par TCK-2676 (AC2) — `not_enforced` signale une capacité qu'aucun geste
   * ne juge encore. Sa case est désactivée, sa raison écrite à côté, et elle sort du compte.
   */
  it('mentionne « Sans effet pour l’instant » sur payouts.approve, case désactivée et raison écrite', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(
      withIntl(
        <CapabilityMatrix
          catalogue={{
            domains: [
              { domain: 'payouts', capabilities: ['payouts.create', 'payouts.approve'] },
              { domain: 'properties', capabilities: ['properties.moderate'] },
            ],
            total: 3,
            platform_reserved: ['properties.moderate'],
            not_enforced: [
              { capability: 'payouts.approve', ticket: 'TCK-594' },
              { capability: 'properties.moderate', ticket: 'réservée plateforme' },
            ],
          }}
          value={[]}
          onChange={onChange}
        />,
      ),
    );

    const mention = screen.getByTestId('capability-not-enforced-payouts.approve');
    expect(mention).toHaveTextContent("Sans effet pour l'instant");
    expect(screen.getByTestId('capability-not-enforced-reason-payouts.approve')).toHaveTextContent(
      "Aucun geste de l'application ne vérifie encore cette capacité",
    );
    expect(screen.queryByTestId('capability-not-enforced-payouts.create')).not.toBeInTheDocument();
    // Une réservée plateforme garde son seul motif : elle est déjà grisée.
    expect(screen.queryByTestId('capability-not-enforced-properties.moderate')).not.toBeInTheDocument();

    expect(box('payouts.approve')).toBeDisabled();
    await user.click(box('payouts.approve'));
    expect(onChange).not.toHaveBeenCalled();
  });
});

/** P291.08 (TCK-3445) — les deux limites d'une capacité, dites à côté de sa case. */
describe('<CapabilityMatrix> — prérequis et type de profil', () => {
  const TOUS = ['agent', 'agency_admin', 'owner', 'service_provider'] as const;
  const AVEC_EFFETS: CapabilityCatalogue = {
    domains: [
      { domain: 'leases', capabilities: ['leases.rent_review', 'leases.rent_review_force'] },
      { domain: 'payments', capabilities: ['payments.reconcile'] },
      { domain: 'payouts', capabilities: ['payouts.create', 'payouts.approve'] },
    ],
    total: 5,
    platform_reserved: [],
    effects: [
      { capability: 'leases.rent_review', requires: [], effective_for: ['agent', 'agency_admin'] },
      { capability: 'leases.rent_review_force', requires: ['leases.rent_review'], effective_for: ['agent', 'agency_admin', 'owner'] },
      { capability: 'payments.reconcile', requires: [], effective_for: ['agency_admin'] },
      { capability: 'payouts.create', requires: [], effective_for: TOUS },
      { capability: 'payouts.approve', requires: ['payouts.create'], effective_for: TOUS },
    ],
  };
  const rendre = (type: AgencyRoleBaseType, value: string[], onChange = vi.fn()) => {
    render(withIntl(
      <CapabilityMatrix catalogue={AVEC_EFFETS} value={value} onChange={onChange} baseProfileType={type} />,
    ));
    return onChange;
  };

  it('sans effet pour ce type de rôle : désactivée, raison écrite, hors du compte', () => {
    rendre('agent', []);
    expect(box('payments.reconcile')).toBeDisabled();
    expect(screen.getByTestId('capability-not-effective-reason-payments.reconcile')).toHaveTextContent(
      "Cette capacité n'agit pas pour ce type de profil : elle ne change rien à ce rôle.",
    );
    expect(screen.getByTestId('capability-matrix-count')).toHaveTextContent('0 sur 4');
  });

  it('pour un administrateur, la même capacité se coche et se compte', () => {
    rendre('agency_admin', []);
    expect(box('payments.reconcile')).toBeEnabled();
    expect(screen.queryByTestId('capability-not-effective-payments.reconcile')).toBeNull();
    expect(screen.getByTestId('capability-matrix-count')).toHaveTextContent('0 sur 5');
  });

  it('déjà accordée, elle reste dans la valeur émise, et n’y entre pas sinon', async () => {
    const user = userEvent.setup();
    const onChange = rendre('agent', ['payments.reconcile']);
    await user.click(screen.getByRole('button', { name: 'Tout décocher' }));
    expect(onChange).toHaveBeenLastCalledWith(['payments.reconcile']);
    await user.click(box('payouts.create'));
    expect(onChange).toHaveBeenLastCalledWith(['payments.reconcile', 'payouts.create']);
  });

  it('« Tout cocher » n’ajoute pas une capacité sans effet pour ce rôle', async () => {
    const onChange = rendre('agent', []);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Tout cocher' }));
    expect(onChange.mock.lastCall?.[0]).not.toContain('payments.reconcile');
  });

  it('un prérequis manquant se dit, sans fermer la case', () => {
    rendre('agent', ['payouts.approve']);
    expect(box('payouts.approve')).toBeEnabled();
    expect(screen.getByTestId('capability-requires-payouts.approve')).toHaveTextContent(
      'Demande aussi : Créer un reversement',
    );
  });

  it('le prérequis coché, la mention disparaît', () => {
    rendre('agent', ['payouts.create']);
    expect(screen.queryByTestId('capability-requires-payouts.approve')).toBeNull();
  });

  it('un prérequis que ce rôle ne peut pas tenir n’est pas demandé', () => {
    rendre('owner', []);
    expect(box('leases.rent_review')).toBeDisabled();
    expect(box('leases.rent_review_force')).toBeEnabled();
    expect(screen.queryByTestId('capability-requires-leases.rent_review_force')).toBeNull();
  });
});
