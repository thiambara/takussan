import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { getMeAction } from '@/app/actions/auth';
import { nomDeLaFiche } from '@/lib/detail/nom-de-la-fiche';
import { exigerRessource } from '@/lib/detail/ressource-de-detail';
import { VisitDetail } from '@/components/visits/VisitDetail';
import { RetenirLaVisite } from './RetenirLaVisite';

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  // TCK-2831 — la sonde du layout (mémoïsée) : une fiche absente garde le titre de l'introuvable.
  const id = await exigerRessource('visits', (await params).id);
  const t = await getTranslations('dashboard.pages.visitDetail');
  const nom = await nomDeLaFiche('visits', id);
  return { title: nom ? t('metaTitleNomme', { nom }) : t('metaTitle') };
}

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await getMeAction();
  const { id } = await params;
  const visitId = Number(id);

  // TCK-442 — la validité de l'identifiant ET l'existence de la ressource sont tranchées par
  // `[id]/layout.tsx`, strictement au-dessus du `loading.tsx` de ce segment : un `notFound()`
  // écrit ici rendrait 200, avec l'écran introuvable affiché quand même. La décision n'a pas
  // changé de nature — un identifiant illisible reste un INTROUVABLE, jamais une panne — elle
  // a changé d'étage, et elle couvre désormais aussi le 404 de l'API.

  return (
    <div className="space-y-6">
      <VisitDetail id={visitId} />
      {/* TCK-2846 — la visite entre dans les récents. */}
      <RetenirLaVisite id={visitId} />
    </div>
  );
}
