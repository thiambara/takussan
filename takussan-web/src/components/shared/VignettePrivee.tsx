'use client';

import { useState, type ComponentProps } from 'react';

interface VignettePriveeProps extends Omit<ComponentProps<'img'>, 'src' | 'alt' | 'onError'> {
  /** L'URL signée de la vignette (`preview_url`, `thumbnail_url`) ; absente, l'original s'affiche d'emblée. */
  readonly vignette?: string | null;
  /** L'URL de l'original. */
  readonly original?: string;
  readonly alt: string;
}

/**
 * TCK-3435 (P289.08) — la vignette d'une photo privée (état des lieux, intervention). Celle qui ne se charge pas laisse
 * place à l'original, une seule fois : l'original en échec aussi, plus rien n'est essayé. L'échec est celui d'une URL
 * signée : renouvelée, la vignette est réessayée.
 */
export function VignettePrivee({ vignette, original, alt, ...props }: VignettePriveeProps) {
  const [enEchec, setEnEchec] = useState<string | null>(null);
  const src = vignette && vignette !== enEchec ? vignette : original;
  // URL d'API signée, qui expire : ni `next/image` ni son optimiseur n'y ont accès.
  // eslint-disable-next-line @next/next/no-img-element
  return <img {...props} src={src} alt={alt} onError={() => vignette && setEnEchec(vignette)} />;
}
