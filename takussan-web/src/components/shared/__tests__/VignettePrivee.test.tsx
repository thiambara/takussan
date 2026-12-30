/** TCK-3435 (P289.08) — le repli commun des vignettes privées vers l'original. */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { VignettePrivee } from '../VignettePrivee';

const image = () => screen.getByRole('img', { name: 'Fuite' });

describe('VignettePrivee', () => {
  it('en échec, essaie l’original une seule fois', () => {
    render(<VignettePrivee vignette="/v?s=1" original="/o?s=1" alt="Fuite" className="size-full" />);
    expect(image()).toHaveAttribute('src', '/v?s=1');
    expect(image()).toHaveClass('size-full');

    fireEvent.error(image());
    expect(image()).toHaveAttribute('src', '/o?s=1');
    fireEvent.error(image());
    expect(image()).toHaveAttribute('src', '/o?s=1');
  });

  it('sans vignette, l’original d’emblée', () => {
    render(<VignettePrivee vignette={null} original="/o?s=1" alt="Fuite" />);
    expect(image()).toHaveAttribute('src', '/o?s=1');
  });

  it('une URL renouvelée fait réessayer la vignette', () => {
    const { rerender } = render(<VignettePrivee vignette="/v?s=1" original="/o?s=1" alt="Fuite" />);
    fireEvent.error(image());
    rerender(<VignettePrivee vignette="/v?s=2" original="/o?s=2" alt="Fuite" />);
    expect(image()).toHaveAttribute('src', '/v?s=2');
  });
});
