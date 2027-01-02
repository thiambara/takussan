'use client';

import dynamic from 'next/dynamic';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useTranslations } from 'next-intl';

import { ConnexionParTelephone } from '@/components/auth/ConnexionParTelephone';
import type { IntentionAffichee } from '@/components/auth/IntentionDEntree';
import type { OngletEmail } from '@/components/auth/VoieEmail';
import { intentionDeLUrl } from '@/components/auth/liens-de-l-entree';
import { useConnexionParTelephone } from '@/components/auth/useConnexionParTelephone';
import { useTexteDuRefusOAuth } from '@/components/auth/useTexteDuRefusOAuth';
import { avecRedirection } from '@/lib/redirection-interne';
import { refusOAuthLu } from '@/lib/refus-oauth';

/** TCK-4105 — la voie e-mail (formulaires, règles de saisie : 85 Ko gzip) ne part que si c'est elle qu'on montre. */
const VoieEmail = dynamic(() => import('@/components/auth/VoieEmail').then((m) => m.VoieEmail));

const OAUTH_ERRORS = ['oauth_invalid', 'oauth_failed', 'oauth_unknown'] as const;

/**
 * Le formulaire de `/auth/login` — la page (serveur) lit l'intention et le bien quitté, et les lui
 * passe (TCK-2604).
 *
 * Deux voies, une seule affichée :
 * - **le numéro** (TCK-589, TCK-2604), en tête quand l'API le propose (`phone_login`) ;
 * - **l'e-mail** (TCK-2606, `VoieEmail`) : deux onglets, « J'ai un compte » et « Créer un compte ».
 *   Elle est la porte quand le numéro est fermé, et s'ouvre d'emblée sur `?voie=email` (retour de
 *   l'oubli, de la vérification), `?voie=inscription` (`/auth/register`, onglet « Créer »),
 *   `?reset=1` (le mot de passe vient d'être changé : c'est lui qu'on va taper) et après Google quand
 *   un compte a déjà cette adresse (P296.01) : il s'ouvre par e-mail, ou par « Mot de passe oublié ».
 */
export function FormulaireDeConnexion({ intention = null }: { readonly intention?: IntentionAffichee | null }) {
  const tPorte = useTranslations('auth.porte');
  const tLogin = useTranslations('auth.login');
  const texteDuRefus = useTexteDuRefusOAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const origine = intentionDeLUrl(searchParams);
  // Le filtre PARTAGÉ avec le retour OAuth et l'onboarding (TCK-493). TCK-624 — UNE porte de sortie
  // pour toutes les voies : `/onboarding/intention` juge ce qui manque encore, puis rend la main.
  const sortie = avecRedirection('/onboarding/intention', origine.redirect);
  const motDePasseModifie = searchParams.get('reset') === '1';
  // Le callback OAuth renvoie ici sur `?error=…` : un échec Google ne ramène plus sur un formulaire muet.
  const oauthError = OAUTH_ERRORS.find((code) => code === searchParams.get('error')) ?? null;
  // P296.02 (TCK-3508) — la cause, quand l'API l'a dite : le même texte aux deux voies.
  const refus = refusOAuthLu(searchParams.get('error'));
  const erreurDuFournisseur = (auNumero: boolean): string | null => {
    if (refus) return texteDuRefus(refus);
    if (!oauthError) return null;
    return auNumero ? tPorte(`oauthError.${oauthError}`) : tLogin(`oauthError.${oauthError}`);
  };
  const voie = searchParams.get('voie');
  const ongletInitial: OngletEmail = voie === 'inscription' ? 'creation' : 'connexion';
  const telephoneActif = useConnexionParTelephone();
  const [voieEmail, setVoieEmail] = useState(
    () => voie === 'email' || voie === 'inscription' || motDePasseModifie || refus === 'oauth_email_taken',
  );

  if (telephoneActif && !voieEmail) {
    return (
      <ConnexionParTelephone
        // TCK-624 — compte neuf ou non, même porte : un compte ouvert par téléphone n'a pas de
        // prénom, et c'est elle qui le demande.
        onConnecte={() => router.push(sortie)}
        onEmail={() => setVoieEmail(true)}
        intention={intention}
        redirect={origine.redirect}
        // TCK-2604 — après un échec Google, le message propose la voie affichée : le numéro.
        erreurOAuth={erreurDuFournisseur(true)}
      />
    );
  }

  return (
    <VoieEmail
      intention={intention}
      redirect={origine.redirect}
      action={origine.action}
      ongletInitial={ongletInitial}
      onTelephone={telephoneActif ? () => setVoieEmail(false) : undefined}
      // Numéro fermé : le message propose l'e-mail, la voie affichée.
      erreurOAuth={erreurDuFournisseur(telephoneActif)}
      motDePasseModifie={motDePasseModifie}
    />
  );
}
