'use client';

import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';

import { updateContactPreferencesAction } from '@/app/actions/contact-preferences';
import { useAuth } from '@/context/AuthContext';

/**
 * TCK-633 (lot C) — la case « Ce numéro reçoit WhatsApp » d'un numéro du compte, enregistrée au
 * geste. Le bouton WhatsApp d'une annonce ne vise qu'un numéro ainsi déclaré.
 */
export function CaseWhatsApp({ champ, id }: { readonly champ: 'phone_whatsapp' | 'secondary_phone_whatsapp'; readonly id: string }) {
  const t = useTranslations('profile.contact');
  return <CaseDuNumero champ={champ} id={id} libelle={t('whatsappLabel')} />;
}

/** Une case du compte, enregistrée au geste : WhatsApp, ou l'affichage du second numéro (TCK-3326). */
export function CaseDuNumero({
  champ,
  id,
  libelle,
}: {
  readonly champ: 'phone_whatsapp' | 'secondary_phone_whatsapp' | 'secondary_phone_on_listings';
  readonly id: string;
  readonly libelle: string;
}) {
  const { user, setUser } = useAuth();
  const [enCours, demarrer] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);

  return (
    <div className="space-y-1">
      <label htmlFor={id} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-foreground">
        <input
          id={id}
          type="checkbox"
          checked={user?.[champ] === true}
          disabled={enCours || !user}
          data-testid={`${champ}-toggle`}
          onChange={(e) => {
            const valeur = e.target.checked;
            setErreur(null);
            demarrer(async () => {
              const r = await updateContactPreferencesAction({ [champ]: valeur });
              if (r.ok) setUser(r.user);
              else setErreur(r.message);
            });
          }}
          className="size-4 shrink-0 cursor-pointer rounded border-input accent-primary"
        />
        {libelle}
      </label>
      {erreur ? (
        <p role="alert" className="text-xs text-destructive">
          {erreur}
        </p>
      ) : null}
    </div>
  );
}
