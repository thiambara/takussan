/**
 * TCK-3070 — la brique « récapitulatif de l'effet, puis second facteur » (décision 6a de l'audit 13), éprouvée avec la
 * VRAIE garde du second facteur (`GardeDoubleFacteur`) et l'API doublée au niveau de `fetch`.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { GardeDoubleFacteur } from '@/components/auth/GardeDoubleFacteur';
import { ApiError } from '@/lib/api';
import { cancelMaintenance } from '@/lib/queries/super-admin';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { RecapitulatifDuGeste, estVerbeGenerique, type RecapitulatifDuGesteProps } from '../RecapitulatifDuGeste';

vi.mock('@/app/actions/security', () => ({ twoFactorEnableAction: vi.fn(), twoFactorConfirmAction: vi.fn() }));

const api = doublerLApi();

const GESTE = '/api/admin/maintenance';
const STEP_UP = '/api/auth/two-factor/step-up';
const EFFET = 'Takussan sera fermé à tous les visiteurs et à toutes les agences jeudi 26 nov. de 22:00 à 23:00.';
const STATUT = { data: { active: false, show_banner: false, window: null, generated_at: '2026-12-03T10:00:00Z' } };

const refusStepUp = () => new ApiError(403, { code: 'two_factor_step_up_required', message: 'Second facteur requis.' });

function Hote(props: Partial<RecapitulatifDuGesteProps> & { readonly surSucces?: () => void }) {
  const [ouvert, setOuvert] = useState(true);
  return (
    <GardeDoubleFacteur>
      <p>{ouvert ? 'ouvert' : 'fermé'}</p>
      <RecapitulatifDuGeste
        ouvert={ouvert}
        surChangementOuvert={setOuvert}
        titre="Annuler la maintenance de jeudi ?"
        effet={EFFET}
        libelleConfirmer="Annuler la maintenance"
        libelleRenoncer="Garder la maintenance"
        ton="destructive"
        surConfirmer={() => cancelMaintenance()}
        {...props}
      />
    </GardeDoubleFacteur>
  );
}

const recap = () => screen.getByTestId('recapitulatif-du-geste');

describe('<RecapitulatifDuGeste> — l’effet, puis le second facteur (AC2)', () => {
  it('dit l’effet avant tout appel, puis un clic sur le verbe appelle la mutation une fois', async () => {
    api.sur('DELETE', GESTE, STATUT);
    const surSucces = vi.fn();
    const user = userEvent.setup();
    rendre(<Hote surSucces={surSucces} />);

    expect(within(recap()).getByText(EFFET)).toBeInTheDocument();
    expect(within(recap()).getByText('Ce qui va se passer')).toBeInTheDocument();
    expect(within(recap()).getByText('Un second facteur peut vous être demandé.')).toBeInTheDocument();
    await api.auRepos();
    expect(api.appels(GESTE)).toHaveLength(0);

    await user.click(within(recap()).getByRole('button', { name: 'Annuler la maintenance' }));

    await waitFor(() => expect(screen.getByText('fermé')).toBeInTheDocument());
    expect(api.appels(GESTE)).toHaveLength(1);
    expect(surSucces).toHaveBeenCalledTimes(1);
  });

  it('sur 403 step-up : la boîte de code s’ouvre, la preuve faite, la mutation est rejouée une fois', async () => {
    let n = 0;
    api
      .sur('DELETE', GESTE, () => {
        n += 1;
        if (n === 1) throw refusStepUp();
        return STATUT;
      })
      .sur('POST', STEP_UP, { data: { valid_until: '2026-12-03T10:10:00Z' } });
    const user = userEvent.setup();
    rendre(<Hote />);

    await user.click(within(recap()).getByRole('button', { name: 'Annuler la maintenance' }));
    await user.type(await screen.findByLabelText('Code à 6 chiffres'), '123456');
    // Le récapitulatif reste ouvert pendant la preuve.
    expect(screen.getByText(EFFET)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Confirmer' }));

    await waitFor(() => expect(screen.getByText('fermé')).toBeInTheDocument());
    expect(api.appels(GESTE)).toHaveLength(2);
    expect(api.appels(STEP_UP)).toHaveLength(1);
  });

  it('preuve annulée : aucun troisième appel, le récapitulatif reste ouvert, sans message d’erreur', async () => {
    api.sur('DELETE', GESTE, () => {
      throw refusStepUp();
    });
    const user = userEvent.setup();
    rendre(<Hote />);

    await user.click(within(recap()).getByRole('button', { name: 'Annuler la maintenance' }));
    await screen.findByLabelText('Code à 6 chiffres');
    await user.click(screen.getByRole('button', { name: 'Annuler' }));

    await api.auRepos();
    await waitFor(() => expect(screen.queryByLabelText('Code à 6 chiffres')).not.toBeInTheDocument());
    expect(api.appels(GESTE)).toHaveLength(1);
    expect(screen.getByText('ouvert')).toBeInTheDocument();
    expect(within(recap()).getByText(EFFET)).toBeInTheDocument();
    expect(within(recap()).queryByRole('alert')).not.toBeInTheDocument();
    expect(within(recap()).getByRole('button', { name: 'Annuler la maintenance' })).toBeEnabled();
  });

  it('un second clic pendant l’envoi ne renvoie rien', async () => {
    let liberer!: () => void;
    const porte = new Promise<void>((r) => {
      liberer = r;
    });
    api.sur('DELETE', GESTE, async () => {
      await porte;
      return STATUT;
    });
    const user = userEvent.setup();
    rendre(<Hote />);

    const verbe = within(recap()).getByTestId('recapitulatif-confirmer');
    await user.click(verbe);
    await user.click(verbe);
    // Échap pendant l'envoi ne ferme pas.
    await user.keyboard('{Escape}');
    expect(screen.getByText('ouvert')).toBeInTheDocument();
    liberer();

    await waitFor(() => expect(screen.getByText('fermé')).toBeInTheDocument());
    expect(api.appels(GESTE)).toHaveLength(1);
  });
});

describe('<RecapitulatifDuGeste> — l’erreur dans le dialogue (AC3)', () => {
  it('un 422 rend son message traduit au-dessus des boutons, le dialogue reste ouvert, sans message brut', async () => {
    // Un code que le front connaît : son libellé, jamais la prose brute du corps.
    api.refuser('DELETE', GESTE, 422, { code: 'invalid_json_body', message: 'RAW_API_MESSAGE' });
    const user = userEvent.setup();
    rendre(<Hote repliDErreur="La maintenance n’a pas pu être annulée." />);

    await user.click(within(recap()).getByRole('button', { name: 'Annuler la maintenance' }));

    const alerte = await within(recap()).findByRole('alert');
    expect(alerte).toHaveTextContent('La requête est invalide. Réessayez.');
    expect(screen.getByText('ouvert')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('RAW_API_MESSAGE');
    // Au-dessus des boutons.
    const verbe = within(recap()).getByTestId('recapitulatif-confirmer');
    expect(alerte.compareDocumentPosition(verbe) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('une erreur que l’appelant traite (`surErreur` → true) ne s’affiche pas et garde le dialogue ouvert', async () => {
    api.refuser('DELETE', GESTE, 409, { code: 'failed_job.replay_unsafe', message: 'unsafe' });
    const surErreur = vi.fn(() => true);
    const user = userEvent.setup();
    rendre(<Hote surErreur={surErreur} />);

    await user.click(within(recap()).getByRole('button', { name: 'Annuler la maintenance' }));

    await waitFor(() => expect(surErreur).toHaveBeenCalledTimes(1));
    expect(within(recap()).queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText('ouvert')).toBeInTheDocument();
  });
});

describe('<RecapitulatifDuGeste> — la phrase à retaper (AC4)', () => {
  it('avec `phraseARetaper` : inactif tant que la saisie diffère, à l’identique près', async () => {
    api.sur('DELETE', GESTE, STATUT);
    const user = userEvent.setup();
    rendre(<Hote phraseARetaper="REJOUER" libelleConfirmer="Rejouer les 3 tâches" />);

    const verbe = within(recap()).getByRole('button', { name: 'Rejouer les 3 tâches' });
    const champ = within(recap()).getByTestId('recapitulatif-phrase');
    expect(verbe).toBeDisabled();
    await user.type(champ, 'rejouer');
    expect(verbe).toBeDisabled();
    await user.clear(champ);
    await user.type(champ, 'REJOUER  ');
    expect(verbe).toBeDisabled();
    await user.clear(champ);
    await user.type(champ, 'REJOUER');
    expect(verbe).toBeEnabled();
  });

  it('sans la prop, aucun champ de saisie', () => {
    rendre(<Hote />);
    expect(within(recap()).queryByRole('textbox')).not.toBeInTheDocument();
  });
});

describe('<RecapitulatifDuGeste> — pas une confirmation générique', () => {
  it.each(['Confirmer', 'OK', 'Valider', 'ok', ' Confirm '])('refuse le verbe « %s »', (verbe) => {
    expect(estVerbeGenerique(verbe)).toBe(true);
    const erreurs = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => rendre(<Hote libelleConfirmer={verbe} />)).toThrow(/n'est pas le verbe d'un geste/);
    erreurs.mockRestore();
  });

  it('accepte le verbe du geste', () => {
    expect(estVerbeGenerique('Fermer Takussan jeudi de 22:00 à 23:00')).toBe(false);
    expect(estVerbeGenerique('Couper l’usage')).toBe(false);
  });
});

describe('<RecapitulatifDuGeste> — avant → après', () => {
  it('rend chaque changement : libellé, valeur barrée, nouvelle valeur, phrase d’effet', () => {
    rendre(
      <Hote
        libelleConfirmer="Enregistrer 2 modifications"
        ton="primary"
        changements={[
          { cle: 'commission', libelle: 'Commission', avant: '3 %', apres: '5 %', effet: 'Sur les loyers encaissés dès demain.' },
          { cle: 'quota', libelle: 'Biens publiés', avant: '100', apres: '40' },
        ]}
      />,
    );
    const r = recap();
    expect(within(r).getByText('3 %').tagName).toBe('DEL');
    expect(within(r).getByText('5 %').tagName).toBe('INS');
    expect(within(r).getByText('Sur les loyers encaissés dès demain.')).toBeInTheDocument();
    expect(within(r).getByText('Biens publiés')).toBeInTheDocument();
  });
});

// TCK-3084 — « Changer de plan » : le choix se pose au-dessus du récapitulatif, et le verbe attend qu'il soit lu.
describe('<RecapitulatifDuGeste> — `choix` et `confirmerInactif`', () => {
  it('rend le choix, et le verbe reste inactif tant que `confirmerInactif`', async () => {
    const surConfirmer = vi.fn();
    const { rerender } = rendre(<Hote choix={<p>Choisir un plan</p>} confirmerInactif surConfirmer={surConfirmer} />);
    expect(within(recap()).getByText('Choisir un plan')).toBeInTheDocument();
    const verbe = within(recap()).getByRole('button', { name: 'Annuler la maintenance' });
    expect(verbe).toBeDisabled();
    await userEvent.setup().click(verbe);
    expect(surConfirmer).not.toHaveBeenCalled();
    rerender(<Hote choix={<p>Choisir un plan</p>} confirmerInactif={false} surConfirmer={surConfirmer} />);
    expect(within(recap()).getByRole('button', { name: 'Annuler la maintenance' })).toBeEnabled();
  });
});
