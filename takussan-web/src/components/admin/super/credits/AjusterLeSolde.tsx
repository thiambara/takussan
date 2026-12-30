'use client';

import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { ArrowRight, CircleCheckBig } from 'lucide-react';

import { RecapitulatifDuGeste, SecondFacteur, usePeutAgir } from '@/components/admin/super/briques';
import { adjustCreditWallet } from '@/components/boost/admin/api';
import { manqueDeCredits } from '@/components/boost/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { GESTE_SUPER_ADMIN } from '@/lib/navigation/inventaire-console';
import { clesDesCredits } from '@/lib/queries/super-admin-credits';
import { cn } from '@/lib/utils';

/**
 * TCK-3049 (audit 10, chantier G) — **« Ajuster le solde »** d'une agence : un montant signé et un motif, puis le
 * récapitulatif du geste (TCK-3070) et le second facteur (step-up de l'API).
 *
 *  · « Solde après » suit la saisie : un « -200 » tapé pour « -20 » se voit AVANT de partir ;
 *  · un débit qui rendrait le solde négatif est refusé avant l'envoi (bouton inactif, message), et le refus
 *    `credits.insufficient` de l'API — le solde a pu changer entre-temps — dit le même message, jamais le `message` brut ;
 *  · le bouton nomme l'agence et le geste (« Créditer 20 crédits à Dakar Immo ») ;
 *  · montant entier non nul (le signe moins typographique « − » est accepté), motif d'au moins 5 caractères.
 *
 * Le geste est celui du `super_admin` (`admin/credit-wallets/{agency}/adjustments` n'en déclare aucun) : sans lui, rien
 * n'est rendu. Jamais monté au téléphone (`Portefeuille`).
 */

const MOTIF_MINIMUM = 5;

/** « +20 », « -20 », « −20 » (U+2212) → 20, -20, -20 ; toute autre saisie → `null`. */
export function lireLeMontant(saisie: string): number | null {
  const texte = saisie.trim().replace(/−/g, '-').replace(/\s/g, '');
  if (!/^[+-]?\d{1,6}$/.test(texte)) return null;
  const n = Number(texte);
  return Number.isInteger(n) && n !== 0 ? n : null;
}

