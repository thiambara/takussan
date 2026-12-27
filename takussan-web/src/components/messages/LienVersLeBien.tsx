import Link from 'next/link';
import type { ReactNode } from 'react';

/**
 * TCK-4064 (P364.02) — la rangée du bien d'un fil : un lien vers sa page publique, ou le même contenu sans
 * lien quand cette page ne s'ouvre pas (`has_public_page` faux : bien privé ou archivé).
 */
export function LienVersLeBien({
  bien,
  className,
  children,
  'data-testid': testId,
}: {
  readonly bien: { readonly slug: string; readonly has_public_page?: boolean };
  readonly className: string;
  readonly children: ReactNode;
  readonly 'data-testid'?: string;
}) {
  if (bien.has_public_page === false) {
    return <div className={className} data-testid={testId}>{children}</div>;
  }
  return <Link href={`/properties/${bien.slug}`} className={className} data-testid={testId}>{children}</Link>;
}
