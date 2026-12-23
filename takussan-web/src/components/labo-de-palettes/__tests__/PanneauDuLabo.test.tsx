import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import fr from '@/messages/fr.json';

import { PanneauDuLabo } from '../PanneauDuLabo';
import { REGLAGES_CHARTE } from '../reglages';
import {
  CLE_ETAT,
  CLE_ETAT_V1,
  CLE_FEUILLE,
  CLE_POLICES,
  encoderLesReglages,
  ID_FEUILLE,
  ID_POLICES,
  scriptDuLaboDePalettes,
} from '../stockage';

/**
 * TCK-3094, TCK-3095 — le panneau du labo. Il ne lit aucun contexte (libellés en props, `localStorage`) : il se monte
 * nu. jsdom ne charge pas les feuilles du site : le relevé est vide, seuls les couleurs et les polices s'y écrivent ;
 * le relevé et la réécriture des jetons sont éprouvés sur des règles doublées (`reglages.test.ts`), et au navigateur.
 */
const libelles = fr.laboDePalettes;

const feuille = () => document.getElementById(ID_FEUILLE);
const lienDesPolices = () => document.getElementById(ID_POLICES);
const ouvert = (etat: Record<string, unknown> = {}) => localStorage.setItem(CLE_ETAT, JSON.stringify({ replie: false, ...etat }));

describe('PanneauDuLabo', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    feuille()?.remove();
    lienDesPolices()?.remove();
    window.history.replaceState(null, '', '/');
  });

  it('se montre réduit, en pastille, puis se déplie sur les thèmes', () => {
    render(<PanneauDuLabo libelles={libelles} />);
    fireEvent.click(screen.getByRole('button', { name: libelles.ouvrir }));
    expect(screen.getByRole('dialog', { name: libelles.titre })).toBeInTheDocument();
    expect(screen.getAllByRole('tab')).toHaveLength(4);
    expect(screen.getAllByRole('radio')).toHaveLength(6); // les six thèmes
    expect(screen.getByRole('radio', { name: /Takussan/ })).toHaveAttribute('aria-checked', 'true');
  });

  it('un thème pose couleurs ET polices, et « Charte d’origine » retire tout', () => {
    ouvert();
    render(<PanneauDuLabo libelles={libelles} />);
    fireEvent.click(screen.getByRole('radio', { name: /Airbnb/ }));

    expect(feuille()?.textContent).toContain('--primary: #ff385c;');
    expect(feuille()?.textContent).toContain('"Nunito Sans"');
    expect(lienDesPolices()?.getAttribute('href')).toContain('family=Nunito+Sans');
    expect(localStorage.getItem(CLE_FEUILLE)).toContain('--primary: #ff385c;');
    expect(localStorage.getItem(CLE_POLICES)).toContain('Nunito+Sans');
    expect(JSON.parse(localStorage.getItem(CLE_ETAT)!).theme).toBe('airbnb');

    fireEvent.click(screen.getByRole('button', { name: libelles.reinitialiser }));
    expect(feuille()).toBeNull();
    expect(lienDesPolices()).toBeNull();
    expect(localStorage.getItem(CLE_FEUILLE)).toBeNull();
    expect(localStorage.getItem(CLE_POLICES)).toBeNull();
  });

  it('chaque axe se change seul : les couleurs d’Apple avec la police Fraunces', () => {
    ouvert();
    render(<PanneauDuLabo libelles={libelles} />);
    fireEvent.click(screen.getByRole('radio', { name: /Apple/ }));
    fireEvent.click(screen.getByRole('tab', { name: libelles.onglets.typographie }));
    fireEvent.click(screen.getAllByRole('radio', { name: 'Fraunces' })[0]!);

    expect(feuille()?.textContent).toContain('--primary: #0066cc;');
    expect(feuille()?.textContent).toContain('--font-bricolage: "Fraunces"');
    // Le thème n'est plus intact : la pastille dit « Sur mesure ».
    fireEvent.click(screen.getByRole('button', { name: libelles.reduire }));
    expect(screen.getByRole('button', { name: libelles.ouvrir })).toHaveTextContent(libelles.surMesure);
  });

  it('maintenir l’œil neutralise la feuille le temps de l’appui', () => {
    ouvert({ reglages: { ...REGLAGES_CHARTE, couleurs: { choix: 'stripe' } } });
    render(<PanneauDuLabo libelles={libelles} />);
    const oeil = screen.getByRole('button', { name: libelles.original });
    fireEvent.pointerDown(oeil);
    expect(feuille()?.getAttribute('media')).toBe('not all');
    fireEvent.pointerUp(oeil);
    expect(feuille()?.hasAttribute('media')).toBe(false);
  });

  it('un code hexadécimal saisi bascule sur « Ma palette » et s’applique ; un code invalide non', () => {
    ouvert({ onglet: 'couleurs' });
    render(<PanneauDuLabo libelles={libelles} />);
    const champ = screen.getByLabelText(libelles.champs.primaire);
    fireEvent.change(champ, { target: { value: '#12' } });
    expect(champ).toHaveAttribute('aria-invalid', 'true');
    expect(feuille()).toBeNull();

    fireEvent.change(champ, { target: { value: '#123abc' } });
    expect(screen.getByRole('radio', { name: new RegExp(libelles.maPalette) })).toHaveAttribute('aria-checked', 'true');
    expect(feuille()?.textContent).toContain('--primary: #123abc;');
  });

  it('les onglets se parcourent aux flèches', () => {
    ouvert();
    render(<PanneauDuLabo libelles={libelles} />);
    fireEvent.keyDown(screen.getByRole('tab', { name: libelles.onglets.themes }), { key: 'ArrowLeft' });
    expect(screen.getByRole('tab', { name: libelles.onglets.forme })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByLabelText(libelles.forme.densite)).toBeInTheDocument();
  });

  it('Alt + P réduit et déplie', () => {
    ouvert();
    render(<PanneauDuLabo libelles={libelles} />);
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { altKey: true, code: 'KeyP' }));
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', { name: libelles.ouvrir })).toBeInTheDocument();
  });

  it('un état abîmé dans le stockage retombe sur la charte, réduit', () => {
    localStorage.setItem(CLE_ETAT, '{pas du json');
    render(<PanneauDuLabo libelles={libelles} />);
    expect(screen.getByRole('button', { name: libelles.ouvrir })).toBeInTheDocument();
    expect(feuille()).toBeNull();
  });

  it('relit le choix de la première version (couleurs seules)', () => {
    localStorage.setItem(CLE_ETAT_V1, JSON.stringify({ choix: 'linear', replie: true }));
    render(<PanneauDuLabo libelles={libelles} />);
    expect(feuille()?.textContent).toContain('--primary: #5e6ad2;');
  });

  it('un lien partagé applique ses réglages, ouvre le panneau, et s’efface de l’adresse', () => {
    const code = encoderLesReglages({ ...REGLAGES_CHARTE, couleurs: { choix: 'revolut', perso: REGLAGES_CHARTE.couleurs.perso } });
    window.history.replaceState(null, '', `/fr?labo=${code}&q=dakar`);
    render(<PanneauDuLabo libelles={libelles} />);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(feuille()?.textContent).toContain('--primary: #191c1f;');
    expect(window.location.search).toBe('?q=dakar');
  });

  it('un lien partagé abîmé n’applique rien', () => {
    window.history.replaceState(null, '', '/fr?labo=%%%pas-un-code');
    render(<PanneauDuLabo libelles={libelles} />);
    expect(feuille()).toBeNull();
  });
});

