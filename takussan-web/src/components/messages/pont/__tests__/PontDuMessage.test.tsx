/** Sous un message du personnel : par où il est parti, destinataire par destinataire (ADR-0132 § 4). */
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { rendre } from '@/test/rendu';
import type { Message } from '@/types/message';
import { PontDuMessage } from '../ElementsDuPont';

const NOMS = { 7: 'Awa Diop' };
const message = (cles: Partial<Message>): Message =>
  ({ id: 1, conversation_id: 3, sender_id: 2, content: 'Le plombier passe jeudi.', type: 'text', attachments: [], created_at: '2026-12-23T23:30:00Z', channel: 'app', ...cles }) as Message;
const nonRelaye = (user_id: number, channel: string) => ({ user_id, channel, form: null, status: 'non_relaye', at: '2026-12-23T23:30:00Z' });
const relais = (status: string) => [{ user_id: 7, channel: 'sms', form: 'sms', status, at: '2026-12-23T23:30:00Z' }];

describe('TCK-3109 — un SMS retenu pour la nuit', () => {
  it('« Partira à la fin de la nuit », sans l’heure à laquelle il a été écrit', () => {
    rendre(<PontDuMessage message={message({ relays: relais('programme') })} noms={NOMS} />);
    expect(screen.getByTestId('etat-du-relais').textContent).toBe('Partira à la fin de la nuit');
    expect(screen.getByTestId('etat-du-relais').dataset.tone).toBe('neutral');
    expect(screen.getByTestId('relais').textContent).toBe('Awa Diop par SMSPartira à la fin de la nuit');
  });

  it('parti au matin : son état réel, avec son heure', () => {
    rendre(<PontDuMessage message={message({ relays: relais('envoye') })} noms={NOMS} />);
    expect(screen.getByTestId('relais').textContent).toMatch(/envoyé· 23[:h ]/);
  });
});

describe('TCK-3111 — une pièce envoyée à une personne jointe', () => {
  it('« Pièce visible dans Takussan seulement », une fois par canal, sans nommer personne', () => {
    rendre(<PontDuMessage message={message({ type: 'image', relays: [nonRelaye(7, 'whatsapp'), nonRelaye(8, 'whatsapp')] })} noms={NOMS} />);
    expect(screen.getByTestId('pont-du-message').textContent).toBe('Pièce visible dans Takussan seulement, non envoyée par WhatsApp');
  });

  it('rien pour un lecteur qui ne reçoit pas la clé, ni quand personne n’est joint', () => {
    rendre(<><PontDuMessage message={message({ type: 'image' })} noms={NOMS} /><PontDuMessage message={message({ type: 'image', relays: [] })} noms={NOMS} /></>);
    expect(screen.queryByTestId('pont-du-message')).toBeNull();
  });
});
