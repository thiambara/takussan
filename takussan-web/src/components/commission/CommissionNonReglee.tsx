'use client';

import type { MouseEvent } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';

/** Le champ « Commission » de la fiche de l'agence (`SectionFacturation`). */
export const LIEN_DU_TAUX_DE_L_AGENCE = '/app/agency?section=facturation';

interface CommissionNonRegleeProps {
  /** L'appelant écrit ce taux (`can_edit_commission_rate`, jugé par l'API) : sans ce droit, pas de lien. */
  readonly reglable: boolean;
  readonly onClick?: (evenement: MouseEvent<HTMLAnchorElement>) => void;
}

/**
 * TCK-3867 (P333.04) — l'agence n'a pas de taux : 0 % s'applique et se fige sur chaque loyer encaissé. L'écran le dit,
 * au lieu d'un tiret ou d'une ligne absente. Un taux réglé à 0 n'est pas ce cas : il s'écrit « 0 % ».
 */
export function CommissionNonReglee({ reglable, onClick }: CommissionNonRegleeProps) {
  const t = useTranslations('agency.commissionNonReglee');
  return (
    <span data-slot="commission-non-reglee">
      {t('texte')}
      {reglable ? (
        <>
          {' · '}
          <Link href={LIEN_DU_TAUX_DE_L_AGENCE} onClick={onClick} className="font-medium text-primary underline underline-offset-2">
            {t('regler')}
          </Link>
        </>
      ) : null}
    </span>
  );
}
