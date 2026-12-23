'use client';

import { TriangleAlert } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { nomCompletDe } from '@/lib/identite';
import { formaterTelephone } from '@/lib/phone';
import type { RadarPublicationAccount, RadarPublicationListing } from '@/types/radar';
import type { ResumePublication } from './publication';

interface ConfirmerPublicationProps {
  readonly open: boolean;
  readonly nom: string | null;
  readonly resume: ResumePublication;
  /** Le compte qui sera créé (ou repris) : son nom, son numéro et son espace, redits ligne à ligne. */
  readonly compte: RadarPublicationAccount;
  /** Les annonces cochées : autant de biens publiés, chacun avec ses photos. */
  readonly annonces: readonly RadarPublicationListing[];
  /** TCK-2394 — sous mandat Takussan : le nom de l'espace des mandats ; `null` (ou absent) pour une publication à son compte. */
  readonly mandat?: string | null;
  readonly enCours: boolean;
  /** Le refus de l'API, déjà en libellé : le dialogue reste ouvert dessus, et le geste se réessaie. */
  readonly erreur: string | null;
  readonly onAnnuler: () => void;
  readonly onConfirmer: () => void;
}

/**
 * TCK-2389 — la confirmation explicite d'un geste lourd : ce qui sera créé au nom de quelqu'un, et le seul bouton qui
 * l'accomplit. Le dialogue ne se ferme pas pendant l'envoi, et reste ouvert sur un refus : le même geste se réessaie
 * sous la même clé d'idempotence.
 *
 * Clôture de fidélité du 2026-12-04 (TCK-3068, maquette `Confirmation` de `console-f12-publication`) : à son compte,
 * le récapitulatif se lit ligne à ligne — « 1 compte » (nom · numéro · sans mot de passe), « 1 espace », « N biens
 * publiés » (titre · photos) —, suivi de l'avertissement « ne se défait pas d'un clic », et le geste de sortie
 * s'appelle « Revenir à la vérification ». Sous mandat, la phrase de TCK-2394 reste (aucune maquette ne la redessine).
 */
export function ConfirmerPublication({ open, nom, resume, compte, annonces, mandat = null, enCours, erreur, onAnnuler, onConfirmer }: ConfirmerPublicationProps) {
  const t = useTranslations('superAdmin.pages.radar.publication.confirm');
  const tAnnonces = useTranslations('superAdmin.pages.radar.publication.listings');
  const tCompte = useTranslations('superAdmin.pages.radar.publication.account');
  const sousMandat = mandat !== null;
  const titre = sousMandat
    ? (nom ? t('mandateTitle', { name: nom }) : t('mandateTitleUnnamed'))
    : (nom ? t('title', { name: nom }) : t('titleUnnamed'));

  const lignes: { readonly cle: string; readonly libelle: string; readonly valeurs: readonly string[] }[] = resume.creeLeCompte
    ? [
        {
          cle: 'compte',
          libelle: t('rows.account'),
          valeurs: [[nomCompletDe(compte) ?? tCompte('noName'), formaterTelephone(compte.phone), t('rows.noPassword')].join(' · ')],
        },
        { cle: 'espace', libelle: t('rows.space'), valeurs: [compte.space_name] },
      ]
    : [{ cle: 'compte', libelle: t('rows.existingAccount'), valeurs: [nomCompletDe(compte) ?? tCompte('noName')] }];
  lignes.push({
    cle: 'biens',
    libelle: t('rows.properties', { biens: resume.biens }),
    valeurs: annonces.map((annonce) => `${annonce.title || tAnnonces('untitled')} · ${t('rows.photos', { photos: annonce.photos.length })}`),
  });

  return (
    <Dialog open={open} onOpenChange={(ouvert) => { if (!ouvert && !enCours) onAnnuler(); }}>
      <DialogContent className="sm:max-w-[34.75rem]">
        <DialogHeader>
          <DialogTitle>{titre}</DialogTitle>
          {sousMandat ? <DialogDescription>{t('mandateBody')}</DialogDescription> : null}
        </DialogHeader>
        {sousMandat ? (
          <p className="rounded-md bg-muted px-3 py-2 text-sm font-medium text-foreground" data-testid="radar-publication-resume">
            {t('mandateSummary', { biens: resume.biens, photos: resume.photos, space: mandat })}
          </p>
        ) : (
          <div className="space-y-3 text-ui">
            <dl className="divide-y divide-border rounded-lg border border-border px-3" data-testid="radar-publication-resume">
              {lignes.map((ligne) => (
                <div key={ligne.cle} className="flex gap-3 py-2">
                  <dt className="w-24 flex-none font-medium text-foreground">{ligne.libelle}</dt>
                  <dd className="min-w-0 space-y-0.5 text-encre-douce">
                    {ligne.valeurs.map((valeur, i) => <p key={i}>{valeur}</p>)}
                  </dd>
                </div>
              ))}
            </dl>
            <DialogDescription className="flex items-start gap-2 text-ui text-encre-douce">
              <TriangleAlert className="mt-px size-4 flex-none text-warning" aria-hidden="true" />
              {t('irreversible')}
            </DialogDescription>
          </div>
        )}
        {erreur ? (
          <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive" data-testid="radar-publication-confirm-erreur">
            {erreur}
          </p>
        ) : null}
        <DialogFooter>
          <Button type="button" variant="outline" disabled={enCours} onClick={onAnnuler}>{sousMandat ? t('cancel') : t('back')}</Button>
          <Button type="button" disabled={enCours || resume.biens === 0} onClick={onConfirmer}>
            {enCours ? t('publishing') : t('publish')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
