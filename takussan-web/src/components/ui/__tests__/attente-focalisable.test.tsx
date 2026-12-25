/**
 * L'attente d'un bouton (`enAttente`, P306.01, TCK-3584) : inerte, d'aspect désactivé, mais focalisable. Un bouton en
 * `disabled` perd le focus dans un navigateur, et un menu qui se ferme ne peut pas le lui rendre.
 *
 * ⚠ jsdom, lui, garde le focus sur un bouton `disabled` : ces tests jugent l'attribut, jamais le seul focus.
 */
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { Button } from '../button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../dropdown-menu';

describe('Button — `enAttente`', () => {
  it('reste focalisé, inerte et d’aspect désactivé ; ni clic ni clavier n’envoie', async () => {
    const user = userEvent.setup();
    const envoyer = vi.fn((e: { preventDefault: () => void }) => e.preventDefault());
    const formulaire = (enAttente: boolean) => (
      <form onSubmit={envoyer}>
        <Button type="submit" enAttente={enAttente}>Envoyer</Button>
      </form>
    );
    const { rerender } = render(formulaire(false));
    const bouton = screen.getByRole('button');
    await user.click(bouton);
    expect(envoyer).toHaveBeenCalledTimes(1);

    rerender(formulaire(true));
    expect(bouton).toHaveAttribute('aria-disabled', 'true');
    expect(bouton).not.toHaveAttribute('disabled');
    expect(bouton).toHaveFocus();
    expect(bouton).toHaveClass('pointer-events-none', 'opacity-50');
    await user.keyboard('{Enter} ');
    bouton.click();
    expect(envoyer).toHaveBeenCalledTimes(1);

    rerender(formulaire(false));
    expect(bouton).not.toHaveClass('opacity-50');
    await user.keyboard('{Enter}');
    expect(envoyer).toHaveBeenCalledTimes(2);
  });

  it('désactivé pour une autre raison, le bouton garde `disabled`', () => {
    render(<Button disabled enAttente={false}>Envoyer</Button>);
    expect(screen.getByRole('button')).toHaveAttribute('disabled');
  });
});

const DECLENCHEURS: readonly { readonly nom: string; readonly declencheur: (enAttente: boolean) => ReactElement }[] = [
  { nom: 'nu', declencheur: (enAttente) => <DropdownMenuTrigger enAttente={enAttente}>Gestes</DropdownMenuTrigger> },
  { nom: 'qui rend un `Button`', declencheur: (enAttente) => <DropdownMenuTrigger render={<Button enAttente={enAttente} />}>Gestes</DropdownMenuTrigger> },
];

describe.each(DECLENCHEURS)('DropdownMenuTrigger $nom — l’attente d’un geste choisi', ({ declencheur }) => {
  function Menu({ surChoix }: { readonly surChoix: () => void }) {
    const [enAttente, setEnAttente] = useState(false);
    return (
      <>
        <DropdownMenu>
          {declencheur(enAttente)}
          <DropdownMenuContent>
            <DropdownMenuItem onClick={() => { surChoix(); setEnAttente(true); }}>Dupliquer</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <button type="button" onClick={() => setEnAttente(false)}>Répondre</button>
      </>
    );
  }

  it('garde le focus et reste inerte pendant l’envoi, puis se rouvre', async () => {
    const user = userEvent.setup();
    const surChoix = vi.fn();
    render(<Menu surChoix={surChoix} />);
    const bouton = screen.getByRole('button', { name: 'Gestes' });

    await user.tab();
    await user.keyboard('{Enter}');
    await screen.findByRole('menuitem');
    await user.keyboard('{Enter}');
    await waitFor(() => expect(screen.queryByRole('menuitem')).not.toBeInTheDocument());

    expect(surChoix).toHaveBeenCalledTimes(1);
    // Le MÊME élément : un bouton remonté perdrait le focus lui aussi.
    expect(screen.getByRole('button', { name: 'Gestes' })).toBe(bouton);
    expect(bouton).toHaveAttribute('aria-disabled', 'true');
    expect(bouton).not.toHaveAttribute('disabled');
    await waitFor(() => expect(bouton).toHaveFocus());

    await user.keyboard('{Enter} {ArrowDown}');
    await user.click(bouton);
    expect(bouton).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('menuitem')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Répondre' }));
    expect(bouton).not.toHaveAttribute('aria-disabled', 'true');
    await user.click(bouton);
    expect(await screen.findByRole('menuitem')).toBeInTheDocument();
  });
});

