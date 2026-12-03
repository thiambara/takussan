'use client';

import { useTranslations } from 'next-intl';

import { nomCompletDe } from '@/lib/identite';
import { formaterTelephone } from '@/lib/phone';
import type { RadarPublicationAccount } from '@/types/radar';

interface CompteACreerProps {
  readonly nom: string | null;
  readonly compte: RadarPublicationAccount;
}

/**
 * TCK-2389 — ce qui sera créé AU NOM de quelqu'un, dit avant tout le reste : le compte (sans mot de passe, numéro non
 * vérifié, ouvert plus tard par un code SMS), son espace individuel, et que les visiteurs joindront ce numéro. Un
 * compte déjà rattaché (une publication précédente) est repris tel quel.
 */
export function CompteACreer({ nom, compte }: CompteACreerProps) {
  const t = useTranslations('superAdmin.pages.radar.publication.account');
  const titre = nom ? t('heading', { name: nom }) : t('headingUnnamed');

  return (
    <section aria-label={titre} className="space-y-3 rounded-xl border bg-card p-4 max-md:space-y-1 max-md:p-3" data-testid="radar-publication-compte">
      {/* TCK-3068 — au téléphone, « Ce qui sera créé » en 14 px (maquette `PublicationTelephone`). */}
      <h2 className="font-display text-base font-semibold text-foreground max-md:font-sans max-md:text-onglet lg:text-onglet">{titre}</h2>
      {/* Maquette (console-f12-publication a) : au bureau, deux colonnes — le compte, son nom et son numéro à gauche,
          l'espace à droite ; libellés et valeurs en 13 px, hors de la densité ×0,9. */}
      <div className="grid gap-y-1.5 text-sm lg:grid-cols-2 lg:gap-x-6 lg:text-ui">
        <dl className="grid gap-x-6 gap-y-1.5 sm:grid-cols-[auto_1fr] lg:grid-cols-[5.25rem_1fr]">
          <dt className="text-muted-foreground">{t('account')}</dt>
          <dd className="text-foreground">{compte.exists ? t('existing') : t('new')}</dd>
          <dt className="text-muted-foreground">{t('name')}</dt>
          <dd className="text-foreground">{nomCompletDe(compte) ?? t('noName')}</dd>
          <dt className="text-muted-foreground">{t('phone')}</dt>
          <dd className="text-foreground tabular-nums">{formaterTelephone(compte.phone)}</dd>
        </dl>
        <dl className="grid content-start gap-x-6 gap-y-1.5 sm:grid-cols-[auto_1fr] lg:grid-cols-[5.25rem_1fr]">
          <dt className="text-muted-foreground">{t('space')}</dt>
          <dd className="text-foreground">{compte.exists ? t('existingSpace') : compte.space_name}</dd>
        </dl>
      </div>
      <p className="text-detail text-muted-foreground">{compte.exists ? t('noteExisting') : t('noteNew')}</p>
    </section>
  );
}
