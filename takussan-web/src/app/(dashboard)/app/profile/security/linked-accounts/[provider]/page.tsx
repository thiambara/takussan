import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';

import { RetourDeLiaison } from '@/components/profile/security/RetourDeLiaison';
import { SectionDuProfil } from '@/components/profile/sommaire/SectionDuProfil';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('profile.security.linkedAccounts');
  return { title: t('title') };
}

/** P296.06 (TCK-3602) — le retour de Google ou Facebook quand on est parti lier un compte ({@link pageDeLiaison}, par le proxy). */
export default async function RetourDeLiaisonPage({
  params,
  searchParams,
}: {
  params: Promise<{ provider: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { provider } = await params;
  if (provider !== 'google' && provider !== 'facebook') notFound();
  const { code, state } = await searchParams;
  return (
    <SectionDuProfil section="securite">
      <RetourDeLiaison
        provider={provider}
        code={typeof code === 'string' ? code : null}
        state={typeof state === 'string' ? state : null}
      />
    </SectionDuProfil>
  );
}
