import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { estIgnoreParGit } from '@/test/ignores-git.mjs';

/**
 * P269.12 (TCK-3287) — une lecture en échec ne se rend pas comme un vide : le pendant, pour les lectures, de
 * `mutations-chemin-d-erreur.p228-06.test.ts`.
 *
 * Ce test lit le CODE, borné au cas dangereux : une lecture faite dans une fonction qui rend un état vide ou juge une
 * liste vide (`<EmptyState`, `.length === 0`, `.length > 0 ?`), et dont cette fonction ne regarde jamais l'échec.
 * L'échec est regardé si l'un de ces points vaut :
 * - la fonction lit `x.isError`, `x.error`, `x.status` ou `x.isSuccess` ;
 * - `x` est passée entière (`lectureManquante(x)`, `<EchecDeLecture lectures={[x]} />`, `<QueryBoundary query={x}>`) ;
 * - `const { … } = useXxx(…)` prend `isError`, `error`, `status` ou `isSuccess`.
 *
 * Une lecture est un appel à `useQuery`, `useApiQuery`, `useInfiniteQuery`, ou à un crochet `useXxx` de `src/` qui en
 * rend un. Le relevé juge que l'échec est LU, pas qu'il est bien dit : `x.isError` dans un calcul suffit à le taire.
 * Il ne voit ni un état vide rendu par un composant enfant, ni un crochet qui compose plusieurs lectures.
 *
 * Une lecture neuve qui rougit : `EchecDeLecture` (`components/feedback`) à la place du vide. Sinon, un motif dans
 * `SANS_DANGER`.
 */

const SRC = path.resolve(__dirname, '../..');

