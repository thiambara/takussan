import type { Metadata } from 'next';

import { getMeAction } from '@/app/actions/auth';
import { nomDeLaFiche } from '@/lib/detail/nom-de-la-fiche';
import { exigerRessource } from '@/lib/detail/ressource-de-detail';
import { MaintenanceDetail } from '@/components/maintenance/MaintenanceDetail';
import { FicheDIntervention } from '@/components/maintenance/fiche/FicheDIntervention';
import { isAdmin, isAgent } from '@/lib/roles';
import { getTranslations } from 'next-intl/server';
import { PageHeader } from '@/components/console';

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  // TCK-2831 — la sonde du layout (mémoïsée) : une fiche absente garde le titre de l'introuvable.
  const id = await exigerRessource('maintenance', (await params).id);
  const t = await getTranslations('dashboard.maintenanceDetail');
  const nom = await nomDeLaFiche('maintenance', id);
  return { title: nom ? t('metaTitleNomme', { nom }) : t('metaTitle') };
}

interface PageProps {
  readonly params: Promise<{ id: string }>;
}

export default async function Page({ params }: PageProps) {
  const t = await getTranslations('dashboard.maintenanceDetail');
  const tPages = await getTranslations('dashboard.pages');
  const tConsole = await getTranslations('console.pageHeader');
  const user = await getMeAction();
  const { id } = await params;
  const numericId = Number(id);

  // TCK-2653 — le personnel de l'agence lit la fiche à un geste principal (en-tête, fil et « Autre
  // action » dans la fiche, qui connaît le titre et la file) ; les autres rôles gardent la fiche
  // d'avant (TCK-2654). Même partage que la liste.
  if (isAgent(user.roles) || isAdmin(user.roles)) {
    return <FicheDIntervention id={numericId} />;
  }

  // TCK-442 — la validité de l'identifiant ET l'existence de la ressource sont tranchées par
  // `[id]/layout.tsx`, strictement au-dessus du `loading.tsx` de ce segment : un `notFound()`
  // écrit ici rendrait 200, avec l'écran introuvable affiché quand même. La décision n'a pas
  // changé de nature — un identifiant illisible reste un INTROUVABLE, jamais une panne — elle
  // a changé d'étage, et elle couvre désormais aussi le 404 de l'API.

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('title', { id: numericId })}
        description={t('subtitle')}
        // TCK-2617 — plus de bouton « ← Retour » : la flèche de l'en-tête au téléphone, le fil dès `md`.
        fil={{
          label: tConsole('breadcrumb'),
          etapes: [{ label: tPages('maintenance.title'), href: '/app/maintenance' }, { label: t('title', { id: numericId }) }],
        }}
      />
      <MaintenanceDetail id={numericId} />
    </div>
  );
}
