'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';

import {
  comptesLiesAction,
  detacherLeCompteAction,
  envoyerLeCodeDeLiaisonAction,
  partirLierAction,
} from '@/app/actions/linked-accounts';
import { CodeDePreproduction } from '@/components/auth/CodeDePreproduction';
import { StatusBadge } from '@/components/console/StatusBadge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { useRetourDuCache } from '@/hooks/useRetourDuCache';
import { garderLeDepartOAuth, type OAuthProvider } from '@/lib/auth';
import type { CompteLie, ComptesLies, PreuveDeLiaison } from '@/lib/linked-accounts';
import { issueDeLiaison } from '@/lib/retour-de-liaison';

import { ListeDeSecurite, RangeeDeSecurite } from './RangeeDeSecurite';

const CLE = ['security', 'linked-accounts'] as const;
const NOMS: Record<OAuthProvider, string> = { google: 'Google', facebook: 'Facebook' };

/**
 * P296.06 (TCK-3602, ADR-0033) — « Comptes connectés » : par quoi l'on entre, hors e-mail et numéro. Lier et détacher
 * demandent la preuve que l'API désigne (mot de passe, sinon un code reçu ; le second facteur en plus s'il est actif). La
 * dernière voie d'entrée ne se détache pas. Un fournisseur ni configuré ni lié ne paraît pas ; sans aucun, le bloc non plus.
 */
export function ComptesConnectesSection() {
  const t = useTranslations('profile.security.linkedAccounts');
  const messageErreur = useMessageErreurApi();
  const queryClient = useQueryClient();
  const issue = issueDeLiaison(useSearchParams().get('liaison'));
  const [ouvert, setOuvert] = useState<OAuthProvider | null>(null);
  const [detache, setDetache] = useState<OAuthProvider | null>(null);

  const { data, error } = useQuery<ComptesLies, Error>({
    queryKey: CLE,
    queryFn: async () => {
      const resultat = await comptesLiesAction();
      if (!resultat.ok) throw new Error(resultat.message);
      return resultat.data;
    },
  });

  const comptes = data?.accounts.filter((compte) => compte.configured || compte.linked) ?? [];
  if (!error && comptes.length === 0) return null;

  const annonce = detache ? t('removed', { provider: NOMS[detache] }) : issue ? t(`outcomes.${issue}`) : null;
  const echec = !detache && issue !== null && issue !== 'linked';

  return (
    <section aria-labelledby="titre-des-comptes-connectes">
      <div className="mb-2">
        <h3 id="titre-des-comptes-connectes" className="text-corps font-semibold">
          {t('title')}
        </h3>
        <p className="text-ui text-muted-foreground">{t('description')}</p>
      </div>
      {error ? (
        <p role="alert" className="mb-2 text-sm text-destructive">
          {messageErreur(error)}
        </p>
      ) : null}
      {annonce ? (
        <p role={echec ? 'alert' : 'status'} className={echec ? 'mb-2 text-sm text-destructive' : 'mb-2 text-sm text-success'}>
          {annonce}
        </p>
      ) : null}
      {data && comptes.length > 0 ? (
        <ListeDeSecurite>
          {comptes.map((compte) => (
            <RangeeDeSecurite
              key={compte.provider}
              icone={Link2}
              niveau="h4"
              titre={NOMS[compte.provider]}
              statut={compte.linked ? <StatusBadge tone="success" label={t('linked')} /> : undefined}
              detail={compte.linked ? (compte.removable ? t('linkedDetail') : t('lastWayIn')) : t('notLinkedDetail')}
              action={
                ouvert !== compte.provider && (!compte.linked || compte.removable) ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-label={t(compte.linked ? 'removeNamed' : 'linkNamed', { provider: NOMS[compte.provider] })}
                    onClick={() => {
                      setDetache(null);
                      setOuvert(compte.provider);
                    }}
                  >
                    {t(compte.linked ? 'remove' : 'link')}
                  </Button>
                ) : undefined
              }
            >
              {ouvert === compte.provider ? (
                <Preuve
                  compte={compte}
                  attendue={data.proof}
                  secondFacteur={data.two_factor_required}
                  onAnnuler={() => setOuvert(null)}
                  onDetache={() => {
                    setOuvert(null);
                    setDetache(compte.provider);
                    void queryClient.invalidateQueries({ queryKey: CLE });
                  }}
                />
              ) : null}
            </RangeeDeSecurite>
          ))}
        </ListeDeSecurite>
      ) : null}
    </section>
  );
}

