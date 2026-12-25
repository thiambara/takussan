import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { RetourDeLiaison } from '@/components/profile/security/RetourDeLiaison';
import { SectionDuProfil } from '@/components/profile/sommaire/SectionDuProfil';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('profile.security.linkedAccounts');
  return { title: t('title') };
}

/**
 * P296.06 (TCK-3602) — le retour de Google ou Facebook quand on est parti lier un compte (`pageDeLiaison`, par le proxy).
 * Le fournisseur est un paramètre, pas un segment : sous le repli du profil, un segment inconnu rendrait 200, jamais 404.
 */
export default async function RetourDeLiaisonPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { provider, code, state } = await searchParams;
  return (
    <SectionDuProfil section="securite">
      <RetourDeLiaison
        provider={provider === 'google' || provider === 'facebook' ? provider : null}
        code={typeof code === 'string' ? code : null}
        state={typeof state === 'string' ? state : null}
      />
    </SectionDuProfil>
  );
}