/** Relues le 2026-12-23 : l'échec s'y tait, et l'écran n'affirme rien de faux. `chemin sous src/components › fonction › lecture`. */
const SANS_DANGER: readonly (readonly [motif: string, lectures: readonly string[]])[] = [
  [
    "complément facultatif : sans réponse, ni nombre ni phrase",
    [
      "accueil/admin/ResumeDuJour.tsx › ResumeDuJour › useDemandesAAttribuer",
      "accueil/admin/ResumeDuJour.tsx › ResumeDuJour › useVisitesAConfirmer",
      "admin/finances/argent/EncaissementsAgence.tsx › EncaissementsAgence › payes",
      "admin/finances/argent/EncaissementsAgence.tsx › EncaissementsAgence › echoues",
      "admin/finances/argent/EncaissementsAgence.tsx › EncaissementsAgence › enAttente",
      "admin/finances/argent/EncaissementsAgence.tsx › EncaissementsAgence › virementsEnAttente",
      "admin/reconciliation/reste/ResteARapprocher.tsx › ListeDuReste › avecSuggestion",
      "admin/super/alertes/JournalDesAlertes.tsx › JournalDesAlertes › toutes",
      "admin/super/alertes/JournalDesAlertes.tsx › JournalDesAlertes › useCompteAVoir",
      "admin/super/alertes/JournalDesAlertes.tsx › JournalDesAlertes › useReglesSiSuperAdmin",
      "admin/super/kyc/FileKyc.tsx › FileKyc › aInstruire",
      "admin/super/mise-en-avant/AgencesDansLAnnuaire.tsx › OffrirUnePlace › portefeuille",
      "admin/super/mise-en-avant/OffrirUneVedette.tsx › OffrirUneVedette › portefeuille",
      "admin/super/moderation/conversations/FileDesConversations.tsx › FileDesConversations › comptesDeLaModeration",
      "admin/super/passages/FileDesPassages.tsx › FileDesPassages › derniere",
      "admin/super/radar/annonceur/RadarAdvertiserList.tsx › FilesDesAnnonceurs › tableau",
      "admin/super/radar/cibles/PanneauCible.tsx › FormulaireCible › manques",
      "admin/super/radar/cibles/RadarCibleFiche.tsx › RadarCibleFiche › sources",
      "admin/super/radar/cibles/RadarCibles.tsx › RadarCibles › sources",
      "admin/super/radar/observatoire/MarcheRadar.tsx › MarcheRadar › tableau",
      "admin/super/utilisateurs/ListeDesUtilisateurs.tsx › ListeDesUtilisateurs › comptesALArrivee",
      "credits/MettreEnAvant.tsx › ChoixDuBien › enLigne",
      "customer-dashboard/fiche/DossierDuClient.tsx › DossierDuClient › correspondances",
      "home/Navbar.tsx › Navbar › typeCounts",
      "journee/MaJournee.tsx › MaJournee › visitesDeLaSemaine",
      "journee/MaJournee.tsx › MaJournee › relances",
      "journee/MaJournee.tsx › MaJournee › prospects",
      "leads/ContactLeadsInbox.tsx › ContactLeadsInbox › aTraiter",
      "leads/ContactLeadsInbox.tsx › ContactLeadsInbox › nonAttribuees",
      "leads/ContactLeadsInbox.tsx › ContactLeadsInbox › enRetard",
      "leads/ContactLeadsInbox.tsx › ContactLeadsInbox › creneaux",
      "leases/liste/ListeDesBauxDeLAgence.tsx › ListeDesBauxDeLAgence › resume",
      "leases/liste/ListeDesBauxDeLAgence.tsx › CorpsDeLaListe › listes",
      "maintenance/acteurs/InterventionsDuPrestataire.tsx › MesFactures › aPercevoirLues",
      "onboarding/orientation/EtapeChercheur.tsx › EtapeChercheur › compte",
    ],
  ],
  [
    "bloc secondaire : sans réponse, il disparaît sans rien affirmer",
    [
      "accueil/bailleur/EnCoursSurVosBiens.tsx › EnCoursSurVosBiens › enCours",
      "accueil/bailleur/EnCoursSurVosBiens.tsx › EnCoursSurVosBiens › useProchainReversement",
      "accueil/client/VosRecherches.tsx › VosRecherches › lues",
      "admin/ModerationDetail.tsx › ModerationDetail › reportsData",
      "admin/ModerationDetail.tsx › ModerationDetail › resumeLu",
      "admin/reconciliation/reste/ResteARapprocher.tsx › BanquesPrisesEnCharge › lecture",
      "admin/reconciliation/reste/ResteARapprocher.tsx › ListeDuReste › suggestions",
      "admin-agency/fiche/SectionFichePublique.tsx › SectionFichePublique › plusVus",
      "credits/MettreLAgenceEnAvant.tsx › MettreLAgenceEnAvant › lecture",
      "crm/CustomerReferent.tsx › CustomerReferent › agents",
      "journee/MaJournee.tsx › MaJournee › useSuggestionsDeLaJournee",
      "maintenance/acteurs/MesDemandesDuLocataire.tsx › MesDemandesDuLocataire › fiche",
      "messages/ChatView.tsx › FilOuvert › contexteData",
      "messages/EnTeteDuFil.tsx › EnTeteDuFil › contexteData",
      "messages/engagements/EngagementsDuFil.tsx › EngagementsDuFil › useApiQuery",
      "tenant/TenantOnboardingChecklistWidget.tsx › TenantOnboardingChecklistWidget › leasesQuery",
      "visits/compte-rendu/AvantCetteVisite.tsx › AvantCetteVisite › lecture",
      "visits/fiche/FicheDeLaVisite.tsx › BiensCorrespondants › lu",
      "visits/fiche/FicheDeLaVisite.tsx › SesVisites › lu",
    ],
  ],
  [
    "repli : une valeur déjà connue tient lieu de réponse, et rien n'est affirmé",
    [
      "admin/reconciliation/reste/ResteARapprocher.tsx › ListeDuReste › releves",
      "admin/super/integrations.tsx › PageDesIntegrations › tous",
      "admin/super/kyc-queue.tsx › KycDecisionPanel › agence",
      "admin/super/radar/cibles/PanneauCible.tsx › FormulaireCible › sources",
      "admin/super/reversements/Reversements.tsx › Reversements › resume",
      "layout/EspaceAccessible.tsx › EspacePerdu › useMyProfiles",
      "layout/console/CompteDeConsole.tsx › useEspaceTakussan › useQuery",
      "leases/LeaseSchedule.tsx › LeaseSchedule › mesProfils",
      "messages/ChatView.tsx › FilOuvert › conversationData",
      "onboarding/orientation/EtapeChercheur.tsx › EtapeChercheur › existantes",
      "pieces/VosPieces.tsx › VosPieces › profils",
    ],
  ],
  [
    "tri facultatif : sans réponse, la démarche reste proposée (`WizardDraftsBanner.profil.tck-3599.test.tsx`)",
    ["wizard/WizardDraftsBanner.tsx › WizardDraftsBanner › profils"],
  ],
  [
    "place du compte sur le bien (TCK-3951) : sans réponse, la réservation reste offerte et l'API garde ses refus (`BookingTunnel.tck-2510.test.tsx`)",
    ["bookings/BookingTunnel.tsx › BookingTunnel › resolution"],
  ],
  [
    "échec dit : `!fiche` rend `LectureIndisponible` et sa relance",
    [
      "admin/super/biens/FicheDuBien.tsx › FicheDuBien › lecture",
    ],
  ],
];

