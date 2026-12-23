/**
 * Angle 252 (P252.01, .04, .06, .08) — un fil à deux, tenu par un petit serveur en mémoire derrière `doublerLApi()` :
 * les vraies requêtes de `ChatView` le lisent, l'écrivent et le marquent lu. Moi : 1 ; l'autre : 9 ; le fil : 7.
 */
import { ApiError } from '@/lib/api';
import type { ApiSimulee } from '@/test/api-simulee';

export const FIL = 7;
export const MOI = 1;
export const AUTRE = 9;

export interface MessageServi {
  readonly id: number;
  readonly conversation_id: number;
  readonly sender_id: number;
  content: string;
  readonly type: 'text';
  readonly attachments: readonly never[];
  readonly created_at: string;
  readonly updated_at: string;
  readonly read_by_recipient: boolean | null;
}

/** Un message du fil, une seconde après le précédent. `read_by_recipient` nul : aucune coche n'est attendue. */
export function message(id: number, auteur: number, content: string): MessageServi {
  const heure = new Date(Date.UTC(2026, 11, 22, 9, 0, id)).toISOString();
  return { id, conversation_id: FIL, sender_id: auteur, content, type: 'text', attachments: [], created_at: heure, updated_at: heure, read_by_recipient: null };
}

export interface FilSimule {
  messages: MessageServi[];
  /** L'API refuse tout le fil : le lecteur n'en est plus participant. */
  refuse: boolean;
  /** Le temps que met le détail du fil à répondre : ce que l'écran montre pendant une relecture. */
  latenceDuDetail: number;
  /** Joué au serveur juste avant l'écriture d'un envoi : ce qui arrive entre le dernier relevé et lui. */
  avantLEnvoi: () => void;
  prochainId: number;
}

export function servirLeFil(api: ApiSimulee, messages: MessageServi[]): FilSimule {
  const fil: FilSimule = { messages, refuse: false, latenceDuDetail: 0, avantLEnvoi: () => {}, prochainId: 0 };
  const ouRefus = <T extends object>(corps: T): T => {
    if (fil.refuse) throw new ApiError(403, { code: 'forbidden', message: 'Refusé.' });
    return corps;
  };

  api.parDefaut({ data: [], meta: { total: 0 } });
  api.sur('GET', `/api/conversations/${FIL}`, async () => {
    if (fil.latenceDuDetail > 0) await new Promise((r) => setTimeout(r, fil.latenceDuDetail));
    return ouRefus({
      data: {
        id: FIL,
        type: 'direct',
        abilities: { can_send_message: true },
        participants: [
          { user_id: MOI, left_at: null, role: 'member', is_muted: false, last_read_at: null, user: { id: MOI, full_name: 'Awa Ndiaye' } },
          { user_id: AUTRE, left_at: null, role: 'member', is_muted: false, last_read_at: null, user: { id: AUTRE, full_name: 'Fatou Wade' } },
        ],
      },
    });
  });
  api.sur('GET', `/api/conversations/${FIL}/context`, () => ouRefus({ data: {} }));
  api.sur('GET', `/api/conversations/${FIL}/messages`, ({ requete }) => {
    const apres = requete.get('after_id');
    const croissants = [...fil.messages].sort((a, b) => a.id - b.id);
    return ouRefus({
      data: apres !== null ? croissants.filter((m) => m.id > Number(apres)) : croissants.reverse(),
      meta: { has_more: false },
    });
  });
  api.sur('POST', `/api/conversations/${FIL}/messages`, ({ corps }) => {
    ouRefus({});
    fil.avantLEnvoi();
    const ecrit = message(fil.prochainId, MOI, (corps as { content: string }).content);
    fil.messages.push(ecrit);
    return { data: ecrit };
  });
  api.sur('PUT', `/api/conversations/${FIL}/read`, () => ouRefus({ data: { conversation_id: FIL } }));
  return fil;
}