/** Les composants livrés : `git ls-files` ne rend ni un fichier ignoré, ni une maquette locale (TCK-3093). */
const composants = () =>
  execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', 'src'], { encoding: 'utf8', maxBuffer: 1 << 26 })
    .split('\n')
    .filter((f) => f.endsWith('.tsx') && !f.includes('/__tests__/'))
    .flatMap((f) => {
      try {
        return [{ fichier: f, source: readFileSync(f, 'utf8') }];
      } catch {
        return []; // supprimé, pas encore indexé
      }
    });

/** Les balises ouvrantes `<Button …>` d'un morceau de JSX, accolades comprises (`onClick={() => …}` porte un `>`). */
function boutons(jsx: string): string[] {
  return [...jsx.matchAll(/<Button\b/g)].flatMap(({ index }) => {
    let accolades = 0;
    for (let i = index; i < jsx.length; i++) {
      if (jsx[i] === '{') accolades++;
      else if (jsx[i] === '}') accolades--;
      else if (jsx[i] === '>' && accolades === 0) return [jsx.slice(index, i + 1)];
    }
    return [];
  });
}

const ATTENTE = /\bdisabled=\{[^\n]*(pending|enCours|enVol|enEnvoi|envoi|submitting|busy|occupe)/i;
const RENONCER = /variant="(outline|ghost|secondary)"/;

/** Au pied d'un dialogue, le bouton qui confirme et qui porte `disabled` seul pendant l'envoi. */
const confirmationsQuiPerdentLeFocus = (source: string) =>
  [...source.matchAll(/<(\w+Footer)\b[^>]*>([\s\S]*?)<\/\1>/g)]
    .flatMap((pied) => boutons(pied[2]!))
    .filter((b) => ATTENTE.test(b) && !RENONCER.test(b) && !/\b(enAttente|focusableWhenDisabled)=/.test(b));

/** P306.07 (TCK-3586) — ce qui reste à reprendre, sous `src/components/`. Un compte ne fait que descendre. */
const RESTE: Readonly<Record<string, number>> = {
  'admin-agency/RegenerateWatermarksCard.tsx': 1,
  'admin-settings/IntegrationsManager.tsx': 1,
  'admin-tags/TagsManager.tsx': 2,
  'admin/ConfirmSuspendDialog.tsx': 1,
  'admin/roles/CreateRoleDialog.tsx': 1,
  'admin/roles/DeleteRoleDialog.tsx': 1,
  'admin/roles/RevokeDelegationDialog.tsx': 1,
  'admin/super/AgencyOnboardingDialog.tsx': 1,
  'admin/super/CreatePrivacyRequestForm.tsx': 1,
  'admin/super/ImpersonationStartDialog.tsx': 1,
  'admin/super/ai/AiEvaluationSuitePanel.tsx': 1,
  'admin/super/ai/AiModelsPanel.tsx': 1,
  'admin/super/ai/AiUsagesPanel.tsx': 1,
  'admin/super/alertes/DialogueDeRegle.tsx': 2,
  'admin/super/biens/ArchivageDialog.tsx': 1,
  'admin/super/biens/RetraitDuSiteDialog.tsx': 1,
  'admin/super/notification-templates.tsx': 1,
  'admin/super/operateurs/InviterUnOperateur.tsx': 1,
  'admin/super/operateurs/PageDesOperateurs.tsx': 1,
  'admin/super/paiements/NotificationsDesFournisseurs.tsx': 1,
  'admin/super/radar/annonceur/ApercuMessage.tsx': 1,
  'admin/super/radar/annonceur/DelierCompte.tsx': 1,
  'admin/super/radar/annonceur/DialogueIssue.tsx': 2,
  'admin/super/radar/cibles/RadarCibleFiche.tsx': 1,
  'admin/super/radar/cibles/RevisionsDemande.tsx': 1,
  'admin/super/radar/fiche/BandeauxDeFiche.tsx': 1,
  'admin/super/radar/fiche/DialoguesFiche.tsx': 2,
  'admin/super/radar/fiche/RadarDroppedPhones.tsx': 1,
  'admin/super/radar/publication/ConfirmerPublication.tsx': 1,
  'admin/super/user-detail.tsx': 2,
  'boost/BoostDialog.tsx': 1,
  'contact/PublicationAvecCoordonnees.tsx': 1,
  'crm/HandoverWizard.tsx': 2,
  'crm/InviterACreerSonCompte.tsx': 1,
  'favorites/SaveSearchDialog.tsx': 1,
  'inventory/RemettreEnBrouillon.tsx': 1,
  'leads/boite/AttribuerDialog.tsx': 1,
  'leases/PasserOutreDialog.tsx': 1,
  'messages/GestesDuFil.tsx': 2,
  'pipeline/ReasonDialog.tsx': 1,
  'profile/security/AccountDeletionDialog.tsx': 1,
  'property-dashboard/ChangerLeTitulaire.tsx': 1,
  'property-dashboard/PasserLeBienDialog.tsx': 1,
  'property-dashboard/PropertyCalendarPanel.tsx': 1,
  'visits/dialogues-de-la-visite.tsx': 2,
  'visits/fiche/AutreHeure.tsx': 1,
};

describe('relevé des boutons qui perdent le focus', () => {
  it('aucun déclencheur de menu neuf ne porte `disabled` : un envoi se dit par `enAttente`', () => {
    const menus = composants().flatMap(({ fichier, source }) =>
      [...source.matchAll(/<DropdownMenuTrigger\b[\s\S]*?(?=<DropdownMenuContent\b)/g)].map((m) => ({ fichier, texte: m[0] })),
    );
    // Non-vacuité : le relevé voit les huit menus de P306.01.
    expect(menus.filter(({ texte }) => /\benAttente=/.test(texte)).map(({ fichier }) => fichier)).toEqual([
      'src/components/admin/reconciliation/reste/pieces.tsx',
      'src/components/admin/super/radar/collecte/LigneDuSite.tsx',
      'src/components/journee/ARegler.tsx',
      'src/components/messages/InfosDuGroupe.tsx',
      'src/components/property-dashboard/PropertyHeaderActions.tsx',
      'src/components/property-dashboard/PropertyRowActions.tsx',
      'src/components/rapports/alertes/AlertList.tsx',
      'src/components/taches/TableauDeTaches.tsx',
    ]);
    expect(menus.filter(({ texte }) => /\bdisabled=/.test(texte)).map(({ fichier }) => fichier)).toEqual([
      'src/components/admin/AuditTrail.tsx',
      'src/components/messages/composeur/PieceJointeDuComposeur.tsx',
      'src/components/shared/LanguageSwitcher.tsx',
    ]);
  });

  it('aucun dialogue neuf ne désactive son bouton de confirmation pendant l’envoi ; un dialogue repris sort du relevé', () => {
    const releve = Object.fromEntries(
      composants()
        .map(({ fichier, source }) => [fichier.replace('src/components/', ''), confirmationsQuiPerdentLeFocus(source).length] as const)
        .filter(([, n]) => n > 0),
    );
    expect(releve).toEqual(RESTE);
  });
});