describe('le script du <head>', () => {
  afterEach(() => {
    localStorage.clear();
    feuille()?.remove();
    lienDesPolices()?.remove();
  });

  it('repose la feuille et les polices mémorisées avant toute hydratation', () => {
    localStorage.setItem(CLE_FEUILLE, 'html:root { --primary: #ff385c; }');
    localStorage.setItem(CLE_POLICES, 'https://fonts.googleapis.com/css2?family=Inter&display=swap');
    new Function(scriptDuLaboDePalettes())();
    expect(feuille()?.textContent).toBe('html:root { --primary: #ff385c; }');
    expect(lienDesPolices()?.getAttribute('href')).toBe('https://fonts.googleapis.com/css2?family=Inter&display=swap');
  });

  it('ne fait rien sans rien de mémorisé', () => {
    new Function(scriptDuLaboDePalettes())();
    expect(feuille()).toBeNull();
    expect(lienDesPolices()).toBeNull();
  });
});

describe('stockage refusé', () => {
  it('le panneau se monte quand même, sans mémoire', () => {
    const original = Object.getOwnPropertyDescriptor(window, 'localStorage')!;
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        throw new DOMException('refusé', 'SecurityError');
      },
    });
    try {
      render(<PanneauDuLabo libelles={libelles} />);
      fireEvent.click(screen.getByRole('button', { name: libelles.ouvrir }));
      fireEvent.click(screen.getByRole('radio', { name: /Apple/ }));
      expect(feuille()?.textContent).toContain('--primary: #0066cc;');
    } finally {
      Object.defineProperty(window, 'localStorage', original);
    }
  });
});