/**
 * La dette du 2026-12-23, lue dans le code et non mesurée : ce que l'écran laisse croire quand la lecture échoue. Cette
 * liste ne peut que baisser : `OUVERTES_AU_PLUS` se rabaisse avec elle.
 */
const OUVERTES: Readonly<Record<string, string>> = {
  "admin/AuditTrail.tsx › AuditTrail › membersQuery": "le filtre par membre n'offre personne",
  "admin/equipe/FicheDuMembre.tsx › FicheDuMembre › ficheApi": "« 0 bien » possible quand la ligne ne porte pas son compte",
  "admin/super/ai/AiModelsPanel.tsx › AiModelsPanel › providers": "« Ajouter » fermé et menu de fournisseurs vide, sans raison",
  "admin/super/ai/AiModelsPanel.tsx › AiModelsPanel › roles": "le retrait d'un modèle ne dit plus qui l'emploie",
  "admin/super/ai/AiRolesPanel.tsx › AiRolesPanel › usages": "une incohérence n'est plus signalée",
  "admin/super/failed-jobs.tsx › FailedJobsConsole › tous": "liste filtrée : « Tout rejouer » fermé, sans raison",
  "admin/super/mise-en-avant/AgencesDansLAnnuaire.tsx › OffrirUnePlace › villes": "liste de villes vide",
  "admin/super/mise-en-avant/OffrirUneVedette.tsx › OffrirUneVedette › produits": "aucune durée à choisir",
  "admin/super/radar/fiche/ChampQuartier.tsx › ChampQuartier › villes": "liste de villes vide",
  "admin/super/radar/fiche/ChampQuartier.tsx › ChampQuartier › quartiers": "liste de quartiers vide",
  "admin/super/referentiels/QuartiersDuReferentiel.tsx › QuartiersDuReferentiel › villes": "liste de villes vide",
  "billing/AdminAgencySubscriptionPanel.tsx › DialogueChangerDePlan › abonnement": "ouvert depuis « ⋯ » : dit que l'agence n'a aucun plan",
  "billing/AdminAgencySubscriptionPanel.tsx › DialogueChangerDePlan › plans": "aucun plan à choisir",
  "commissions/VueAdmin.tsx › VueAdmin › payees": "le bloc des commissions payées disparaît",
  "credits/PageCredits.tsx › PageCredits › profils": "une agence se lit comme un espace, sans sa mise en avant",
  "credits/PageCredits.tsx › PageCredits › suggestions": "état vide des biens à pousser",
  "crm/HandoverWizard.tsx › HandoverWizard › agents": "aucun successeur à choisir",
  "leases/CreateLeaseForm.tsx › FormulaireDuBail › locataireQuery": "le locataire retenu perd son nom",
  "messages/boite/PilotageDeLaBoite.tsx › DialogueConfier › useConversationContext": "aucun collègue à choisir",
  "messages/salle/BlocDeLaSalle.tsx › Bloc › useMessagesInfinite": "la salle se dit sans message",
  "owners/OwnersList.tsx › OwnersList › ownersQuery": "une vue filtrée garde la liste d'arrivée",
  "owners/fiche/PiecesDuBailleur.tsx › PiecesDuBailleur › documents": "dossier de pièces dit vide",
  "payments/CustomerPayments.tsx › CustomerPayments › resumeQ": "le loyer dû et le bail disparaissent",
  "profile/ProfileReviewsList.tsx › ReceivedReviewsInbox › propertiesQuery": "le filtre par bien n'offre aucun bien",
  "property-dashboard/ChangerLeTitulaire.tsx › DialogueDuTransfert › bailleurs": "« aucun bailleur » au changement de titulaire",
  "publication/PublierSansCompte.tsx › PublierSansCompte › equipements": "aucun équipement à cocher",
  "service-providers/ServiceProvidersList.tsx › ServiceProvidersList › filtreeQuery": "une liste filtrée montre tout le carnet",
  "visits/par-le-temps/VisitesParLeTemps.tsx › AujourdhuiDuTelephone › aClore": "les visites à clore disparaissent",
  "visits/par-le-temps/VisitesParLeTemps.tsx › AujourdhuiDuTelephone › aConfirmer": "les visites à confirmer disparaissent",
  "visits/par-le-temps/VisitesParLeTemps.tsx › AujourdhuiDuTelephone › plusTard": "les visites à venir disparaissent",
};

const OUVERTES_AU_PLUS = 30;

const LECTURES_DE_BASE = ['useQuery', 'useApiQuery', 'useInfiniteQuery'];
const LIT_L_ECHEC = ['isError', 'error', 'status', 'isSuccess'];

