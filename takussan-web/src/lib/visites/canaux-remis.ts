/** TCK-2883 — les canaux externes par lesquels le visiteur a été prévenu. */
export interface CanauxRemis {
  readonly sms: boolean;
  readonly email: boolean;
  readonly whatsapp: boolean;
}

/**
 * TCK-2883 — `notification` de `POST /api/property-visits` (TCK-2871) en canaux remis. Le SMS se lit
 * sur `notification.sms` (non nul = remis, repli d'un WhatsApp inéligible compris), JAMAIS sur
 * `channels` seul : un SMS retenu par la borne y figure encore. WhatsApp : `channels` sans SMS remis.
 * `null` sans `notification` lisible.
 */
export function canauxRemis(reponse: unknown): CanauxRemis | null {
  const n = (reponse as { notification?: unknown } | null)?.notification;
  if (!n || typeof n !== 'object') return null;
  const { channels, sms } = n as { channels?: unknown; sms?: unknown };
  if (!Array.isArray(channels)) return null;
  const smsRemis = Boolean(sms && typeof sms === 'object');
  return { sms: smsRemis, email: channels.includes('email'), whatsapp: !smsRemis && channels.includes('whatsapp') };
}
