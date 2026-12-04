'use client';

import { useId } from 'react';
import { useTranslations } from 'next-intl';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { RADAR_MESSAGE_LOCALES, type RadarMessageLocale } from '@/types/radar';

interface PreparationMessageProps {
  readonly nbAnnonces: number;
  readonly locale: RadarMessageLocale;
  readonly onLocale: (locale: RadarMessageLocale) => void;
  readonly onPreparer: () => void;
  readonly desactive: boolean;
  readonly enCours: boolean;
  /** TCK-3062 — « À faire » porte déjà « nouveau message » (état « à contacter ») : le titre reste aux lecteurs d'écran. */
  readonly sansTitre?: boolean;
}

/**
 * TCK-2388 — la langue du message (français par défaut, anglais ; le wolof est en pause) et le geste qui le
 * prépare : l'API compose le texte, ce panneau n'en écrit pas un mot.
 */
export function PreparationMessage({ nbAnnonces, locale, onLocale, onPreparer, desactive, enCours, sansTitre = false }: PreparationMessageProps) {
  const t = useTranslations('superAdmin.pages.radar.advertiser.prepare');
  const nom = useId();

  // TCK-3062 (maquette `AFaireContacter`) — dans « À faire », sans cadre : la langue et le compte des annonces sur une ligne, le
  // geste sous un filet. Le titre ne se montre que si « À faire » ne le dit pas déjà (`sansTitre`).
  return (
    <section aria-label={t('heading')} className="space-y-3" data-testid="radar-annonceur-preparer">
      <h2 className={cn('text-onglet font-semibold text-foreground', sansTitre && 'sr-only')}>{t('heading')}</h2>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-ui">
        <fieldset className="contents" disabled={desactive}>
          <legend className="sr-only">{t('locale')}</legend>
          <span className="text-muted-foreground" aria-hidden="true">{t('locale')}</span>
          {RADAR_MESSAGE_LOCALES.map((code) => (
            <label
              key={code}
              className="flex cursor-pointer items-center gap-2 rounded-sm text-foreground has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring"
            >
              <input
                type="radio"
                name={nom}
                value={code}
                checked={locale === code}
                onChange={() => onLocale(code)}
                className="accent-primary"
              />
              {t(`locales.${code}`)}
            </label>
          ))}
        </fieldset>
        <p className="ml-auto text-detail text-muted-foreground" aria-live="polite">{t('selected', { count: nbAnnonces })}</p>
      </div>
      <div className="flex flex-wrap items-center gap-3 border-t border-border pt-3">
        <Button type="button" variant="outline" size="sm" disabled={desactive || enCours || nbAnnonces === 0} onClick={onPreparer}>
          {enCours ? t('preparing') : t('action')}
        </Button>
      </div>
    </section>
  );
}
