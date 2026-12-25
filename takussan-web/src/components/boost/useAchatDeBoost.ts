'use client';

import { useState } from 'react';

import { ApiError } from '@/lib/api';
import { erreurRemplaceLEcran } from '@/lib/nature-de-l-erreur';

import { useBoostProducts, useBuyBoost, useCredits, usePropertyBoosts } from './api';
import { effetAchat } from './effet-achat';
import { manqueDeCredits, type BoostProduct } from './types';

/**
 * TCK-2664 — LES RÈGLES d'un achat de mise en avant, sans texte, partagées par les deux points
 * d'entrée : le dialogue de la page d'un bien (`BoostDialog`) et le parcours de la page Crédits
 * (`MettreEnAvant`). Aucun des deux ne les réécrit : solde et montant manquant dits AVANT la
 * confirmation, effet sur le boost en place (TCK-824), refus `credits.insufficient` du serveur, clé
 * d'idempotence (TCK-822).
 *
 * La clé d'idempotence naît à l'ouverture et porte le BIEN et l'OFFRE : un « Confirmer » repris après
 * une réponse perdue ne débite pas deux fois, et choisir un autre bien ou une autre offre est un autre
 * achat (l'API refuserait un corps différent sous la même clé). Elle renaît après un achat réussi et à
 * la fermeture (`reinitialiser`).
 *
 * Un refus `credits.insufficient` (le solde a changé entre l'affichage et la confirmation) fait foi :
 * le solde est celui que le serveur vient de dire, jusqu'à ce que la relecture des crédits arrive —
 * le manque se recalcule, « Il vous restera » disparaît, la confirmation se ferme. La relecture faite,
 * le refus s'efface : c'est le solde relu qui parle (vérification de TCK-2664). Une relecture échouée
 * ne l'efface pas : le solde du refus reste le dernier vrai.
 *
 * TCK-3715 (P311.10) — le portefeuille est au personnel de l'agence, et un bailleur met en avant son propre bien : la
 * lecture des crédits lui rend 403. Ce refus n'est pas une panne : le solde est inconnu (`soldeReserve`), rien ne manque
 * tant que le serveur ne l'a pas dit, et c'est lui qui juge à l'achat.
 */
function nouvelleOuverture(): string {
  return globalThis.crypto.randomUUID();
}

export function useAchatDeBoost({
  propertyId,
  ouvert,
  choixInitial = null,
}: {
  readonly propertyId: number | null;
  readonly ouvert: boolean;
  /** L'offre déjà choisie à l'ouverture (« Remonter · 5 », « Relancer · 20 »). */
  readonly choixInitial?: number | null;
}) {
  const credits = useCredits(ouvert);
  const offres = useBoostProducts(ouvert);
  const [choix, setChoix] = useState<number | null>(choixInitial);
  const [ouverture, setOuverture] = useState(nouvelleOuverture);
  const achat = useBuyBoost(propertyId ?? 0, `${ouverture}-${propertyId ?? 0}-${choix ?? 0}`);
  const enPlace = usePropertyBoosts(propertyId ?? 0, ouvert && propertyId !== null);
  const [maintenant] = useState(() => Date.now());

  const refusSolde = manqueDeCredits(achat.error);
  const portefeuilleFerme = credits.data === undefined && credits.error instanceof ApiError && credits.error.status === 403;
  const soldeReserve = portefeuilleFerme && !refusSolde;
  const solde = refusSolde ? refusSolde.balance : (credits.data?.data.balance ?? 0);
  const liste = offres.data?.data ?? [];
  const offre = liste.find((p) => p.id === choix) ?? null;
  const manqueDe = (p: BoostProduct) => (soldeReserve ? 0 : Math.max(0, p.price_credits - solde));

  return {
    solde,
    /** Le lecteur n'a pas droit au solde : `solde` ne vaut rien, on ne l'affiche pas. */
    soldeReserve,
    lots: credits.data?.data.lots ?? [],
    offres: liste,
    choix,
    choisir: setChoix,
    offre,
    /** Ce qu'il manque pour l'offre choisie (0 : couverte). */
    manque: offre ? manqueDe(offre) : 0,
    manqueDe,
    /** Le refus du serveur, si le solde a changé entre l'affichage et la confirmation. */
    refusSolde,
    effet: effetAchat(offre, enPlace.data?.data ?? [], enPlace.data?.bump_available_at ?? null, maintenant),
    /** TCK-3608 — le bail qui tient le bien choisi, dit avant l'achat ; il ne ferme pas la confirmation. */
    bail: enPlace.data?.ongoing_lease ?? null,
    chargement: credits.isLoading || offres.isLoading || (propertyId !== null && enPlace.isLoading),
    echec: (credits.isError && !portefeuilleFerme) || offres.isError || (propertyId !== null && enPlace.isError),
    /** Le solde et les offres seuls : le parcours de la page Crédits ne masque pas tout pour un bien. */
    chargementDesOffres: credits.isLoading || offres.isLoading,
    // P284.09 (TCK-3376) — une relecture en panne garde le dernier solde et les dernières offres : le parcours porte la
    // recherche en cours, et l'API juge le solde à l'achat.
    echecDesOffres: erreurRemplaceLEcran(credits) || erreurRemplaceLEcran(offres),
    /** Les boosts en place du bien choisi : tant qu'ils se lisent, l'effet de l'achat n'est pas connu. */
    chargementDuBien: propertyId !== null && enPlace.isLoading,
    echecDuBien: propertyId !== null && enPlace.isError,
    relire: () => {
      void credits.refetch();
      void offres.refetch();
      if (propertyId !== null) void enPlace.refetch();
    },
    achat,
    /** Confirme l'offre choisie si le solde la couvre ; la clé renaît après la réussite. */
    confirmer: (onSuccess?: () => void) => {
      if (!offre || manqueDe(offre) > 0 || propertyId === null) return;
      achat.mutate(
        { product_id: offre.id },
        {
          onSuccess: () => {
            setOuverture(nouvelleOuverture());
            onSuccess?.();
          },
          onError: (erreur) => {
            // Relire LA lecture des crédits (`['credits', 1]`, celle de la page Crédits aussi) : le solde
            // affiché suit, puis le refus s'efface. Une relecture qui ÉCHOUE garde le refus : effacé, il
            // rendrait la parole au solde d'avant le refus, et « Il vous restera » reviendrait (`refetch()`
            // se résout aussi sur un échec, l'erreur dans son résultat).
            if (manqueDeCredits(erreur))
              void Promise.resolve(credits.refetch()).then((relu) => {
                if (relu.isSuccess) achat.reset();
              });
          },
        },
      );
    },
    reinitialiser: () => {
      setChoix(null);
      setOuverture(nouvelleOuverture());
      achat.reset();
    },
  };
}
