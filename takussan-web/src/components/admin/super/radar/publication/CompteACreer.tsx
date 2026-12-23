'use client';

import { useTranslations } from 'next-intl';

import { nomCompletDe } from '@/lib/identite';
import { formaterTelephone } from '@/lib/phone';
import { cn } from '@/lib/utils';
import type { RadarPublicationAccount } from '@/types/radar';

/** TCK-3068 — une valeur : au téléphone, en ligne et suivie de « · » (la dernière, l'espace, n'en porte pas). */
const VALEUR = "text-foreground max-md:inline max-md:text-muted-foreground max-md:after:content-['_·_']";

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
      {/* Clôture du 2026-12-04 — « Ce qui sera créé », comme les deux maquettes : le nom est déjà au titre de la page
          (« Publier pour … ») ; la section garde le titre complet pour son nom accessible. */}
      <h2 className="font-display text-base font-semibold text-foreground max-md:font-sans max-md:text-onglet lg:text-onglet">{t('headingShort')}</h2>
      {/* Maquette (console-f12-publication a) : au bureau, deux colonnes — le compte, son nom et son numéro à gauche,
          l'espace à droite ; libellés et valeurs en 13 px, hors de la densité ×0,9. */}
      {/* TCK-3068 — au téléphone, la liste se lit d'une traite (maquette `PublicationTelephone` : « Compte sans mot de passe ·
          Espace d'Ibrahima · … ») : libellés aux lecteurs d'écran, valeurs en ligne, séparées par « · ». */}
      <div className="grid gap-y-1.5 text-sm lg:grid-cols-2 lg:gap-x-6 lg:text-ui max-md:block max-md:text-onglet max-md:text-muted-foreground">
        <dl className="grid gap-x-6 gap-y-1.5 sm:grid-cols-[auto_1fr] lg:grid-cols-[5.25rem_1fr] max-md:inline">
          <dt className="text-muted-foreground max-md:sr-only">{t('account')}</dt>
          <dd className={VALEUR}>{compte.exists ? t('existing') : t('new')}</dd>
          <dt className="text-muted-foreground max-md:sr-only">{t('name')}</dt>
          <dd className={VALEUR}>{nomCompletDe(compte) ?? t('noName')}</dd>
          <dt className="text-muted-foreground max-md:sr-only">{t('phone')}</dt>
          <dd className={cn(VALEUR, 'tabular-nums')}>{formaterTelephone(compte.phone)}</dd>
        </dl>
        <dl className="grid content-start gap-x-6 gap-y-1.5 sm:grid-cols-[auto_1fr] lg:grid-cols-[5.25rem_1fr] max-md:inline">
          <dt className="text-muted-foreground max-md:sr-only">{t('space')}</dt>
          <dd className="text-foreground max-md:inline max-md:text-muted-foreground">{compte.exists ? t('existingSpace') : compte.space_name}</dd>
        </dl>
      </div>
      <p className="text-detail text-muted-foreground">{compte.exists ? t('noteExisting') : t('noteNew')}</p>
      {compte.moderated ? (
        <p className="text-sm font-medium text-foreground" data-testid="radar-publication-compte-moderation">{t('moderated')}</p>
      ) : null}
      {compte.listings_remaining !== null ? (
        <p className="text-sm text-foreground" data-testid="radar-publication-compte-places">{t('placesLeft', { count: compte.listings_remaining })}</p>
      ) : null}
    </section>
  );
}
