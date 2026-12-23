import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { AgencyDetailPage } from '@/components/admin/super/agency-detail';
import { apiRequest } from '@/lib/api';
import { garderPageDeConsole } from '@/lib/navigation/garde-de-page-de-console-server';
import { getOperatorToken } from '@/lib/session';

type Params = Promise<{ id: string }>;

const MOTIF = '/super-admin/agencies/[id]';

/**
 * TCK-3084 — « <agence> · Console Takussan », lu côté serveur. La garde de page (TCK-3037) PASSE D'ABORD : sans le
 * geste, rien n'est lu et le titre reste générique. La lecture est celle de la fiche (`GET /api/admin/agencies/{id}`,
 * même jeton) : la trace d'une donnée personnelle qu'elle pose (TCK-3080) est dédoublonnée par l'API sur sa fenêtre
 * (`PersonalDataAccessLogger::record`), la fiche qui suit ne compte donc pas une consultation de plus. En échec, le
 * titre générique.
 */
async function nomDeLAgence(params: Params): Promise<string | null> {
  if (await garderPageDeConsole(MOTIF)) return null;
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return null;
  const token = await getOperatorToken();
  if (!token) return null;
  try {
    const { data } = await apiRequest<{ data: { name?: string | null } }>(`/api/admin/agencies/${id}`, { token });
    return data.name || null;
  } catch {
    return null;
  }
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const nom = await nomDeLAgence(params);
  if (nom) return { title: (await getTranslations('superAdmin.ficheAgence'))('metaTitle', { nom }) };
  return { title: (await getTranslations('superAdmin.pages.agencyDetail'))('metaTitle') };
}

export default async function Page({ params }: { params: Params }) {
  // TCK-3037 (ADR-0142 § 2) — avant toute lecture : sans le geste de la page, « Réservé » et rien de lu.
  const reservee = await garderPageDeConsole('/super-admin/agencies/[id]');
  if (reservee) return reservee;
  const { id } = await params;
  const agencyId = Number(id);

  if (!Number.isInteger(agencyId) || agencyId <= 0) {
    notFound();
  }

  return <AgencyDetailPage agencyId={agencyId} />;
}