function Preuve({
  compte,
  attendue,
  secondFacteur,
  onAnnuler,
  onDetache,
}: {
  readonly compte: CompteLie;
  readonly attendue: ComptesLies['proof'];
  readonly secondFacteur: boolean;
  readonly onAnnuler: () => void;
  readonly onDetache: () => void;
}) {
  const t = useTranslations('profile.security.linkedAccounts');
  const tCommun = useTranslations('common.actions');
  const [secret, setSecret] = useState('');
  const [facteur, setFacteur] = useState('');
  const [codeEnvoye, setCodeEnvoye] = useState(false);
  const [apercu, setApercu] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);

  // La preuve a servi au départ : le code reçu ne vaut plus, et le mot de passe n'attend pas à l'écran.
  useRetourDuCache(() => {
    setEnCours(false);
    setSecret('');
    setFacteur('');
    setCodeEnvoye(false);
    setApercu(null);
  });

  if (attendue === null) {
    return (
      <p className="text-sm text-muted-foreground">
        {t('noChannel')}{' '}
        <Link href="/app/profile/contact" className="font-semibold text-primary underline">
          {t('noChannelCta')}
        </Link>
      </p>
    );
  }

  const parMotDePasse = attendue === 'password';
  const prete = (parMotDePasse ? secret.length > 0 : secret.length === 6) && (!secondFacteur || facteur.length === 6);

  async function envoyerLeCode() {
    setEnCours(true);
    setErreur(null);
    const resultat = await envoyerLeCodeDeLiaisonAction();
    setEnCours(false);
    if (!resultat.ok) {
      setErreur(resultat.message);
      return;
    }
    setCodeEnvoye(true);
    setApercu(resultat.data.codeApercu);
  }

  async function confirmer(evenement: FormEvent) {
    evenement.preventDefault();
    if (!prete) return;
    setEnCours(true);
    setErreur(null);
    const preuve: PreuveDeLiaison = {
      ...(parMotDePasse ? { current_password: secret } : { code: secret }),
      ...(secondFacteur ? { two_factor_code: facteur } : {}),
    };
    if (compte.linked) {
      const resultat = await detacherLeCompteAction(compte.provider, preuve);
      setEnCours(false);
      if (resultat.ok) onDetache();
      else setErreur(resultat.message);
      return;
    }
    const resultat = await partirLierAction(compte.provider, preuve);
    if (!resultat.ok) {
      setEnCours(false);
      setErreur(resultat.message);
      return;
    }
    try {
      await garderLeDepartOAuth(compte.provider, resultat.data.redirect_url, true);
      window.location.assign(resultat.data.redirect_url);
    } catch {
      setEnCours(false);
      setErreur(t('outcomes.failed'));
    }
  }

  const chiffres = (valeur: string) => valeur.replace(/\D/g, '').slice(0, 6);

  return (
    <form onSubmit={(e) => void confirmer(e)} className="grid max-w-sm gap-3">
      {parMotDePasse ? null : (
        <div className="grid justify-items-start gap-1">
          <Button type="button" variant="outline" size="sm" disabled={enCours} onClick={() => void envoyerLeCode()}>
            {codeEnvoye ? t('resendCode') : t('sendCode')}
          </Button>
          {codeEnvoye ? (
            <p role="status" className="text-sm text-muted-foreground">
              {t('codeSent')}
            </p>
          ) : null}
        </div>
      )}
      <div className="grid gap-1.5">
        <Label htmlFor="preuve-de-liaison">{parMotDePasse ? t('password') : t('code')}</Label>
        {parMotDePasse ? (
          <Input
            id="preuve-de-liaison"
            profil="mot-de-passe"
            autoComplete="current-password"
            value={secret}
            onChange={(e) => setSecret(e.target.value)}
            required
          />
        ) : (
          <Input
            id="preuve-de-liaison"
            profil="code"
            placeholder="123456"
            autoComplete="one-time-code"
            value={secret}
            onChange={(e) => setSecret(chiffres(e.target.value))}
            required
          />
        )}
        <CodeDePreproduction code={apercu} onUtiliser={setSecret} />
      </div>
      {secondFacteur ? (
        <div className="grid gap-1.5">
          <Label htmlFor="second-facteur-de-liaison">{t('twoFactor')}</Label>
          <Input
            id="second-facteur-de-liaison"
            profil="code"
            placeholder="123456"
            autoComplete="one-time-code"
            value={facteur}
            onChange={(e) => setFacteur(chiffres(e.target.value))}
            required
          />
        </div>
      ) : null}
      {erreur ? (
        <p role="alert" className="text-sm text-destructive">
          {erreur}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={!prete || enCours}>
          {t(compte.linked ? 'confirmRemove' : 'confirmLink', { provider: NOMS[compte.provider] })}
        </Button>
        <Button type="button" variant="ghost" size="sm" disabled={enCours} onClick={onAnnuler}>
          {tCommun('cancel')}
        </Button>
      </div>
    </form>
  );
}
