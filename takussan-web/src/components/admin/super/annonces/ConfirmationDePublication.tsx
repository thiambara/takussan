'use client';

import { useTranslations } from 'next-intl';

import { RecapitulatifDuGeste } from '@/components/admin/super/briques';
import { BandeauDAnnonce } from '@/components/announcements/GlobalAnnouncementBanner';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import type { AnnouncementAudienceCount } from '@/types/super-admin';

import { type FormState, instantDuDebut, segmentDe } from './formulaire';
import { usePhraseDuPublic } from './public';

export type GesteDePublication = 'publier' | 'programmer';

interface ConfirmationDePublicationProps {
  readonly geste: GesteDePublication | null;
  readonly surChangementOuvert: (ouvert: boolean) => void;
  readonly form: FormState;
  /** Le compte rendu par `POST …/audience` pour l'annonce enregistrée ; `undefined` : aucun chiffre. */
  readonly audience: AnnouncementAudienceCount | undefined;
  readonly audienceEnCours: boolean;
  readonly surConfirmer: () => Promise<unknown>;
  readonly surSucces: () => void;
}

/**
 * TCK-3055 (audit 11 § 7, décision 8a) — **« Publier maintenant… » et « Programmer » passent par le récapitulatif du
 * geste** (TCK-3070) : un bandeau touche les utilisateurs de la plateforme. Il répète le public, composé depuis le
 * segment ENVOYÉ (`segmentDe(form)`), et l'audience que l'API a comptée pour l'annonce enregistrée — jamais un calcul
 * du front : sans réponse, le titre dit « ce public », sans chiffre.
 */
export function ConfirmationDePublication({
  geste,
  surChangementOuvert,
  form,
  audience,
  audienceEnCours,
  surConfirmer,
  surSucces,
}: ConfirmationDePublicationProps) {
  const t = useTranslations('superAdmin.announcements.confirmation');
  const tComposeur = useTranslations('superAdmin.announcements.composeur');
  const fmt = useFormatteurs();
  const phraseDuPublic = usePhraseDuPublic();

  const programmer = geste === 'programmer';
  const qui = audience
    ? tComposeur(audience.exact ? 'personnes' : 'personnesEstime', { count: audience.count })
    : t('cePublic');
  const fin = form.endsAt ? new Date(form.endsAt) : null;
  const debut = instantDuDebut(form);
  const jusquA = fin ? fmt.date(fin, { day: 'numeric', month: 'long' }) : null;
  const finLongue = fin ? fmt.dateTime(fin, { weekday: 'long', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : null;
  const debutLong = fmt.dateTime(debut, { weekday: 'long', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

  const titre = programmer
    ? t('titreProgrammer', { audience: qui, debut: fmt.date(debut, { day: 'numeric', month: 'long' }) })
    : jusquA
      ? t('titrePublier', { audience: qui, fin: jusquA })
      : t('titrePublierSansFin', { audience: qui });

  const quand = programmer
    ? finLongue ? t('quandProgramme', { debut: debutLong, fin: finLongue }) : t('quandProgrammeSansFin', { debut: debutLong })
    : finLongue ? t('quandMaintenant', { fin: finLongue }) : t('quandMaintenantSansFin');

  const lignes: [string, string][] = [
    [t('public'), phraseDuPublic(segmentDe(form))],
    [t('quand'), quand],
    [t('langues'), form.titleWo.trim() ? t('languesAvecWolof') : t('languesSansWolof')],
  ];

  return (
    <RecapitulatifDuGeste
      ouvert={geste !== null}
      surChangementOuvert={surChangementOuvert}
      titre={titre}
      largeur={520}
      ton="primary"
      libelleConfirmer={programmer ? t('programmer') : t('publier')}
      libelleRenoncer={t('revenir')}
      confirmerInactif={audienceEnCours}
      surConfirmer={surConfirmer}
      surSucces={surSucces}
      effet={
        <div className="space-y-3 text-ui" data-testid="confirmation-de-publication">
          <BandeauDAnnonce apercu severity={form.severity} title={form.titleFr} body={form.bodyFr} />
          <dl className="divide-y divide-border rounded-lg border border-border px-3">
            {lignes.map(([libelle, valeur]) => (
              <div key={libelle} className="flex gap-3 py-2">
                <dt className="w-[4.5rem] flex-none text-muted-foreground">{libelle}</dt>
                <dd className="min-w-0">{valeur}</dd>
              </div>
            ))}
          </dl>
          <p className="text-muted-foreground">{t('note')}</p>
        </div>
      }
    />
  );
}