function fichiersSource(dossier: string): string[] {
  return fs.readdirSync(dossier, { withFileTypes: true }).flatMap((e) => {
    const chemin = path.join(dossier, e.name);
    if (e.isDirectory()) return e.name === '__tests__' ? [] : fichiersSource(chemin);
    return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) && !estIgnoreParGit(chemin) ? [chemin] : [];
  });
}

function sansCommentaires(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');
}

/** Le texte parenthésé (ou accoladé) qui s'ouvre à `ouvrante`, délimiteurs compris. */
function bloc(source: string, ouvrante: number): string {
  let profondeur = 0;
  for (let i = ouvrante; i < source.length; i++) {
    if ('({['.includes(source[i])) profondeur++;
    else if (')}]'.includes(source[i]) && --profondeur === 0) return source.slice(ouvrante, i + 1);
  }
  return source.slice(ouvrante);
}

/** Les crochets de lecture : ceux de base, et tout `function useXxx(…)` qui rend l'un d'eux, tout de suite ou par une variable, de proche en proche. */
function crochetsDeLecture(sources: readonly string[]): Set<string> {
  const corps = sources.flatMap((source) =>
    [...source.matchAll(/function (use\w+)\s*(?:<[^(]*>)?\(/g)].map((m) => {
      const parametres = m.index + m[0].length - 1;
      return { nom: m[1], texte: bloc(source, source.indexOf('{', parametres + bloc(source, parametres).length)) };
    }),
  );
  const lectures = new Set(LECTURES_DE_BASE);
  for (let avant = 0; avant !== lectures.size; ) {
    avant = lectures.size;
    for (const { nom, texte } of corps) {
      const rendues = [
        ...texte.matchAll(/\breturn (use\w+)\b/g),
        // Rangée dans une variable, puis rendue telle quelle (`useListeAmorcee`).
        ...[...texte.matchAll(/\bconst (\w+)\s*=\s*(use\w+)\b/g)].filter((c) => new RegExp(`\\breturn ${c[1]};`).test(texte)).map((c) => [c[0], c[2]]),
      ];
      if (rendues.some((r) => lectures.has(r[1]))) lectures.add(nom);
    }
  }
  return lectures;
}

/** Les fonctions de premier niveau d'un fichier, chacune jusqu'à la suivante. */
function fonctions(source: string): { readonly nom: string; readonly texte: string }[] {
  const tetes = [
    ...source.matchAll(/^(?:export )?(?:default )?(?:async )?function (\w+)|^(?:export )?const (\w+)\s*(?::[^=]+)?=\s*(?:async )?\(/gm),
  ];
  return tetes.map((t, i) => ({ nom: t[1] ?? t[2], texte: source.slice(t.index, tetes[i + 1]?.index ?? source.length) }));
}

/** Les lectures d'un fichier : leur nombre, et celles dont l'échec est tu à côté d'un état vide (`fonction › lecture`). */
function releverLesLectures(source: string, crochets: ReadonlySet<string>): { readonly total: number; readonly tues: string[] } {
  let total = 0;
  const tues = new Set<string>();
  const appel = new RegExp(`(?<!function )\\b(${[...crochets].join('|')})\\s*(?:<[^;=]*?>)?\\(`, 'g');
  for (const { nom, texte } of fonctions(source)) {
    const jugeUnVide = /<EmptyState\b|\.length === 0|\.length > 0 \?/.test(texte);
    for (const m of texte.matchAll(appel)) {
      total++;
      if (!jugeUnVide) continue;
      const avant = texte.slice(0, m.index);
      const ouvrante = m.index + m[0].length - 1;
      const apres = texte.slice(ouvrante + bloc(texte, ouvrante).length);
      const variable = /const (\w+)\s*(?::[^=]+)?=\s*$/.exec(avant);
      const destructuree = /const \{([^}]*)\}\s*=\s*$/.exec(avant);
      const suite = /^\s*(?:\?)?\.(\w+)/.exec(apres);
      if (suite) {
        if (!LIT_L_ECHEC.includes(suite[1])) tues.add(`${nom} › ${m[1]}`);
      } else if (variable) {
        const usages = [...apres.matchAll(new RegExp(`(?<![.\\w])${variable[1]}\\b(?!\\s*:)(?:\\??\\.(\\w+))?`, 'g'))];
        if (!usages.some((u) => u[1] === undefined || LIT_L_ECHEC.includes(u[1]))) tues.add(`${nom} › ${variable[1]}`);
      } else if (destructuree) {
        if (new RegExp(`\\b(${LIT_L_ECHEC.join('|')})\\b`).test(destructuree[1])) continue;
        tues.add(`${nom} › ${/\bdata: (\w+)/.exec(destructuree[1])?.[1] ?? m[1]}`);
      }
    }
  }
  return { total, tues: [...tues] };
}

describe('P269.12 — une lecture en échec n’est pas un état vide', () => {
  it('le relevé reconnaît une lecture tue, et les façons de lire son échec', () => {
    const crochets = crochetsDeLecture([
      'export function useBaux(id: number) {\n  return useApiQuery<Baux>(["baux", id], `/api/baux`);\n}',
      'export function useBauxActifs() {\n  return useBaux(1);\n}',
      'export function useTitre() {\n  return useMemo(() => 1, []);\n}',
    ]);
    expect([...crochets].sort()).toEqual(['useApiQuery', 'useBaux', 'useBauxActifs', 'useInfiniteQuery', 'useQuery']);
    const pose = 'export function useBauxPoses() {\n  const liste = useQuery<A, B>({ queryKey: [1] });\n  return liste;\n}';
    expect(crochetsDeLecture([pose]).has('useBauxPoses')).toBe(true);

    const tues = (corps: string) => releverLesLectures(`export function Ecran() {\n${corps}\n}`, crochets).tues;
    const VIDE = '  return lignes.length === 0 ? <p>Aucun</p> : null;';
    expect(tues(`  const q = useBaux(3);\n  const lignes = q.data?.data ?? [];\n${VIDE}`)).toEqual(['Ecran › q']);
    expect(tues(`  const lignes = useBauxActifs().data ?? [];\n${VIDE}`)).toEqual(['Ecran › useBauxActifs']);
    expect(tues(`  const { data: lus, isLoading } = useQuery<A, B>({ queryKey: [1] });\n${VIDE}`)).toEqual(['Ecran › lus']);
    expect(tues('  const q = useBaux(3);\n  return <EmptyState title={q.isLoading} />;')).toEqual(['Ecran › q']);

    expect(tues(`  const q = useBaux(3);\n  if (q.isError) return null;\n${VIDE}`)).toEqual([]);
    expect(tues(`  const q = useBaux(3);\n  if (lectureManquante(q)) return <EchecDeLecture lectures={[q]} />;\n${VIDE}`)).toEqual([]);
    expect(tues(`  const { data, isError } = useBaux(3);\n${VIDE}`)).toEqual([]);
    // Sans état vide dans la fonction, le relevé ne juge pas.
    expect(tues('  const q = useBaux(3);\n  return <p>{q.data?.titre}</p>;')).toEqual([]);
    // Deux composants nomment `q` : l'échec lu par le premier ne couvre pas le second.
    const deux = `function A() {\n  const q = useBaux(1);\n  if (q.isError) return null;\n${VIDE}\n}\nfunction B() {\n  const q = useBaux(2);\n${VIDE}\n}`;
    expect(releverLesLectures(deux, crochets).tues).toEqual(['B › q']);
  });

  it('aucune lecture de src/ ne se tait à côté d’un état vide', () => {
    const fichiers = fichiersSource(SRC).map((f) => ({
      relatif: path.relative(SRC, f).split(path.sep).join('/').replace(/^components\//, ''),
      source: sansCommentaires(fs.readFileSync(f, 'utf8')),
    }));
    const crochets = crochetsDeLecture(fichiers.map((f) => f.source));
    const releves = fichiers.filter((f) => f.relatif.endsWith('.tsx')).map((f) => ({ ...f, ...releverLesLectures(f.source, crochets) }));

    // Non-vacuité : 673 lectures relevées le 2026-12-23.
    expect(releves.reduce((n, r) => n + r.total, 0)).toBeGreaterThan(500);

    const tues = releves.flatMap((r) => r.tues.map((t) => `${r.relatif} › ${t}`));
    const connues = [...SANS_DANGER.flatMap(([, lectures]) => lectures), ...Object.keys(OUVERTES)];
    expect(
      tues.filter((cle) => !connues.includes(cle)),
      'lecture dont l’échec est tu à côté d’un état vide : le dire (<EchecDeLecture lectures={[…]} />), ou motiver dans SANS_DANGER',
    ).toEqual([]);
    expect(connues.filter((cle) => !tues.includes(cle)), 'exception qui ne sert plus : la retirer').toEqual([]);
    expect(new Set(connues).size, 'une lecture est rangée deux fois').toBe(connues.length);
    expect(Object.keys(OUVERTES).length, 'OUVERTES ne peut que baisser : ajuster OUVERTES_AU_PLUS à la baisse').toBe(OUVERTES_AU_PLUS);
  });
});
