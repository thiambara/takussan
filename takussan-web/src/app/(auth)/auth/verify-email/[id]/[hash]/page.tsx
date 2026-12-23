import { getToken } from '@/lib/session';

import { ConfirmerLAdresse } from './ConfirmerLAdresse';

type Props = {
  params: Promise<{ id: string; hash: string }>;
  searchParams: Promise<Record<string, string>>;
};

/**
 * TCK-3184 (P264.04) — la page du lien n'écrit RIEN à son rendu : une passerelle de messagerie qui ouvre le lien
 * pour l'inspecter vérifiait l'adresse à la place de son titulaire. La confirmation part du bouton de
 * {@link ConfirmerLAdresse}.
 *
 * TCK-624 — le lien se vérifie SANS session : on l'ouvre là où la boîte est relevée, souvent un autre appareil que
 * celui de l'inscription. La signature et le hash de l'adresse font la preuve, côté API.
 */
export default async function VerifyEmailHashPage({ params, searchParams }: Props) {
  const { id, hash } = await params;
  const signature = new URLSearchParams(await searchParams).toString();
  const connecte = Boolean(await getToken());

  return (
    <ConfirmerLAdresse
      chemin={`/api/auth/verify-email/${encodeURIComponent(id)}/${encodeURIComponent(hash)}${signature ? `?${signature}` : ''}`}
      connecte={connecte}
      // La porte unique de sortie (prénom, orientation), ou la connexion.
      vers={connecte ? '/onboarding/intention' : '/auth/login'}
    />
  );
}
