import { getMeAction } from '@/app/actions/auth';
import { NoAgencyState } from '@/components/shared/NoAgencyState';
import { accesAdmin, garderPageAdmin } from '@/lib/access/pages-admin-server';
import { AdminFinancesClient } from './AdminFinancesClient';
import { getTranslations } from 'next-intl/server';
import type { Metadata } from 'next';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin.pages.finances');
  return { title: t('title') };
}

/**
 * TCK-134 — `/app/agency/finances` agency-scoped finance overview.
 * `garderPageAdmin` judges the admin role from `PAGES_ADMIN`, so a stale
 * link can't leak the page shell to a non-admin user.
 *
 * Routing logic (cf. ticket "Impact TCK-138 → TCK-146"):
 *   1. agency_admin without any resolvable agency → render `NoAgencyState`.
 *   2. otherwise mount the client which fetches KPIs + tables.
 *
 * TCK-3091 (ADR-0144 § 4) — le super-admin n'a plus de cas à part (redirection vers la console) : la page
 * le juge sur son profil actif, comme tout compte.
 */
export const dynamic = 'force-dynamic';

export default async function Page() {
  await garderPageAdmin('/app/agency/finances');
  const t = await getTranslations('admin.pages.finances');
  const user = await getMeAction();

  const agencyId = user.agency_id;

  if (!agencyId) {
    return <NoAgencyState title={t('noAgency')} />;
  }

  // TCK-2260 (P116.07) — le rapprochement exige `payments.reconcile` : le lien suit `PAGES_ADMIN`
  // (`accesAdmin`, mémoïsé par rendu, déjà lu par la coque de `/app`).
  const rapprochement = (await accesAdmin(user)).chemins.includes('/app/agency/finances/reconciliation');

  // TCK-594 (ADR-0039 §1) — le taux de commission ne pré-remplit plus aucun champ : la commission
  // se calcule côté serveur, ligne par ligne, depuis le taux du bail ou, à défaut, de l'agence.
  // TCK-2659 — l'en-tête de page (titre « Argent », mois, gestes, lien du rapprochement) vit dans le
  // client : il change avec la vue (point du mois ou registre) que porte l'adresse.
  return (
    <AdminFinancesClient canViewFinances canEmitFinances rapprochement={rapprochement} agencyId={agencyId} />
  );
}
