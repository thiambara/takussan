import type { Metadata } from 'next';
import Link from 'next/link';

import { getMeAction } from '@/app/actions/auth';
import { isAgent, isAdmin, isOwner } from '@/lib/roles';
import { dansSonEspaceDeBailleur } from '@/lib/profil/espace-de-bailleur';
import { capacitesDuProfilActif } from '@/lib/access/pages-admin-server';
import { LeasesList } from '@/components/leases/LeasesList';
import { buttonVariants } from '@/components/ui/button';
import { getTranslations } from 'next-intl/server';
import { PageHeader } from '@/components/console';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('dashboard.pages.leases');
  return { title: t('metaTitle') };
}

export default async function Page() {
  const t = await getTranslations('dashboard.pages.leases');
  const user = await getMeAction();

  // TCK-173 — `Nouveau bail` n'est pas un geste de client. P152.03 — jugé comme l'API
  // (`LeaseService::create`) : le bailleur, ou le personnel qui tient `leases.create` dans l'agence
  // du profil actif. Une lecture des capacités en panne ne montre rien.
  const lireCapacites =
    (isAgent(user.roles) || isAdmin(user.roles)) && !isOwner(user.roles);
  const capacites = lireCapacites ? await capacitesDuProfilActif() : [];
  const canCreateLease =
    isOwner(user.roles) || (capacites ?? []).includes('leases.create');

  // TCK-2644 — le personnel de l'agence ouvre la file « À traiter » (en-tête, onglets et « Nouveau bail »
  // dans la liste, qui les compte) ; le bailleur et le locataire, une liste simple sous cet en-tête.
  // TCK-3958 — le personnel aussi bailleur, dans son espace de bailleur, a la vue du bailleur.
  const commeBailleur = await dansSonEspaceDeBailleur(user);
  const vue = !commeBailleur && (isAgent(user.roles) || isAdmin(user.roles)) ? 'agence' : isOwner(user.roles) ? 'bailleur' : 'locataire';
  if (vue === 'agence') {
    return <LeasesList vue="agence" peutCreer={canCreateLease} agencyId={user.agency_id ?? null} />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('title')}
        description={t('subtitle')}
        actions={
          canCreateLease ? (
            <Link href="/app/leases/new" className={buttonVariants()}>
              {t('newLease')}
            </Link>
          ) : null
        }
      />
      <LeasesList vue={vue} peutCreer={canCreateLease} commeBailleur={commeBailleur} />
    </div>
  );
}
