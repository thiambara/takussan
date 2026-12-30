'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Loader2 } from 'lucide-react';

import {
  deletePropertyAction,
  duplicatePropertyAction,
  updatePropertyVisibilityAction,
} from '@/app/actions/dashboard-properties';
import { usePublicationAvecCoordonnees } from '@/components/contact/PublicationAvecCoordonnees';
import { RefusDansLaSurface } from '@/components/feedback/RefusDansLaSurface';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useToast } from '@/components/ui/toast';
import { useEcriture } from '@/hooks/useEcriture';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { useEditionModifiee } from '@/lib/biens/edition-en-cours';
import { espaceDeLOnglet } from '@/lib/espace-de-l-onglet';
import { pendantLeGeste, useGesteEnVol } from '@/lib/biens/gestes-en-vol';

import { DialogueDeLEditionModifiee } from './DialogueDeLEditionModifiee';
import { DemandesEnAttenteDuBien } from './DemandesEnAttenteDuBien';
import { PasserLeBienDialog, type StatutQuiRetire } from './PasserLeBienDialog';
import { SondeDesDemandes } from './SondeDesDemandes';

/** Les gestes qui retirent le bien du site : ils se confirment avant de partir. */
export type GesteAConfirmer = 'archive' | 'unpublish';

type ResultatDAction = { ok: boolean; message?: string; data?: { status?: string | null } };

interface Options {
  /** La phrase du dialogue de suppression : la liste et la fiche ne disent pas la même chose. */
  readonly corpsDeSuppression: 'deleteBodyRow' | 'deleteBodyDetail';
  /** Après la suppression : la fiche quitte la page du bien, la liste se rafraîchit. */
  readonly apresSuppression: () => void;
}

/**
 * Les gestes rapides d'un bien, communs au menu de la fiche (`PropertyHeaderActions`, au téléphone
 * dans la feuille « ⋯ » de la coque) et à celui de la ligne de liste (`PropertyRowActions`).
 *
 * Réserve de verif-patrimoine (2026-11-12), décisions de la session :
 *
 * - (a) **Tout échec est rattrapé et se dit par un toast.** Une action serveur qui LÈVE (panne
 *   réseau : `TypeError: Failed to fetch`) n'était rattrapée nulle part : depuis la transition, elle
 *   atteignait la frontière `(dashboard)/error.tsx`, et la PAGE ENTIÈRE passait à l'écran d'erreur
 *   (relevé au navigateur sur « Dupliquer », non-GET bloqués). Le message posé à côté du menu ne se
 *   voyait pas non plus au téléphone. Exception : un geste qui a SON dialogue (supprimer, archiver,
 *   dépublier — P287.06) y dit son échec, et ne le ferme qu'au succès.
 * - (b) **Archiver et Dépublier se confirment** dans un dialogue qui nomme le bien et l'effet
 *   (« ne sera plus visible sur le site ») ; Dupliquer et les autres statuts restent en un geste,
 *   confirmé par un toast. TCK-3542, TCK-3775 — « Loué », « Vendu » et « Archiver » se confirment dans
 *   `PasserLeBienDialog`, qui montre ce qui reste ouvert ; « Indisponible » et « En maintenance » n'y passent que
 *   s'il y a quelque chose à montrer (`SondeDesDemandes`).
 */
