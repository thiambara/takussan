'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';

import { LONGUEUR_DU_CODE } from '@/components/auth/CasesDuCode';
import { useAuth } from '@/context/AuthContext';
import { useCurrentLocale } from '@/i18n/hooks';
import { ApiError, messageErreurApi, refusDitQuandReessayer } from '@/lib/api';
import { exigeConditions, exigeDoubleFacteur, secondFacteurRefuse } from '@/lib/connexion-telephone';
import { destinationDInvitation } from '@/lib/invitation-destination';
import { demanderCodeDInvitation, verifierCodeDInvitation, type CanalDuCode, type ReponseDeVerification } from '@/lib/invitation-code';

import { useRejoindreLEspace } from './useRejoindreLEspace';

/**
 * TCK-2611 (ADR-0094 § 5) — l'automate de l'entrée par code d'une invitation : le numéro (saisi pour
 * une invitation par e-mail, celui de l'invitation par SMS), le code, les conditions d'un compte né
 * du Radar (TCK-2404), le second facteur — puis la session ouverte et l'assistant du rôle.
 *
 * ⚠ **Le modèle est `useEntreeParTelephone`, pas son import** : ce hook lit l'espace `auth`, que la
 * frontière de dictionnaire de `/invitations` ne sert pas (TCK-337, plafond de 10 %). Mêmes gardes :
 * une vérification à la fois (référence), un code refusé laisse les six cases en rouge.
 *
 * ⚠ **Un refus de l'acceptation** (401, 403, 409, 410) ramène au numéro : l'invité doit changer de compte ou
 * d'invitation, même si son code sert encore (TCK-3630, l'API ne le consomme qu'au geste réussi). Un 410
 * (l'invitation s'est fermée entre-temps) relit la page : le serveur rend alors l'écran fermé.
 */
export type EtapeDInvitation = 'numero' | 'code' | 'conditions' | 'double-facteur';

interface Options {
  readonly jeton: string;
  /** Invitation par SMS : le code part au numéro de l'invitation, et aucun `phone` ne part — sauf numéro corrigé. */
  readonly parSms: boolean;
  /**
   * TCK-2941 (ADR-0094, amendement du 2026-11-15 § 4) — le numéro d'une invitation par SMS se corrige (« Modifier »),
   * sauf sur une invitation partagée (`code_only`, 422 côté API). Faux : `modifierNumero` ne fait rien.
   */
  readonly numeroModifiable?: boolean;
  /**
   * TCK-3789 (P329.05) — un indicatif non servi renvoie au mot de passe : le compte y naît toujours avec
   * une adresse, celle de l'invitation ou celle que l'API réclame (TCK-3859). Jamais sur une partagée, que le code seul ouvre.
   */
  readonly motDePasseEnIssue?: boolean;
  /** Prénom et nom confirmés par l'invité ; l'API ne les écrit que sur un compte sans nom. */
  readonly noms: () => { readonly prenom: string; readonly nom: string };
  /** Drapeau éteint entre l'affichage et l'envoi (404) : la voie mot de passe reste la seule. */
  readonly onMotDePasse: () => void;
}

/** Le refus dont l'issue est de se connecter : l'adresse masquée du compte, si l'API la donne. */
export interface ConnexionDemandee {
  readonly emailMasque: string | null;
}

/** Ce qu'un refus de l'invitation range À CÔTÉ de son code (le code se lit par `err.codeMetier`, TCK-3008). */
type CorpsDErreur = { email?: unknown; requires_login?: unknown; attempts_left?: unknown };

const corps = (err: ApiError): CorpsDErreur => (err.data && typeof err.data === 'object' ? (err.data as CorpsDErreur) : {});

/**
 * TCK-2941 (ADR-0094, amendement § 5) — les essais restants d'un code faux : `attempts_left` d'un 422
 * `phone_code_invalid` seulement, entier positif ou nul ; toute autre forme se tait (le message d'avant).
 */
function essaisRestants(err: ApiError): number | null {
  if (err.codeMetier !== 'phone_code_invalid') return null;
  const n = corps(err).attempts_left;
  return typeof n === 'number' && Number.isInteger(n) && n >= 0 ? n : null;
}

