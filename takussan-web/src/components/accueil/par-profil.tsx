'use client';

/**
 * Les blocs de l'accueil `/app`, chacun dans le morceau de son profil (TCK-4105).
 *
 * Un composant client importé par une page part dans le JavaScript de la PAGE, rendu ou non : l'agent
 * téléchargeait l'accueil du locataire, du bailleur, de l'admin, du client et du prestataire. Ce module
 * est `'use client'` exprès : `dynamic` appelé depuis un composant serveur ne découpe rien. Le rendu du
 * serveur, lui, est inchangé : le HTML arrive complet, et Next annonce les morceaux du profil rendu.
 */
import dynamic from 'next/dynamic';

export const AFaireAdmin = dynamic(() => import('./admin').then((m) => m.AFaireAdmin));
export const PlaceDeLEquipe = dynamic(() => import('./admin').then((m) => m.PlaceDeLEquipe));
export const ResumeDuJour = dynamic(() => import('./admin').then((m) => m.ResumeDuJour));

export const AFaireBailleur = dynamic(() => import('./bailleur').then((m) => m.AFaireBailleur));
export const DemarrerDuBailleur = dynamic(() => import('./bailleur').then((m) => m.DemarrerDuBailleur));
export const EnCoursSurVosBiens = dynamic(() => import('./bailleur').then((m) => m.EnCoursSurVosBiens));
export const PlaceDesLoyers = dynamic(() => import('./bailleur').then((m) => m.PlaceDesLoyers));
export const ResumeDuBailleur = dynamic(() => import('./bailleur').then((m) => m.ResumeDuBailleur));

export const FavorisQuiBougent = dynamic(() => import('./client').then((m) => m.FavorisQuiBougent));
export const ChercherUnBien = dynamic(() => import('./client').then((m) => m.ChercherUnBien));
export const PublierUnBien = dynamic(() => import('./client').then((m) => m.PublierUnBien));
export const SiAucuneRecherche = dynamic(() => import('./client').then((m) => m.SiAucuneRecherche));
export const ReponseRecue = dynamic(() => import('./client').then((m) => m.ReponseRecue));
export const VosRecherches = dynamic(() => import('./client').then((m) => m.VosRecherches));
export const VosVisites = dynamic(() => import('./client').then((m) => m.VosVisites));

export const CarteDuLogement = dynamic(() => import('./locataire').then((m) => m.CarteDuLogement));
export const CarteDuLoyer = dynamic(() => import('./locataire').then((m) => m.CarteDuLoyer));
export const DerniersPaiements = dynamic(() => import('./locataire').then((m) => m.DerniersPaiements));
export const EcheancesDes30Jours = dynamic(() => import('./locataire').then((m) => m.EcheancesDes30Jours));
export const EntreeDansLesLieux = dynamic(() => import('./locataire').then((m) => m.EntreeDansLesLieux));
export const ErreurDeLaSituation = dynamic(() => import('./locataire').then((m) => m.ErreurDeLaSituation));
export const InterventionsEnCours = dynamic(() => import('./locataire').then((m) => m.InterventionsEnCours));
export const LoyerDuLocataireAussi = dynamic(() => import('./locataire').then((m) => m.LoyerDuLocataireAussi));
export const MonLogement = dynamic(() => import('./locataire').then((m) => m.MonLogement));
export const ResumeDuLocataire = dynamic(() => import('./locataire').then((m) => m.ResumeDuLocataire));

export const AChiffrer = dynamic(() => import('./prestataire').then((m) => m.AChiffrer));
export const JourneeDuPrestataire = dynamic(() => import('./prestataire').then((m) => m.JourneeDuPrestataire));
export const ResumeDuPrestataire = dynamic(() => import('./prestataire').then((m) => m.ResumeDuPrestataire));
export const InterventionQuiAttend = dynamic(() => import('./prestataire').then((m) => m.InterventionQuiAttend));

export const MaJournee = dynamic(() => import('@/components/journee/MaJournee').then((m) => m.MaJournee));
export const TenantOnboardingChecklistWidget = dynamic(() => import('@/components/tenant/TenantOnboardingChecklistWidget').then((m) => m.TenantOnboardingChecklistWidget));
export const DashboardEmpty = dynamic(() => import('@/components/dashboard/DashboardEmpty').then((m) => m.DashboardEmpty));
export const BrandingBanner = dynamic(() => import('@/components/agency/BrandingBanner').then((m) => m.BrandingBanner));
