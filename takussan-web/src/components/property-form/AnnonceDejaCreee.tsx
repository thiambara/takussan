'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';

import { Button } from '@/components/ui/button';

interface AnnonceDejaCreeeProps {
  /** Le brouillon a fini son travail : on l'oublie, et la fiche s'ouvre. */
  readonly onOuvrir: () => Promise<void>;
  /** Oublie le brouillon et rouvre l'assistant vide ; `false` : le brouillon n'a pas pu être effacé. */
  readonly onRecommencer: () => Promise<boolean>;
}

/** TCK-4054 (P350.01) — le brouillon repris a déjà donné un bien : l'assistant ne le crée pas une seconde fois. */
export function AnnonceDejaCreee({ onOuvrir, onRecommencer }: AnnonceDejaCreeeProps) {
  const t = useTranslations('property.wizard.dejaCreee');
  const [enCours, setEnCours] = useState(false);
  const [echec, setEchec] = useState(false);

  const recommencer = async () => {
    setEnCours(true);
    setEchec(false);
    if (await onRecommencer()) return;
    setEnCours(false);
    setEchec(true);
  };

  return (
    <section className="mx-auto flex w-full max-w-md flex-col gap-6 px-4 py-8" data-testid="annonce-deja-creee">
      <div className="space-y-2">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-foreground">{t('titre')}</h1>
        <p className="text-sm text-muted-foreground">{t('texte')}</p>
      </div>
      {echec ? (
        <p role="alert" className="text-sm text-destructive">
          {t('echec')}
        </p>
      ) : null}
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button
          type="button"
          size="lg"
          disabled={enCours}
          onClick={() => {
            setEnCours(true);
            void onOuvrir();
          }}
        >
          {t('ouvrir')}
        </Button>
        <Button type="button" size="lg" variant="outline" disabled={enCours} onClick={() => void recommencer()}>
          {t('recommencer')}
        </Button>
      </div>
    </section>
  );
}