export function AjusterLeSolde({ agence, solde }: { readonly agence: { readonly id: number; readonly name: string }; readonly solde: number }) {
  const t = useTranslations('superAdmin.credits.ajuster');
  const tCredits = useTranslations('superAdmin.credits');
  const queryClient = useQueryClient();
  const peut = usePeutAgir(GESTE_SUPER_ADMIN);
  const [montant, setMontant] = useState('');
  const [motif, setMotif] = useState('');
  const [recapitulatif, setRecapitulatif] = useState(false);
  const [refusDuServeur, setRefusDuServeur] = useState<number | null>(null);
  const [reussi, setReussi] = useState<{ readonly montant: number; readonly solde: number } | null>(null);

  if (!peut) return null;

  const valeur = lireLeMontant(montant);
  const apres = valeur === null ? null : solde + valeur;
  const negatif = apres !== null && apres < 0;
  // Le refus de l'API fait foi tant que la saisie ne change pas : le solde qu'il dit est le plus récent.
  const plafond = refusDuServeur ?? solde;
  const motifValide = motif.trim().length >= MOTIF_MINIMUM;
  const pret = valeur !== null && !negatif && refusDuServeur === null && motifValide;
  const saisieIllisible = montant.trim() !== '' && valeur === null;

  const libelleDuBouton =
    valeur === null || negatif
      ? valeur !== null && valeur < 0
        ? t('debiter', { count: -valeur, agence: agence.name })
        : t('neutre', { agence: agence.name })
      : valeur > 0
        ? t('crediter', { count: valeur, agence: agence.name })
        : t('debiter', { count: -valeur, agence: agence.name });

  const changerMontant = (texte: string) => {
    setMontant(texte);
    setRefusDuServeur(null);
    setReussi(null);
  };

  return (
    <aside className="max-xl:mt-6 xl:w-[20rem] xl:flex-none xl:self-start" aria-labelledby="ajuster-le-solde" data-testid="ajuster-le-solde">
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <h2 id="ajuster-le-solde" className="border-b border-border px-4 py-3 text-[0.9375rem] font-semibold">{t('titre')}</h2>
        <form
          className="space-y-4 p-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (pret) setRecapitulatif(true);
          }}
        >
          {reussi ? (
            <p role="status" className="flex items-center gap-2 rounded-lg bg-success/12 px-3 py-2 text-[0.8125rem] font-medium text-success" data-testid="ajustement-reussi">
              <CircleCheckBig className="size-4 flex-none" aria-hidden="true" />
              <span>
                {t('reussi')}{' '}
                {reussi.montant > 0
                  ? t('reussiCredit', { count: reussi.montant, solde: reussi.solde })
                  : t('reussiDebit', { count: -reussi.montant, solde: reussi.solde })}
              </span>
            </p>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor="ajustement-montant">{t('montant')}</Label>
            <Input
              profil="entier"
              id="ajustement-montant"
              placeholder={t('montantPlaceholder')}
              value={montant}
              onChange={(e) => changerMontant(e.target.value)}
              aria-invalid={negatif || refusDuServeur !== null || saisieIllisible || undefined}
              aria-describedby="ajustement-montant-aide"
            />
            {negatif || refusDuServeur !== null ? (
              <p id="ajustement-montant-aide" role="alert" className="text-detail text-destructive" data-testid="ajustement-negatif">
                {t('negatif', { count: plafond })}
              </p>
            ) : (
              <p id="ajustement-montant-aide" className="text-detail text-muted-foreground">
                {saisieIllisible ? t('montantInvalide') : t('montantAide')}
              </p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ajustement-motif">{t('motif')}</Label>
            <Input
              profil="phrase"
              id="ajustement-motif"
              placeholder={t('motifPlaceholder')}
              value={motif}
              onChange={(e) => {
                setMotif(e.target.value);
                setReussi(null);
              }}
              aria-describedby="ajustement-motif-aide"
            />
            <p id="ajustement-motif-aide" className="text-detail text-muted-foreground">{t('motifAide')}</p>
          </div>
          <div
            className={cn('flex items-center gap-2 rounded-lg px-3 py-2.5 text-[0.8125rem] tabular-nums', negatif ? 'bg-destructive/[0.07]' : 'bg-muted/70')}
            data-testid="solde-apres"
          >
            <span className="text-muted-foreground">{t('soldeApres')}</span>
            <span className="ml-auto">{solde}</span>
            <ArrowRight className="size-3.5 text-muted-foreground" aria-hidden="true" />
            <strong className={cn('font-semibold', negatif && 'text-destructive')}>
              {apres === null ? '—' : tCredits('credits', { count: apres })}
            </strong>
          </div>
          <Button type="submit" className="w-full" disabled={!pret} data-testid="ajustement-envoyer">
            {libelleDuBouton}
          </Button>
          <SecondFacteur />
        </form>
      </div>

      {valeur !== null ? (
        <RecapitulatifDuGeste
          ouvert={recapitulatif}
          surChangementOuvert={setRecapitulatif}
          titre={valeur > 0 ? t('recapCrediter', { count: valeur, agence: agence.name }) : t('recapDebiter', { count: -valeur, agence: agence.name })}
          effet={
            <p>
              {t.rich('recapEffet', {
                agence: agence.name,
                avant: tCredits('credits', { count: solde }),
                apres: tCredits('credits', { count: solde + valeur }),
                motif: motif.trim(),
                fort: (c) => <strong>{c}</strong>,
              })}
            </p>
          }
          libelleConfirmer={valeur > 0 ? t('recapVerbeCrediter', { count: valeur }) : t('recapVerbeDebiter', { count: -valeur })}
          ton={valeur > 0 ? 'primary' : 'destructive'}
          repliDErreur={t('echec')}
          surConfirmer={() => adjustCreditWallet(agence.id, { amount: valeur, reason: motif.trim() })}
          surErreur={(erreur) => {
            const manque = manqueDeCredits(erreur);
            if (!manque) return false;
            // Le solde a changé entre l'affichage et l'envoi : le message d'avant l'envoi, avec le solde du refus.
            setRefusDuServeur(manque.balance);
            setRecapitulatif(false);
            // …et le solde affiché rattrape celui du serveur.
            void queryClient.invalidateQueries({ queryKey: clesDesCredits.tout });
            return true;
          }}
          surSucces={(reponse) => {
            setReussi({ montant: valeur, solde: reponse.data.balance });
            setMontant('');
            setMotif('');
            return queryClient.invalidateQueries({ queryKey: clesDesCredits.tout });
          }}
        />
      ) : null}
    </aside>
  );
}
