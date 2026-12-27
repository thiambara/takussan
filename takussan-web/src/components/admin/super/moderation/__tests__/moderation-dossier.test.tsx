/**
 * TCK-3052 — le dossier qui montre l'objet jugé : le doublon côte à côte et « 1 sur 4 » (AC1), l'avis lisible sans
 * aucun e-mail (AC2), le bien signalé et ses signalants, le bien à valider, la prise en charge (AC9) et le motif.
 *
 * Reprend, au harnais (ADR-0140), les cas de `ModerationDecisionPanel.test.tsx` (TCK-597, TCK-2053) : motif exigé puis
 * décision envoyée, décisions propres à la source et rappel du verrou, « Autre motif » exige la précision, un élément
 * tenu par un autre ne se décide pas, prendre puis rendre, le signal d'un doublon et l'annonce recopiée, l'âge, la
 * prise et le drapeau « suspect » dans la liste, « Anonyme » seulement sans compte.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { doublerLApi } from '@/test/api-simulee';
import { navigationDeTest } from '@/test/navigation-url';
import { rendre } from '@/test/rendu';

import { FileDeModeration } from '../FileDeModeration';
import { AVIS_MASQUE, AVIS_SIGNALE, AVIS_SUSPECT, A_VALIDER, COMPTE, DOUBLON, page, PRIS_PAR_AWA, SIGNALE, SUPER } from './donnees';

vi.mock('next/navigation', async () => {
  const { moduleNavigation } = await import('@/test/navigation-url');
  return { ...moduleNavigation, usePathname: () => '/super-admin/moderation' };
});

const api = doublerLApi();
api.parDefaut({ data: [], meta: { total: 0, current_page: 1, last_page: 1, per_page: 20 } });

function monter(dossiers: Parameters<typeof page>[0], url = '', onglet: 'property' | 'review' = 'property') {
  api.sur('GET', '/api/admin/moderation/dossiers', page(dossiers));
  return rendre(<FileDeModeration onglet={onglet} />, { compte: COMPTE, gestes: SUPER, url });
}

async function choisirMotif(user: ReturnType<typeof userEvent.setup>, motif: string) {
  await user.click(within(screen.getByTestId('moderation-pied')).getByRole('combobox', { name: 'Motif' }));
  await user.click(await screen.findByRole('option', { name: motif }));
}

describe('P328.07 (TCK-3856) — le prix d’un bien se dit dans sa devise', () => {
  it('à la fiche d’un bien signalé, et sur les deux annonces d’un doublon', async () => {
    const enEuros = <T extends object>(b: T | null) => b && { ...b, price: 1000, currency: 'EUR' };
    const { unmount } = monter([{ ...SIGNALE, property: enEuros(SIGNALE.property) }]);
    expect(await screen.findByTestId('moderation-bien')).toHaveTextContent(/1\s000,00\s€/);
    unmount();
    monter([{ ...DOUBLON, property: enEuros(DOUBLON.property) }]);
    const [original, copie] = await screen.findAllByTestId('moderation-annonce-comparee');
    expect(original).toHaveTextContent(/185\s000\s000\sF/);
    expect(copie).toHaveTextContent(/1\s000,00\s€/);
  });
});

describe('AC1 — un doublon ×4 : une ligne, les deux annonces côte à côte, « 1 sur 4 »', () => {
  it('une seule ligne « Doublon ×4 », l’original et la copie avec leurs photos, la paire suivante', async () => {
    const user = userEvent.setup();
    monter([DOUBLON]);
    const ligne = await screen.findByTestId('dossier-subject:property:12');
    expect(ligne).toHaveTextContent('Doublon ×4');
    expect(screen.getAllByRole('listitem').filter((li) => li.dataset.testid?.startsWith('dossier-'))).toHaveLength(1);

    const dossier = await screen.findByTestId('moderation-dossier');
    const annonces = within(dossier).getAllByTestId('moderation-annonce-comparee');
    expect(annonces).toHaveLength(2);
    expect(annonces[0]).toHaveTextContent('Original');
    expect(annonces[0]).toHaveTextContent('Villa piscine Almadies (original 1)');
    expect(annonces[1]).toHaveTextContent('Copie soupçonnée');
    expect(within(annonces[0]).getByRole('img')).toHaveAttribute('src', 'https://media.test/o1-t.webp');
    expect(within(annonces[1]).getByRole('img')).toHaveAttribute('src', 'https://media.test/12-1-t.webp');
    expect(within(dossier).getByTestId('moderation-signal')).toHaveTextContent('Même photo qu’une autre annonce');
    expect(within(dossier).getByTestId('moderation-paire')).toHaveTextContent('1 sur 4');

    await user.click(within(dossier).getByRole('button', { name: 'Paire suivante' }));
    expect(within(dossier).getByTestId('moderation-paire')).toHaveTextContent('2 sur 4');
    expect(within(dossier).getByTestId('moderation-signal')).toHaveTextContent('Même adresse, surface et prix');
  });

  it('« Masquer l’annonce » : la ligne disparaît, le résultat dit « 4 soupçons fermés »', async () => {
    const user = userEvent.setup();
    let decide = false;
    api.sur('GET', '/api/admin/moderation/dossiers', () => page(decide ? [] : [DOUBLON]));
    api.sur('POST', /^\/api\/admin\/moderation\/suspected_duplicate(:|%3A)1\/decide$/, () => {
      decide = true;
      return { data: { id: 'suspected_duplicate:1', decision: 'hide', dossier: DOUBLON.key, closed: DOUBLON.sources.map((s) => s.queue_id) } };
    });
    rendre(<FileDeModeration onglet="property" />, { compte: COMPTE, gestes: SUPER, url: '' });

    await screen.findByTestId('moderation-dossier');
    await choisirMotif(user, 'Doublon');
    await user.click(screen.getByRole('button', { name: /Masquer l’annonce/ }));

    await waitFor(() => expect(screen.queryByTestId('dossier-subject:property:12')).toBeNull());
    expect(screen.getByTestId('moderation-rendue')).toHaveTextContent('« Villa F5 avec piscine aux Almadies » : Masqué · 4 soupçons fermés');
    const [appel] = api.appels().filter((a) => a.methode === 'POST');
    expect(appel.corps).toEqual({ decision: 'hide', reason_code: 'duplicate' });
  });

  it('« Classer : pas un doublon » ne classe que la paire affichée', async () => {
    const user = userEvent.setup();
    api.sur('POST', /\/decide$/, ({ chemin }) => ({ data: { id: chemin, decision: 'reject', closed: [] } }));
    monter([DOUBLON]);
    const dossier = await screen.findByTestId('moderation-dossier');
    await user.click(within(dossier).getByRole('button', { name: 'Paire suivante' }));
    await user.click(within(dossier).getByRole('button', { name: 'Paire suivante' }));
    await choisirMotif(user, 'Hors sujet');
    await user.click(screen.getByRole('button', { name: /Classer : pas un doublon/ }));
    await waitFor(() => expect(api.appels().filter((a) => a.methode === 'POST')).toHaveLength(1));
    expect(api.appels().find((a) => a.methode === 'POST')?.chemin).toMatch(/suspected_duplicate(:|%3A)3\/decide$/);
  });
});

describe('AC2 — un avis signalé se lit : note, titre, texte, cible, auteur sans e-mail, signalements', () => {
  it('rend la note, le titre et le texte, « Auteur : Khady Ba », et aucun « @ »', async () => {
    monter([AVIS_SIGNALE], '', 'review');
    const dossier = await screen.findByTestId('moderation-dossier');
    expect(within(dossier).getAllByRole('img', { name: '1 sur 5' }).length).toBeGreaterThan(0);
    expect(within(dossier).getByTestId('moderation-avis')).toHaveTextContent('Agence injoignable');
    expect(within(dossier).getByTestId('moderation-avis')).toHaveTextContent('Caution jamais rendue après trois mois');
    expect(dossier).toHaveTextContent('Auteur : Khady Ba');
    expect(dossier).toHaveTextContent('Agence · Dakar Immo');
    expect(dossier).toHaveTextContent('Bail · Appartement F2 Ouakam');
    const signalements = within(dossier).getByTestId('moderation-signalements');
    expect(signalements).toHaveTextContent('Mamadou Fall');
    expect(signalements).toHaveTextContent('(l’agence)');
    expect(signalements).toHaveTextContent('« Faux, la caution a été rendue le 12/11. »');
    expect(dossier.textContent).not.toContain('@');
  });

  it('un avis suspect le dit, faits compris, et « Ce n’est qu’un indice »', async () => {
    monter([AVIS_SUSPECT], '', 'review');
    const ligne = await screen.findByTestId('dossier-subject:review:8');
    expect(ligne).toHaveTextContent('Avis suspect');
    expect(ligne).toHaveTextContent('3 h');
    const suspect = await screen.findByTestId('moderation-suspect');
    expect(suspect).toHaveTextContent('rafale d’avis sur le même sujet, compte récent.');
    expect(suspect).toHaveTextContent('Ce n’est qu’un indice.');
    expect(screen.getByTestId('moderation-dossier')).toHaveTextContent('Aucune preuve d’éligibilité');
  });
});

describe('le bien signalé et le bien à valider', () => {
  it('« Signalé par 3 personnes » : qui, quand, motif, précision ; « Anonyme » seulement sans compte', async () => {
    monter([SIGNALE]);
    const dossier = await screen.findByTestId('moderation-dossier');
    expect(within(dossier).getByTestId('moderation-photos')).toBeInTheDocument();
    expect(dossier).toHaveTextContent('Signalé par 3 personnes');
    const signalements = within(dossier).getByTestId('moderation-signalements');
    expect(within(signalements).getAllByRole('listitem')).toHaveLength(3);
    expect(signalements).toHaveTextContent('Moussa Diop');
    expect(signalements).toHaveTextContent('Fraude ou arnaque');
    expect(signalements).toHaveTextContent('« On m’a demandé un acompte par Wave avant la visite. »');
    expect(within(signalements).getAllByRole('listitem')[2]).toHaveTextContent('Anonyme');
    expect(within(signalements).getAllByRole('listitem')[1]).not.toHaveTextContent('Anonyme');
    expect(within(dossier).getByRole('link', { name: /Voir sur le site/ })).toHaveAttribute('href', '/fr/properties/bien-20');
  });

  it('« Classer le signalement » classe les trois signalements du bien', async () => {
    const user = userEvent.setup();
    api.sur('POST', '/api/admin/moderation/decide-batch', ({ corps }) => ({
      data: (corps as { ids: string[] }).ids.map((id) => ({ id, ok: true, decision: 'reject', closed: [id] })),
    }));
    monter([SIGNALE]);
    await screen.findByTestId('moderation-dossier');
    await choisirMotif(user, 'Hors sujet');
    await user.click(screen.getByRole('button', { name: /Classer le signalement/ }));
    await waitFor(() => expect(api.appels('/api/admin/moderation/decide-batch')).toHaveLength(1));
    expect(api.appels('/api/admin/moderation/decide-batch')[0].corps).toEqual({
      ids: ['property_report:31', 'property_report:32', 'property_report:33'],
      decision: 'reject',
      reason_code: 'off_topic',
    });
  });

  it('n’offre que les décisions de la source, et rappelle le verrou sous « Masquer l’annonce »', async () => {
    monter([SIGNALE]);
    const decisions = await screen.findByTestId('moderation-decisions');
    expect(within(decisions).getAllByRole('button').map((b) => b.textContent?.replace(/[A-Z]$/, ''))).toEqual([
      expect.stringContaining('Masquer l’annonce'),
      expect.stringContaining('Supprimer l’annonce'),
      expect.stringContaining('Classer le signalement'),
    ]);
    expect(screen.getByTestId('moderation-pied')).toHaveTextContent('seule la plateforme peut la remettre en ligne');
  });

  it('un bien à valider : « Approuver » sans motif, « Refuser » exige le motif ; pas de « Voir sur le site » hors ligne', async () => {
    const user = userEvent.setup();
    api.sur('POST', /property(:|%3A)30\/decide$/, { data: { id: 'property:30', decision: 'approve', closed: ['property:30'] } });
    monter([A_VALIDER]);
    const dossier = await screen.findByTestId('moderation-dossier');
    expect(within(dossier).queryByRole('link', { name: /Voir sur le site/ })).toBeNull();
    expect(screen.getByRole('button', { name: /^Refuser/ })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: /^Approuver/ }));
    await waitFor(() => expect(api.appels().filter((a) => a.methode === 'POST')).toHaveLength(1));
    expect(api.appels().find((a) => a.methode === 'POST')?.corps).toEqual({ decision: 'approve' });
  });

  it('un avis n’offre ni « Refuser » ni le rappel du verrou d’annonce', async () => {
    monter([AVIS_SIGNALE], '', 'review');
    const pied = await screen.findByTestId('moderation-pied');
    expect(within(pied).queryByRole('button', { name: /Refuser/ })).toBeNull();
    expect(pied).not.toHaveTextContent('seule la plateforme');
    expect(within(pied).getByRole('button', { name: /Approuver l’avis/ })).toBeInTheDocument();
  });
});

describe('le motif', () => {
  it('le motif est exigé, puis la décision part avec lui', async () => {
    const user = userEvent.setup();
    api.sur('POST', /review(:|%3A)7\/decide$/, { data: { id: 'review:7', decision: 'hide', closed: ['review:7'] } });
    monter([AVIS_SIGNALE], '', 'review');
    await screen.findByTestId('moderation-dossier');
    expect(screen.getByRole('button', { name: /Masquer l’avis/ })).toBeDisabled();
    await choisirMotif(user, 'Spam');
    await user.click(screen.getByRole('button', { name: /Masquer l’avis/ }));
    await waitFor(() => expect(api.appels().filter((a) => a.methode === 'POST')).toHaveLength(1));
    expect(api.appels().find((a) => a.methode === 'POST')?.corps).toEqual({ decision: 'hide', reason_code: 'spam' });
  });

  it('« Autre motif » exige la précision (1 000 caractères au plus)', async () => {
    const user = userEvent.setup();
    monter([AVIS_SIGNALE], '', 'review');
    await screen.findByTestId('moderation-dossier');
    await choisirMotif(user, 'Autre motif');
    const bouton = screen.getByRole('button', { name: /Masquer l’avis/ });
    expect(bouton).toBeDisabled();
    expect(screen.getByText('Écrivez la précision pour pouvoir décider.')).toBeInTheDocument();
    const precision = screen.getByLabelText('Précision · obligatoire pour « Autre motif »');
    expect(precision).toHaveAttribute('maxlength', '1000');
    await user.type(precision, 'Propos diffamatoires');
    expect(bouton).toBeEnabled();
  });
});

/** P331.10 (TCK-3811) — la précision se garde par dossier, en mémoire de la page. */
describe('la précision tapée, d’un dossier à l’autre', () => {
  const champ = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: /^Précision/ });
  const ouvert = (cle: string) => waitFor(() => expect(screen.getByTestId('moderation-dossier')).toHaveAttribute('data-dossier', cle));
  const aller = async (user: ReturnType<typeof userEvent.setup>, sens: 'Suivant' | 'Précédent', cle: string) => {
    await user.click(screen.getByRole('button', { name: sens }));
    await ouvert(cle);
  };

  it('elle ne va pas au dossier suivant, et se retrouve au retour ; décidé, le dossier l’oublie', async () => {
    const user = userEvent.setup();
    api.sur('POST', /review(:|%3A)7\/decide$/, { data: { id: 'review:7', decision: 'hide', closed: ['review:7'] } });
    monter([AVIS_SIGNALE, AVIS_SUSPECT], '', 'review');
    await screen.findByTestId('moderation-dossier');
    await choisirMotif(user, 'Autre motif');
    await user.type(champ(), 'Propos diffamatoires');

    await aller(user, 'Suivant', AVIS_SUSPECT.key);
    expect(champ()).toHaveValue('');
    await user.type(champ(), 'Compte neuf');
    await aller(user, 'Précédent', AVIS_SIGNALE.key);
    expect(champ()).toHaveValue('Propos diffamatoires');

    await user.click(screen.getByRole('button', { name: /Masquer l’avis/ }));
    await ouvert(AVIS_SUSPECT.key);
    expect(api.appels().find((a) => a.methode === 'POST')?.corps).toMatchObject({ decision: 'hide', reason: 'Propos diffamatoires' });
    expect(champ()).toHaveValue('Compte neuf');
    await aller(user, 'Précédent', AVIS_SIGNALE.key);
    expect(champ()).toHaveValue('');
  });

  it('décidés en lot : le dossier traité l’oublie, celui qui a échoué la garde', async () => {
    const user = userEvent.setup();
    api.sur('POST', '/api/admin/moderation/decide-batch', ({ corps }) => ({
      data: (corps as { ids: string[] }).ids.map((id, i) => (i === 0 ? { id, ok: true, decision: 'hide', closed: [id] } : { id, ok: false, code: 'moderation.claimed_by_other' })),
    }));
    monter([AVIS_SIGNALE, AVIS_SUSPECT], '', 'review');
    await screen.findByTestId('moderation-dossier');
    await choisirMotif(user, 'Autre motif');
    await user.type(champ(), 'Premier');
    await aller(user, 'Suivant', AVIS_SUSPECT.key);
    await user.type(champ(), 'Second');
    await choisirMotif(user, 'Spam');

    await user.click(screen.getByRole('checkbox', { name: 'Sélectionner tous les dossiers de la page' }));
    await user.click(within(screen.getByTestId('moderation-lot')).getByRole('button', { name: 'Masquer l’avis' }));
    await user.click(within(await screen.findByTestId('moderation-bilan')).getByRole('button', { name: 'Revenir à la file' }));
    await ouvert(AVIS_SUSPECT.key);
    expect(champ()).toHaveValue('Second');
    await aller(user, 'Précédent', AVIS_SIGNALE.key);
    expect(screen.queryByDisplayValue('Premier')).toBeNull();
    expect(screen.queryByDisplayValue('Second')).toBeNull();
  });
});

