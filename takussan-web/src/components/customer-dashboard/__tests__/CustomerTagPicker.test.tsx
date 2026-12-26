import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';

import {
  CustomerTagPicker,
  CustomerTagChips,
} from '../CustomerTagPicker';
import { withIntl } from '@/test/intl';
import { avecRequetes } from '@/test/requetes';

const mockAttach = vi.fn();
const mockDetach = vi.fn();

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('@/app/actions/dashboard-customers', () => ({
  attachCustomerTagsAction: (...args: unknown[]) => mockAttach(...args),
  detachCustomerTagAction: (...args: unknown[]) => mockDetach(...args),
}));

// Le slug d'une étiquette saisie par l'agence est suffixé (`CustomerTagController::store`) : `vip`
// tout court est celui du catalogue CRM, qui se traduit (TCK-922).
function makeTag(id: number, name: string) {
  return { id, name, slug: `${name}-x1`, color: null };
}

describe('CustomerTagChips', () => {
  it('renders nothing when tags is empty', () => {
    const { container } = render(avecRequetes(withIntl(<CustomerTagChips tags={[]} />)));
    expect(container.firstChild).toBeNull();
  });

  it('renders tag chips', () => {
    render(avecRequetes(withIntl(<CustomerTagChips tags={[makeTag(1, 'vip'), makeTag(2, 'prospect')]} />)));
    expect(screen.getByText('vip')).toBeTruthy();
    expect(screen.getByText('prospect')).toBeTruthy();
  });

  it('calls onTagClick when chip is clicked', () => {
    const handler = vi.fn();
    render(avecRequetes(withIntl(
      <CustomerTagChips tags={[makeTag(1, 'vip')]} onTagClick={handler} />,
    )));
    fireEvent.click(screen.getByText('vip'));
    expect(handler).toHaveBeenCalledWith('vip');
  });
});

describe('CustomerTagPicker', () => {
  beforeEach(() => {
    mockAttach.mockReset();
    mockDetach.mockReset();
  });

  it('renders initial tags with remove buttons', () => {
    render(avecRequetes(withIntl(
      <CustomerTagPicker
        customerId={1}
        initialTags={[makeTag(1, 'vip'), makeTag(2, 'prospect')]}
      />,
    )));
    expect(screen.getByText('vip')).toBeTruthy();
    expect(screen.getByText('prospect')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /Retirer/ })).toHaveLength(2);
  });

  it('attaches a new tag on Enter', async () => {
    mockAttach.mockResolvedValue({ ok: true, data: [makeTag(1, 'vip'), makeTag(3, 'new')] });

    render(avecRequetes(withIntl(
      <CustomerTagPicker
        customerId={1}
        initialTags={[makeTag(1, 'vip')]}
      />,
    )));

    const input = screen.getByPlaceholderText('Ajouter une étiquette…');
    fireEvent.change(input, { target: { value: 'new' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    await waitFor(() => expect(mockAttach).toHaveBeenCalledWith(1, ['new'], null));
    await waitFor(() => expect(screen.getByText('new')).toBeTruthy());
  });

  it('attaches a new tag on comma key', async () => {
    mockAttach.mockResolvedValue({ ok: true, data: [makeTag(3, 'tagname')] });

    render(avecRequetes(withIntl(<CustomerTagPicker customerId={1} initialTags={[]} />)));

    const input = screen.getByPlaceholderText('Ajouter une étiquette…');
    fireEvent.change(input, { target: { value: 'tagname' } });
    fireEvent.keyDown(input, { key: ',' });

    await waitFor(() => expect(mockAttach).toHaveBeenCalledWith(1, ['tagname'], null));
  });

  it('detaches a tag when X is clicked', async () => {
    mockDetach.mockResolvedValue({ ok: true });

    render(avecRequetes(withIntl(
      <CustomerTagPicker customerId={1} initialTags={[makeTag(42, 'vip')]} />,
    )));

    fireEvent.click(screen.getByRole('button', { name: 'Retirer l’étiquette vip' }));

    await waitFor(() => expect(mockDetach).toHaveBeenCalledWith(1, 42, null));
    await waitFor(() => expect(screen.queryByText('vip')).toBeNull());
  });

  it('shows error message on attach failure', async () => {
    mockAttach.mockResolvedValue({ ok: false, message: 'Max 10 tags atteint.' });

    render(avecRequetes(withIntl(<CustomerTagPicker customerId={1} initialTags={[]} />)));

    const input = screen.getByPlaceholderText('Ajouter une étiquette…');
    fireEvent.change(input, { target: { value: 'overflowing' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    await waitFor(() =>
      expect(screen.getByText('Max 10 tags atteint.')).toBeTruthy(),
    );
  });

  it('disables input when 10 tags are present', () => {
    const tenTags = Array.from({ length: 10 }, (_, i) => makeTag(i + 1, `tag${i + 1}`));
    render(avecRequetes(withIntl(<CustomerTagPicker customerId={1} initialTags={tenTags} />)));
    const input = screen.getByPlaceholderText('10 étiquettes au plus');
    expect((input as HTMLInputElement).disabled).toBe(true);
  });

  it('shows autocomplete suggestions matching input', async () => {
    render(avecRequetes(withIntl(
      <CustomerTagPicker
        customerId={1}
        initialTags={[]}
        suggestions={[
          { id: 10, name: 'vip', color: null },
          { id: 11, name: 'prospect', color: null },
        ]}
      />,
    )));

    const input = screen.getByPlaceholderText('Ajouter une étiquette…');
    await act(async () => {
      fireEvent.change(input, { target: { value: 'v' } });
    });

    expect(screen.queryByRole('listbox')).toBeTruthy();
    expect(screen.queryByText('vip')).toBeTruthy();
    expect(screen.queryByText('prospect')).toBeNull();
  });
});