export function useEntreeParInvitation({ jeton, parSms, numeroModifiable = false, motDePasseEnIssue = false, noms, onMotDePasse }: Options) {
  const t = useTranslations('invitationAccept.errors');
  const tRacine = useTranslations();
  const router = useRouter();
  const locale = useCurrentLocale();
  const { openSession } = useAuth();
  const rejoindreLEspace = useRejoindreLEspace();

  const [etape, setEtape] = useState<EtapeDInvitation>('numero');
  const [telephone, setTelephone] = useState('');
  const [code, setCode] = useState('');
  const [secondFacteur, setSecondFacteur] = useState('');
  const [codeDeSecours, setCodeDeSecours] = useState(false);
  const [attente, setAttente] = useState(0);
  const [apercu, setApercu] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [connexionDemandee, setConnexionDemandee] = useState<ConnexionDemandee | null>(null);
  const [versionPresentee, setVersionPresentee] = useState<string | null>(null);
  const [caseConditions, setCaseConditions] = useState(false);
  const [versionAcceptee, setVersionAcceptee] = useState<string | null>(null);
  const [codeRefuse, setCodeRefuse] = useState(false);
  // TCK-2948 — la voie « appel » : offerte seulement si la dernière réponse de `…/code` la dit active.
  const [voixDisponible, setVoixDisponible] = useState(false);
  const [appelDemande, setAppelDemande] = useState(false);
  // TCK-2941 — l'invité a remplacé le numéro de l'invitation par SMS : le sien part, à l'envoi ET à la vérification.
  const [numeroCorrige, setNumeroCorrige] = useState(false);
  const telephoneEnvoye = parSms && !numeroCorrige ? null : telephone;
  const verificationEnCours = useRef(false);

  // Compte à rebours du renvoi : `retry_after` est la seule source.
  useEffect(() => {
    if (attente <= 0) return;
    const minuterie = window.setTimeout(() => setAttente((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(minuterie);
  }, [attente]);

  function messageDemande(err: unknown): string {
    // TCK-3787 — la borne du numéro ou de la route dit son délai (jusqu'à 24 h) ; un 429 muet garde la phrase d'ici.
    if (refusDitQuandReessayer(err)) return messageErreurApi(err, tRacine, t('echec'));
    if (err instanceof ApiError) {
      if (err.status === 429) return t('tropDeDemandes');
      if (err.codeMetier === 'phone_country_not_allowed') return t(motDePasseEnIssue ? 'indicatifNonServiMotDePasse' : 'indicatifNonServi');
      if (err.status === 422) return t('numeroInvalide');
    }
    return t('echec');
  }

  /**
   * Le code par SMS (défaut) ou, TCK-2948, dicté par un appel (`channel: "voice"`, même code, mêmes
   * limites) : l'appel relance le même rebours que le renvoi.
   */
  async function envoyerCode(canal: CanalDuCode = 'sms'): Promise<void> {
    setEnvoi(true);
    setErreur(null);
    setConnexionDemandee(null);
    try {
      const demande =
        canal === 'voice'
          ? await demanderCodeDInvitation(jeton, telephoneEnvoye, locale, 'voice')
          : await demanderCodeDInvitation(jeton, telephoneEnvoye, locale);
      setAttente(demande.attente);
      setApercu(demande.codeApercu);
      setVoixDisponible(demande.voixDisponible);
      setAppelDemande(canal === 'voice');
      setCode('');
      setCodeRefuse(false);
      setSecondFacteur('');
      setEtape('code');
    } catch (err) {
      if (canal === 'voice' && err instanceof ApiError && err.status === 422) {
        // TCK-2948 — pilote ou clé d'appel absents (TCK-2940 : 422 sur `channel`) : le lien se retire, le SMS reste.
        setVoixDisponible(false);
        setErreur(t('appelIndisponible'));
        return;
      }
      if (err instanceof ApiError && err.status === 404 && err.codeMetier !== 'invitation.token_not_found') {
        // Drapeau éteint entre l'affichage et l'envoi : la voie mot de passe reste.
        onMotDePasse();
        return;
      }
      if (err instanceof ApiError && (err.status === 410 || err.status === 404)) {
        router.refresh();
        return;
      }
      setErreur(messageDemande(err));
    } finally {
      setEnvoi(false);
    }
  }

  /** L'invitation n'est pas acceptée pour ce compte : retour au numéro. */
  function revenirSurUnRefus(message: string): void {
    setCode('');
    setCodeRefuse(false);
    setVersionAcceptee(null);
    setSecondFacteur('');
    setEtape('numero');
    setErreur(message);
  }

  async function verifier(avecSecondFacteur: boolean, conditions: string | null = versionAcceptee, codeSaisi: string = code): Promise<void> {
    if (verificationEnCours.current) return;
    verificationEnCours.current = true;
    setEnvoi(true);
    setErreur(null);
    setConnexionDemandee(null);
    const { prenom, nom } = noms();
    try {
      const reponse: ReponseDeVerification = await verifierCodeDInvitation(
        jeton,
        {
          code: codeSaisi,
          ...(telephoneEnvoye === null ? {} : { phone: telephoneEnvoye }),
          ...(prenom.trim() ? { first_name: prenom.trim() } : {}),
          ...(nom.trim() ? { last_name: nom.trim() } : {}),
          ...(conditions ? { terms_version: conditions } : {}),
          ...(avecSecondFacteur ? (codeDeSecours ? { recovery_code: secondFacteur } : { two_factor_code: secondFacteur }) : {}),
        },
        locale,
      );
      if (exigeConditions(reponse)) {
        setVersionPresentee(reponse.terms_version);
        setVersionAcceptee(null);
        setCaseConditions(false);
        setEtape('conditions');
        return;
      }
      if (exigeDoubleFacteur(reponse)) {
        setEtape('double-facteur');
        return;
      }
      await openSession(reponse.token, reponse.user, reponse.expires_at);
      await rejoindreLEspace(reponse.invitation.role, reponse.invitation.invitable_id);
      router.push(destinationDInvitation(reponse.invitation.role, reponse.invitation.invitable_id));
    } catch (err) {
      if (!(err instanceof ApiError)) {
        setErreur(t('echec'));
        return;
      }
      if (refusDitQuandReessayer(err)) {
        setErreur(messageErreurApi(err, tRacine, t('echec')));
        return;
      }
      if (secondFacteurRefuse(err)) {
        setErreur(t('secondFacteurInvalide'));
        return;
      }
      const codeErreur = err.codeMetier;
      const { email, requires_login: connexion } = corps(err);
      if (err.status === 401 && connexion === true) {
        // TCK-2727 — l'adresse est déjà MASQUÉE par l'API ; elle dit à quel compte se connecter, rien de plus.
        setConnexionDemandee({ emailMasque: typeof email === 'string' ? email : null });
        revenirSurUnRefus(typeof email === 'string' ? t('autreCompte', { email }) : t('autreCompteSans'));
        return;
      }
      if (err.status === 410) {
        router.refresh();
        revenirSurUnRefus(t('fermee'));
        return;
      }
      if (codeErreur === 'invitation.email_mismatch' || codeErreur === 'invitation.phone_mismatch') {
        // TCK-3791 — personne n'est connecté ici : le compte en cause est celui du numéro.
        revenirSurUnRefus(t('numeroDUnAutreCompte'));
        return;
      }
      if (err.status === 403 || err.status === 409) {
        // TCK-3791 (P329.06) — la phrase de l'API dit la raison, comme par le mot de passe ; un membre n'a qu'à se connecter.
        if (codeErreur === 'invitation.already_member') setConnexionDemandee({ emailMasque: null });
        revenirSurUnRefus(messageErreurApi(err, tRacine, t('fermee')));
        return;
      }
      if (err.status === 423 || codeErreur === 'account_locked') setErreur(t('verrouille'));
      else if (codeErreur === 'account_blocked') setErreur(t('bloque'));
      else if (err.status === 429) setErreur(t('tropDeDemandes'));
      else if (err.status === 422) {
        // Un code expiré pendant la lecture des conditions, ou mort au second facteur (TCK-3630) : retour aux six cases,
        // vidées, où se trouve le renvoi.
        if (etape === 'conditions' || etape === 'double-facteur') {
          setCode('');
          setEtape('code');
        } else if (etape === 'code') setCodeRefuse(true);
        const essais = essaisRestants(err);
        setErreur(essais === null ? t('codeInvalide') : t('codeInvalideEssais', { n: essais }));
      } else setErreur(t('echec'));
    } finally {
      verificationEnCours.current = false;
      setEnvoi(false);
    }
  }

  /** La frappe dans les six cases — et l'envoi au sixième chiffre, une fois. */
  function saisirCode(valeur: string): void {
    if (verificationEnCours.current) return;
    const avant = code;
    setCode(valeur);
    setCodeRefuse(false);
    if (valeur.length === LONGUEUR_DU_CODE && avant !== valeur) void verifier(false, versionAcceptee, valeur);
  }

  function revenirAuNumero(): void {
    setEtape('numero');
    setAppelDemande(false);
    setCode('');
    setCodeRefuse(false);
    setSecondFacteur('');
    setErreur(null);
    setVersionAcceptee(null);
  }

  /** TCK-2941 — « Modifier » : le numéro de l'invitation laisse place à un champ vide, à remplir. */
  function modifierNumero(): void {
    if (!parSms || !numeroModifiable) return;
    setNumeroCorrige(true);
    setTelephone('');
    setErreur(null);
  }

  /** TCK-2941 — revenir au numéro donné par l'agence : rien de saisi ne part. */
  function garderNumeroDeLInvitation(): void {
    setNumeroCorrige(false);
    setTelephone('');
    setErreur(null);
  }

  function accepterConditions(): void {
    if (!caseConditions || !versionPresentee) return;
    setVersionAcceptee(versionPresentee);
    void verifier(false, versionPresentee);
  }

  function basculerCodeDeSecours(): void {
    setCodeDeSecours((v) => !v);
    setSecondFacteur('');
    setErreur(null);
  }

  return {
    etape,
    telephone,
    setTelephone,
    code,
    saisirCode,
    codeRefuse,
    secondFacteur,
    setSecondFacteur,
    codeDeSecours,
    basculerCodeDeSecours,
    attente,
    voixDisponible,
    appelDemande,
    apercu,
    envoi,
    erreur,
    connexionDemandee,
    caseConditions,
    setCaseConditions,
    envoyerCode,
    verifier,
    accepterConditions,
    revenirAuNumero,
    numeroCorrige,
    modifierNumero,
    garderNumeroDeLInvitation,
  };
}

export type EntreeParInvitation = ReturnType<typeof useEntreeParInvitation>;