describe('AC9 — la prise en charge', () => {
  it('un dossier pris par un autre : « Pris par Awa Sarr », décisions désactivées, pastille dans la liste', async () => {
    monter([PRIS_PAR_AWA]);
    expect(await screen.findByTestId('dossier-subject:property:40')).toHaveTextContent('Pris par Awa');
    expect(screen.getByTestId('moderation-prise')).toHaveTextContent(/Pris par Awa Sarr · \d\d:\d\d/);
    expect(screen.queryByRole('button', { name: 'Prendre en charge' })).toBeNull();
    for (const bouton of within(screen.getByTestId('moderation-decisions')).getAllByRole('button')) expect(bouton).toBeDisabled();
  });

  it('un 409 `moderation.claimed_by_other` à la décision dit le message du front, jamais la prose de l’API', async () => {
    const user = userEvent.setup();
    api.refuser('POST', /review(:|%3A)7\/decide$/, 409, { code: 'moderation.claimed_by_other', message: 'BRUT de l’API' });
    monter([AVIS_SIGNALE], '', 'review');
    await screen.findByTestId('moderation-dossier');
    await user.click(screen.getByRole('button', { name: /Approuver l’avis/ }));
    const erreur = await screen.findByTestId('moderation-erreur');
    expect(erreur).toHaveTextContent('Ce dossier est pris en charge par un autre modérateur');
    expect(erreur).not.toHaveTextContent('BRUT');
  });

  it('prendre en charge par la clé du dossier, puis rendre', async () => {
    const user = userEvent.setup();
    let prise = false;
    api.sur('GET', '/api/admin/moderation/dossiers', () =>
      page([{ ...AVIS_SIGNALE, claim: prise ? { by: { id: 1, name: 'Moi' }, claimed_at: new Date().toISOString(), expires_at: new Date(Date.now() + 600_000).toISOString() } : null }]),
    );
    api.sur('POST', /subject(:|%3A)review(:|%3A)7\/claim$/, () => {
      prise = true;
      return { data: {} };
    });
    api.sur('DELETE', /subject(:|%3A)review(:|%3A)7\/claim$/, () => {
      prise = false;
      return null;
    });
    rendre(<FileDeModeration onglet="review" />, { compte: COMPTE, gestes: SUPER, url: '' });
    await user.click(await screen.findByRole('button', { name: 'Prendre en charge' }));
    await waitFor(() => expect(screen.getByTestId('moderation-prise')).toHaveTextContent(/Vous l’avez pris en charge/));
    await user.click(screen.getByRole('button', { name: 'Rendre' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Prendre en charge' })).toBeInTheDocument());
    expect(api.appels().filter((a) => a.methode !== 'GET').map((a) => a.methode)).toEqual(['POST', 'DELETE']);
  });
});

describe('la liste', () => {
  it('l’âge du serveur (ancien en avertissement), la source et l’agence', async () => {
    monter([SIGNALE, A_VALIDER]);
    const ancien = await screen.findByTestId('dossier-subject:property:20');
    expect(ancien).toHaveTextContent('Signalé ×3');
    expect(ancien).toHaveTextContent('Saint-Louis Habitat');
    expect(within(ancien).getByText('9 j')).toHaveClass('text-warning');
    expect(within(screen.getByTestId('dossier-subject:property:30')).getByText('2 j')).not.toHaveClass('text-warning');
    expect(screen.getByTestId('moderation-pagination')).toHaveTextContent('1–2 sur 2');
  });
});

describe('l’aide du clavier ne promet que les lettres du dossier', () => {
  it('un avis : A et M, pas « C classer » ; un signalement : M et C, pas « A approuver »', async () => {
    const { unmount } = monter([AVIS_SIGNALE], '', 'review');
    expect(await screen.findByText('↑ ↓ élément suivant · A approuver · M masquer')).toBeInTheDocument();
    unmount();
    monter([SIGNALE]);
    expect(await screen.findByText('↑ ↓ élément suivant · M masquer · C classer')).toBeInTheDocument();
  });
});

describe('AC10 — au téléphone, le motif s’ouvre en feuille du bas', () => {
  it('« Masquer » ouvre la feuille ; motif choisi, la décision part de la feuille, puis retour à la liste', async () => {
    const user = userEvent.setup();
    vi.spyOn(window, 'matchMedia').mockImplementation((requete: string) => ({
      matches: requete.includes('48rem'),
      media: requete,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    }));
    api.sur('POST', /review(:|%3A)7\/decide$/, { data: { id: 'review:7', decision: 'hide', closed: ['review:7'] } });
    monter([AVIS_SIGNALE], 'dossier=subject%3Areview%3A7', 'review');
    const dossier = await screen.findByTestId('moderation-dossier');
    await user.click(within(screen.getByTestId('moderation-decisions')).getByRole('button', { name: /Masquer/ }));

    const feuille = await screen.findByRole('dialog', { name: 'Masquer l’avis' });
    expect(api.appels().filter((a) => a.methode === 'POST')).toEqual([]);
    const confirmer = within(feuille).getByRole('button', { name: 'Masquer l’avis' });
    expect(confirmer).toBeDisabled();
    // Au téléphone, le motif est une liste de boutons radio (maquette `CorpsRetrait`), pas un sélecteur.
    expect(within(feuille).queryByRole('combobox')).toBeNull();
    await user.click(within(within(feuille).getByRole('group', { name: 'Motif' })).getByRole('radio', { name: 'Spam' }));
    await user.click(confirmer);
    await waitFor(() => expect(api.appels().filter((a) => a.methode === 'POST')).toHaveLength(1));
    expect(api.appels().find((a) => a.methode === 'POST')?.corps).toEqual({ decision: 'hide', reason_code: 'spam' });
    // Hors « une à la fois », le téléphone revient à la liste : le dossier quitte l’URL.
    await waitFor(() => expect(navigationDeTest.requete()).toBe(''));
    expect(dossier.closest('aside')).toHaveClass('hidden');
    vi.restoreAllMocks();
  });
});

describe('clôture du 2026-12-04 — au téléphone, le dossier ouvert depuis la file est une entrée d’historique', () => {
  it('ouvrir depuis la liste empile une entrée (la flèche de la barre et le retour système rendent la file) ; « Suivant » la remplace', async () => {
    const user = userEvent.setup();
    vi.spyOn(window, 'matchMedia').mockImplementation((requete: string) => ({
      matches: requete.includes('48rem'),
      media: requete,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    }));
    const empiler = vi.spyOn(window.history, 'pushState');
    monter([DOUBLON, SIGNALE]);
    const ligne = await screen.findByTestId('dossier-subject:property:12');
    await user.click(within(ligne).getByRole('button'));
    await waitFor(() => expect(navigationDeTest.requete()).toBe('dossier=subject%3Aproperty%3A12'));
    expect(empiler).toHaveBeenCalledTimes(1);

    const dossier = await screen.findByTestId('moderation-dossier');
    // La barre de la coque porte « ← » et la nature : celle du dossier ne vit plus qu'au panneau de la tablette.
    expect(within(dossier).getByRole('button', { name: 'Retour à la file' }).parentElement).toHaveClass('hidden', 'md:flex');
    await user.click(within(dossier).getByRole('button', { name: /Suivant/ }));
    await waitFor(() => expect(navigationDeTest.requete()).toContain('dossier=subject%3Aproperty%3A'));
    expect(navigationDeTest.requete()).not.toContain('%3A12');
    expect(empiler).toHaveBeenCalledTimes(1);
    vi.restoreAllMocks();
  });
});

describe('TCK-3674 — un avis masqué se republie, et rien d’autre', () => {
  const MASQUES = 'filter%5Bstatus%5D=hidden';

  it('le filtre « Masqué » le montre ; « Republier l’avis » attend un motif, puis part avec lui', async () => {
    const user = userEvent.setup();
    api.sur('POST', /\/decide$/, { data: { id: 'review:9', decision: 'republish', closed: ['review:9'] } });
    monter([AVIS_MASQUE], MASQUES, 'review');

    const dossier = await screen.findByTestId('moderation-dossier');
    expect(api.appels('/api/admin/moderation/dossiers')[0].requete.get('filter[status]')).toBe('hidden');
    expect(await screen.findByTestId('dossier-subject:review:9')).toHaveTextContent('Masqué');
    expect(dossier).toHaveTextContent('Masqué depuis 12 jours');
    expect(within(within(dossier).getByTestId('moderation-decisions')).getAllByRole('button')).toHaveLength(1);
    // Ni prise en charge (l'avis n'attend personne), ni motif codé, ni lot.
    expect(screen.queryByTestId('moderation-prise')).toBeNull();
    expect(within(dossier).queryByRole('combobox', { name: 'Motif' })).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();

    const bouton = within(dossier).getByRole('button', { name: /Republier l’avis/ });
    expect(bouton).toBeDisabled();
    await user.type(within(dossier).getByRole('textbox', { name: /Motif de la republication/ }), ' Masqué à tort. ');
    await user.click(bouton);

    await waitFor(() => expect(api.appels().filter((a) => a.methode === 'POST')).toHaveLength(1));
    const appel = api.appels().find((a) => a.methode === 'POST');
    expect(appel?.chemin).toMatch(/review(:|%3A)9\/decide$/);
    expect(appel?.corps).toEqual({ decision: 'republish', reason: 'Masqué à tort.' });
    expect(await screen.findByTestId('moderation-rendue')).toHaveTextContent('Republié');
  });

  it('au téléphone, la feuille demande le même motif écrit', async () => {
    const user = userEvent.setup();
    vi.spyOn(window, 'matchMedia').mockImplementation((requete: string) => ({
      matches: requete.includes('48rem'),
      media: requete,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    }));
    monter([AVIS_MASQUE], `${MASQUES}&dossier=subject%3Areview%3A9`, 'review');
    await screen.findByTestId('moderation-dossier');
    await user.click(within(screen.getByTestId('moderation-decisions')).getByRole('button', { name: /Republier/ }));

    const feuille = await screen.findByRole('dialog', { name: 'Republier l’avis' });
    expect(within(feuille).queryByRole('radio')).toBeNull();
    const confirmer = within(feuille).getByRole('button', { name: 'Republier l’avis' });
    expect(confirmer).toBeDisabled();
    await user.type(within(feuille).getByRole('textbox', { name: /Motif de la republication/ }), 'Erreur');
    expect(confirmer).toBeEnabled();
    vi.restoreAllMocks();
  });

  it('sans avis masqué, l’écran le dit', async () => {
    monter([], MASQUES, 'review');
    expect(await screen.findByText('Aucun avis masqué.')).toBeInTheDocument();
  });
});
