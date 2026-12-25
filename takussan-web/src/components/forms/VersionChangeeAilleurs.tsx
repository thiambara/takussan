'use client';

import { useTranslations } from 'next-intl';

interface VersionChangeeAilleursProps {
  /** Ce qui est enregistré maintenant, en clair ; vide, la ligne dit « vide ». */
  readonly version: string;
  readonly onRepartir: () => void;
  /** L'`id` d'un contrôle du dialogue : le bouton disparaît avec la ligne, le focus y va. */
  readonly champId: string;
}

/**
 * TCK-3635 (P303.10) — un dialogue qui s'envoie ENTIER (une chaîne de modèles, la portée d'une fonction) et dont la
 * version enregistrée a changé pendant qu'il était ouvert. L'enregistrer remplace cette version : l'écran le dit et
 * propose d'en repartir, sans bloquer l'envoi. Un formulaire qui n'envoie que ses champs modifiés prend
 * `<ValeurChangeeAilleurs>`, champ par champ.
 */
export function VersionChangeeAilleurs({ version, onRepartir, champId }: VersionChangeeAilleursProps) {
  const t = useTranslations('common.relecture');
  return (
    <div role="status" className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-pretty text-ui" data-slot="version-changee-ailleurs">
      <p className="break-words">{t('versionChangee', { version: version.trim() === '' ? t('vide') : version })}</p>
      <button
        type="button"
        className="inline-flex min-h-11 items-center rounded-sm font-medium text-primary-deep outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring md:min-h-6"
        onClick={() => {
          onRepartir();
          document.getElementById(champId)?.focus();
        }}
      >
        {t('repartir')}
      </button>
    </div>
  );
}
