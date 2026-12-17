import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import fr from '@/messages/fr.json';

import { PanneauDuLabo } from '../PanneauDuLabo';
import { CLE_ETAT, CLE_FEUILLE, ID_FEUILLE, scriptDuLaboDePalettes } from '../stockage';

/**
 * TCK-3094 — le panneau du labo. Il ne lit aucun contexte (libellés en props, `localStorage`) : il se monte nu.
 */
const libelles = fr.laboDePalettes;

function feuille() {
  return document.getElementById(ID_FEUILLE);
}

describe('PanneauDuLabo', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => feuille()?.remove());

  it('se montre réduit, en pastille, puis se déplie au clic', () => {
    render(<PanneauDuLabo libelles={libelles} />);
    fireEvent.click(screen.getByRole('button', { name: libelles.ouvrir }));
    expect(screen.getByRole('dialog', { name: libelles.titre })).toBeInTheDocument();
    expect(screen.getAllByRole('radio')).toHaveLength(7); // six palettes + la palette personnelle
  });

  it('choisir Airbnb pose la feuille, la mémorise pour le <head>, et « Charte d’origine » la retire', () => {
    localStorage.setItem(CLE_ETAT, JSON.stringify({ replie: false }));
    render(<PanneauDuLabo libelles={libelles} />);
    expect(feuille()).toBeNull();

    fireEvent.click(screen.getByRole('radio', { name: /Airbnb/ }));
    expect(feuille()?.textContent).toContain('--primary: #ff385c;');
    expect(localStorage.getItem(CLE_FEUILLE)).toContain('--primary: #ff385c;');
    expect(JSON.parse(localStorage.getItem(CLE_ETAT)!).choix).toBe('airbnb');

    fireEvent.click(screen.getByRole('button', { name: libelles.reinitialiser }));
    expect(feuille()).toBeNull();
    expect(localStorage.getItem(CLE_FEUILLE)).toBeNull();
  });

  it('maintenir l’œil neutralise la feuille le temps de l’appui', () => {
    localStorage.setItem(CLE_ETAT, JSON.stringify({ replie: false, choix: 'stripe' }));
    render(<PanneauDuLabo libelles={libelles} />);
    const oeil = screen.getByRole('button', { name: libelles.original });
    fireEvent.pointerDown(oeil);
    expect(feuille()?.getAttribute('media')).toBe('not all');
    fireEvent.pointerUp(oeil);
    expect(feuille()?.hasAttribute('media')).toBe(false);
  });

  it('un code hexadécimal saisi bascule sur « Ma palette » et s’applique', () => {
    localStorage.setItem(CLE_ETAT, JSON.stringify({ replie: false }));
    render(<PanneauDuLabo libelles={libelles} />);
    fireEvent.change(screen.getByLabelText(libelles.champs.primaire), { target: { value: '#123abc' } });
    expect(screen.getByRole('radio', { name: new RegExp(libelles.maPalette) })).toHaveAttribute('aria-checked', 'true');
    expect(feuille()?.textContent).toContain('--primary: #123abc;');
  });

  it('un code invalide ne s’applique pas', () => {
    localStorage.setItem(CLE_ETAT, JSON.stringify({ replie: false }));
    render(<PanneauDuLabo libelles={libelles} />);
    const champ = screen.getByLabelText(libelles.champs.primaire);
    fireEvent.change(champ, { target: { value: '#12' } });
    expect(champ).toHaveAttribute('aria-invalid', 'true');
    expect(feuille()).toBeNull();
  });

  it('Alt + P réduit et déplie', () => {
    localStorage.setItem(CLE_ETAT, JSON.stringify({ replie: false }));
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
});

describe('le script du <head>', () => {
  afterEach(() => {
    localStorage.clear();
    feuille()?.remove();
  });

  it('repose la feuille mémorisée avant toute hydratation', () => {
    localStorage.setItem(CLE_FEUILLE, 'html:root { --primary: #ff385c; }');
    new Function(scriptDuLaboDePalettes())();
    expect(feuille()?.textContent).toBe('html:root { --primary: #ff385c; }');
  });

  it('ne fait rien sans feuille mémorisée', () => {
    new Function(scriptDuLaboDePalettes())();
    expect(feuille()).toBeNull();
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