export function useGestesRapides(
  property: { readonly id: number; readonly title: string; readonly status?: string | null },
  { corpsDeSuppression, apresSuppression }: Options,
): {
  /**
   * UN SEUL état « en vol » pour tous les gestes du bien : la transition de l'en-tête (Dupliquer,
   * Archiver, Dépublier, Supprimer) OU celle de la publication (Publier et les statuts, qui partent
   * par `usePublicationAvecCoordonnees`). Le « ⋯ », ses entrées et les boutons des dialogues le
   * lisent tous : le menu ne se désactivait que par la transition de l'en-tête, et pendant un statut
   * en vol un second statut ou « Dupliquer » pouvait partir (contre-vérification de 263df479b par
   * verif-commercial, 2026-11-12).
   */
  readonly enVol: boolean;
  readonly publier: () => void;
  readonly changerStatut: (status: string) => void;
  readonly dupliquer: () => void;
  readonly demanderConfirmation: (geste: GesteAConfirmer) => void;
  readonly demanderSuppression: () => void;
  readonly dialogues: ReactNode;
} {
  const t = useTranslations('propertyDashboard.actions');
  const router = useRouter();
  const toast = useToast();
  const messageErreur = useMessageErreurApi();
  const ecrire = useEcriture('bien');
  const [pending, startTransition] = useTransition();
  // L'erreur de la suppression : elle se dit DANS son dialogue.
  const [erreurDeSuppression, setErreurDeSuppression] = useState<string | null>(null);
  const [suppressionOuverte, setSuppressionOuverte] = useState(false);
  const [confirmationOuverte, setConfirmationOuverte] = useState(false);
  const [erreurDeConfirmation, setErreurDeConfirmation] = useState<string | null>(null);

  // TCK-3542 (P300.08) — « Loué » et « Vendu » montrent d'abord les demandes encore ouvertes du bien.
  const [statutPris, setStatutPris] = useState<StatutQuiRetire>('rented');
  const [statutPrisOuvert, setStatutPrisOuvert] = useState(false);
  const [aSonder, setASonder] = useState<StatutQuiRetire | null>(null);
  const ouvrirLeStatut = (statut: StatutQuiRetire) => {
    setStatutPris(statut);
    setStatutPrisOuvert(true);
  };

  const signalerEchec = (message: string) => toast.add({ title: message, type: 'error' });
  const signalerSucces = (message: string) => toast.add({ title: message, type: 'success' });

  /** Dépublier, depuis son dialogue : il se ferme au succès, et dit l'échec sur place (P287.06). */
  const lancer = (fn: () => Promise<ResultatDAction>, succes: string) => {
    setErreurDeConfirmation(null);
    startTransition(async () => {
      try {
        const result = await pendantLeGeste(property.id, fn);
        if (!result.ok) {
          setErreurDeConfirmation(result.message ?? t('error'));
          return;
        }
        setConfirmationOuverte(false);
        // TCK-597 (§8) — une mise en ligne qui revient `pending_review` n'est PAS publiée : l'agence
        // modère, et l'écran le dit au lieu d'annoncer un succès qui n'a pas eu lieu.
        signalerSucces(result.data?.status === 'pending_review' ? t('sentForReviewStatus') : succes);
      } catch (erreur) {
        setErreurDeConfirmation(messageErreur(erreur, t('error')));
      }
    });
  };

  // TCK-633 (lot C, décision 3) — publier passe par `POST …/publish` : un compte prêt publie au
  // premier geste, sinon « Vos coordonnées pour les intéressés » s'ouvre en boîte de dialogue. Un
  // statut affichable REMET EN LIGNE un bien public retiré par son statut (correction du lot C,
  // tour 2) : son refus ouvre la même boîte, qui rejoue ce statut avec `accept_terms`.
  const publication = usePublicationAvecCoordonnees(property.id, {
    onPublie: (statut, geste, enLigne) => {
      signalerSucces(
        statut === 'pending_review'
          ? // TCK-3357 (P279.01) — un statut ne rend ni public ni publié : seul « Publier » promet la mise en ligne.
            t(geste.type === 'publier' ? 'sentForReview' : 'sentForReviewStatus')
          : geste.type === 'statut'
            ? // TCK-4063 (P363.02) — sorti d'archive, le bien est « Disponible » mais privé : l'écran le dit.
              t(statut === 'available' && enLigne === false ? 'statusUpdatedOffline' : 'statusUpdated')
            : t('published'),
      );
    },
    onEchec: (message) => signalerEchec(message || t('error')),
  });
  // Contre-vérification de f02583f76 — le registre par bien survit au démontage du menu (la feuille
  // « ⋯ » de la fiche au téléphone) : la fiche remontée retrouve le geste en vol.
  const enVolAilleurs = useGesteEnVol(property.id);
  const enVol = pending || publication.enCours || enVolAilleurs || aSonder !== null;

  const confirmer = () => lancer(() => ecrire(() => updatePropertyVisibilityAction(property.id, 'private', espaceDeLOnglet()), { ids: [property.id] }), t('unpublished'));

  const dupliquer = () => {
    startTransition(async () => {
      try {
        const result = await pendantLeGeste(property.id, () =>
          // La page se relit après la navigation vers la copie.
          ecrire(() => duplicatePropertyAction(property.id, espaceDeLOnglet()), { relirePage: false }),
        );
        if (!result.ok) {
          signalerEchec(result.message ?? t('duplicateFailed'));
          return;
        }
        if (!result.data) {
          signalerEchec(t('duplicateFailed'));
          return;
        }
        signalerSucces(t('duplicated'));
        router.push(`/app/properties/${result.data.id}`);
        router.refresh();
      } catch (erreur) {
        signalerEchec(messageErreur(erreur, t('duplicateFailed')));
      }
    });
  };

  // TCK-3801 (P331.05, ADR-0154 § 3) — « Publier » et « Dupliquer » partent du bien enregistré : une correction en cours
  // dans la fiche se propose d'abord. Dans la liste, aucune édition ne se déclare : les gestes partent comme avant.
  const edition = useEditionModifiee(property.id);
  const [aDecider, setADecider] = useState<{ readonly geste: 'publier' | 'dupliquer'; readonly ouvert: boolean }>({ geste: 'publier', ouvert: false });
  const cesserDeDemander = () => setADecider((d) => ({ ...d, ouvert: false }));
  const enregistrerPuisPublier = () => {
    if (!edition) return;
    startTransition(async () => {
      const enregistre = await pendantLeGeste(property.id, edition.enregistrer);
      cesserDeDemander();
      if (enregistre) {
        publication.publier();
        return;
      }
      edition.montrer();
      signalerEchec(t('editionModifiee.nonPublie'));
    });
  };

  const supprimer = () => {
    setErreurDeSuppression(null);
    startTransition(async () => {
      try {
        const result = await pendantLeGeste(property.id, () =>
          // `apresSuppression` quitte la fiche, ou relit la liste.
          ecrire(() => deletePropertyAction(property.id, espaceDeLOnglet()), { relirePage: false }),
        );
        if (!result.ok) {
          setErreurDeSuppression(result.message ?? t('deleteFailed'));
          return;
        }
        setSuppressionOuverte(false);
        apresSuppression();
      } catch (erreur) {
        setErreurDeSuppression(messageErreur(erreur, t('deleteFailed')));
      }
    });
  };

  // Fermé pendant l'envoi, le dialogue emporterait l'échec : « Annuler » y est déjà inerte.
  const changerLaConfirmation = (ouverte: boolean) => {
    if (pending) return;
    setErreurDeConfirmation(null);
    setConfirmationOuverte(ouverte);
  };

  const dialogues = (
    <>
      {publication.dialogue}
      <DialogueDeLEditionModifiee
        ouvert={aDecider.ouvert}
        geste={aDecider.geste}
        enCours={enVol}
        onRester={cesserDeDemander}
        onEnregistrer={enregistrerPuisPublier}
        onSansLaCorrection={() => {
          cesserDeDemander();
          if (aDecider.geste === 'publier') publication.publier();
          else dupliquer();
        }}
      />
      <PasserLeBienDialog propertyId={property.id} title={property.title} statut={statutPris} open={statutPrisOuvert} onOpenChange={setStatutPrisOuvert} />
      {aSonder === null ? null : (
        <SondeDesDemandes
          propertyId={property.id}
          onLu={(aMontrer) => {
            setASonder(null);
            if (aMontrer) ouvrirLeStatut(aSonder);
            else publication.changerStatut(aSonder);
          }}
        />
      )}
      <Dialog open={confirmationOuverte} onOpenChange={changerLaConfirmation}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('unpublishTitle')}</DialogTitle>
            <DialogDescription>
              {t.rich('unpublishBody', {
                title: property.title,
                b: (chunks) => <strong>{chunks}</strong>,
              })}
            </DialogDescription>
          </DialogHeader>
          <RefusDansLaSurface raisons={erreurDeConfirmation === null ? [] : [erreurDeConfirmation]} />
          <DialogFooter>
            <Button variant="ghost" onClick={() => changerLaConfirmation(false)} disabled={enVol}>
              {t('cancel')}
            </Button>
            <Button onClick={confirmer} enAttente={enVol}>
              {enVol ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
              {t('unpublish')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={suppressionOuverte} onOpenChange={setSuppressionOuverte}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('deleteTitle')}</DialogTitle>
            <DialogDescription>
              {t.rich(corpsDeSuppression, {
                title: property.title,
                b: (chunks) => <strong>{chunks}</strong>,
              })}
            </DialogDescription>
          </DialogHeader>
          <DemandesEnAttenteDuBien propertyId={property.id} />
          {erreurDeSuppression ? (
            <p role="alert" className="text-sm text-destructive">
              {erreurDeSuppression}
            </p>
          ) : null}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setSuppressionOuverte(false)} disabled={enVol}>
              {t('cancel')}
            </Button>
            <Button variant="destructive" onClick={supprimer} enAttente={enVol}>
              {enVol ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
              {t('delete')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );

  return {
    enVol,
    publier: () => (edition ? setADecider({ geste: 'publier', ouvert: true }) : publication.publier()),
    changerStatut: (status) => {
      if (status === property.status) return;
      if (status === 'rented' || status === 'sold') {
        ouvrirLeStatut(status);
        return;
      }
      if (status === 'unavailable' || status === 'under_maintenance') {
        setASonder(status);
        return;
      }
      publication.changerStatut(status);
    },
    dupliquer: () => (edition ? setADecider({ geste: 'dupliquer', ouvert: true }) : dupliquer()),
    demanderConfirmation: (geste) => {
      if (geste === 'archive') ouvrirLeStatut('archived');
      else setConfirmationOuverte(true);
    },
    demanderSuppression: () => {
      setErreurDeSuppression(null);
      setSuppressionOuverte(true);
    },
    dialogues,
  };
}
