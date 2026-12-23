'use client';

import { useEffect, useRef, useState, type PointerEvent as EvenementPointeur } from 'react';
import { Check, ChevronUp, Copy, Eye, GripVertical, Link2, Minus, RotateCcw, Sparkles } from 'lucide-react';

import { cn } from '@/lib/utils';

import { FOCUS } from './controles';
import { releverLeDocument, RELEVE_VIDE } from './jetons-de-base';
import { type LibellesDuLabo, traducteur, type Traduire } from './libelles';
import { OngletCouleurs, Pastilles } from './OngletCouleurs';
import { OngletForme } from './OngletForme';
import { OngletThemes } from './OngletThemes';
import { OngletTypographie } from './OngletTypographie';
import { paletteParId } from './palettes';
import {
  cssDesReglagesAExporter,
  feuilleDesReglages,
  grainesDesCouleurs,
  memesReglages,
  REGLAGES_CHARTE,
  type Reglages,
  THEMES,
  urlDesPolicesDesReglages,
} from './reglages';
import {
  appliquerFeuille,
  appliquerPolices,
  decoderLesReglages,
  ecrireEtat,
  encoderLesReglages,
  type EtatDuLabo,
  ID_FEUILLE,
  lireEtat,
  type Onglet,
  PARAMETRE_DE_PARTAGE,
  stockageDuNavigateur,
} from './stockage';
import { POLICES, urlDesApercus } from './typographie';

/**
 * TCK-3094, TCK-3095 — le panneau du LABO DU DESIGN SYSTEM. Rendu dans le navigateur seul (`LaboDePalettes`).
 *
 * Son chrome est VOLONTAIREMENT hors charte : un verre sombre neutre (zinc), dans la police du poste, qui ne lit
 * aucun jeton de couleur — et la feuille du labo lui redéclare les jetons de forme de la charte (ADR-0146 § 7) : il
 * pilote le design system de tout le site, il ne doit pas bouger sous le curseur qui le règle.
 */

const MARGE = 12;
const ID_APERCUS = 'labo-de-palettes-apercus';
const POLICE_DU_CHROME = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';
const ONGLETS: readonly Onglet[] = ['themes', 'couleurs', 'typographie', 'forme'];

function borner(x: number, y: number, largeur: number, hauteur: number) {
  const maxX = Math.max(MARGE, window.innerWidth - largeur - MARGE);
  const maxY = Math.max(MARGE, window.innerHeight - hauteur - MARGE);
  return { x: Math.min(Math.max(MARGE, x), maxX), y: Math.min(Math.max(MARGE, y), maxY) };
}

/** L'état de départ : le stockage, sauf si l'URL porte un lien partagé — il l'emporte, et ouvre le panneau. */
function etatDeDepart(): EtatDuLabo {
  const etat = lireEtat(stockageDuNavigateur());
  const code = new URLSearchParams(window.location.search).get(PARAMETRE_DE_PARTAGE);
  const partages = code ? decoderLesReglages(code) : null;
  return partages ? { ...etat, reglages: partages, theme: null, replie: false } : etat;
}

/** Le nom de ce qui est appliqué : un thème s'il est intact, sinon « Sur mesure ». */
function nomDesReglages(r: Reglages, t: Traduire): string {
  return THEMES.find((th) => memesReglages(r, th.reglages))?.nom ?? t('surMesure');
}

export function PanneauDuLabo({ libelles }: { readonly libelles: LibellesDuLabo }) {
  const t = traducteur(libelles);
  const [etat, setEtat] = useState<EtatDuLabo>(etatDeDepart);
  // Le design system tel que chargé, relevé une fois (la feuille du labo exclue) : ses jetons sont tous dans
  // `globals.css`, servi par le layout racine — ils ne changent pas en cours de navigation.
  const [releve] = useState(() => (typeof document === 'undefined' ? RELEVE_VIDE : releverLeDocument(document, [ID_FEUILLE])));
  const [original, setOriginal] = useState(false);
  const [copie, setCopie] = useState<'css' | 'json' | 'lien' | null>(null);
  const racine = useRef<HTMLDivElement>(null);
  const glisse = useRef<{ dx: number; dy: number; x0: number; y0: number; bouge: boolean } | null>(null);
  const vientDeGlisser = useRef(false);

  const { reglages, replie, position, onglet } = etat;
  const graines = grainesDesCouleurs(reglages.couleurs);
  const feuille = feuilleDesReglages(reglages, releve) || null;
  const polices = urlDesPolicesDesReglages(reglages);
  const aLaCharte = memesReglages(reglages, REGLAGES_CHARTE);
  const nomActif = nomDesReglages(reglages, t);
  const nomDesCouleurs =
    reglages.couleurs.choix === 'perso' ? t('maPalette') : (paletteParId(reglages.couleurs.choix)?.nom ?? t('maPalette'));
  const echantillon = t('echantillon');

  // Les polices AVANT la feuille : celle-ci nomme des familles que le lien déclare.
  useEffect(() => {
    appliquerPolices(polices);
  }, [polices]);

  useEffect(() => {
    appliquerFeuille(feuille);
  }, [feuille]);

  useEffect(() => {
    ecrireEtat(stockageDuNavigateur(), etat);
  }, [etat]);

  // Un lien partagé est lu une fois (`etatDeDepart`) : on l'efface de l'adresse, pour qu'un rechargement ne
  // l'applique pas de nouveau par-dessus ce qu'on aura changé depuis.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has(PARAMETRE_DE_PARTAGE)) return;
    url.searchParams.delete(PARAMETRE_DE_PARTAGE);
    window.history.replaceState(window.history.state, '', url);
  }, []);

  // Les aperçus du catalogue de polices : chaque nom écrit dans sa police, chargé à la première ouverture.
  useEffect(() => {
    if (replie || document.getElementById(ID_APERCUS)) return;
    const lien = document.createElement('link');
    lien.id = ID_APERCUS;
    lien.rel = 'stylesheet';
    lien.href = urlDesApercus([...new Set(POLICES.map((p) => p.nom).join('') + echantillon)].join(''));
    document.head.appendChild(lien);
  }, [replie, echantillon]);

  // « Voir l'original » : la feuille est neutralisée, pas retirée, le temps de l'appui.
  useEffect(() => {
    const style = document.getElementById(ID_FEUILLE);
    if (!style) return;
    if (original) style.setAttribute('media', 'not all');
    else style.removeAttribute('media');
  }, [original, feuille]);

  // Le composant reste dans la fenêtre : au redimensionnement de la fenêtre ET du panneau (déplier, changer d'onglet).
  useEffect(() => {
    const element = racine.current;
    if (!element) return;
    const rebornner = () => {
      const r = element.getBoundingClientRect();
      setEtat((e) => {
        if (!e.position) return e;
        const p = borner(e.position.x, e.position.y, r.width, r.height);
        return p.x === e.position.x && p.y === e.position.y ? e : { ...e, position: p };
      });
    };
    const observateur = new ResizeObserver(rebornner);
    observateur.observe(element);
    window.addEventListener('resize', rebornner);
    return () => {
      observateur.disconnect();
      window.removeEventListener('resize', rebornner);
    };
  }, []);

  // Alt + P réduit ou déplie, sauf pendant une saisie.
  useEffect(() => {
    const surTouche = (e: KeyboardEvent) => {
      if (!e.altKey || e.code !== 'KeyP') return;
      const cible = e.target;
      if (cible instanceof Element && cible.closest('input:not([type="range"]), textarea, [contenteditable="true"]')) return;
      e.preventDefault();
      setEtat((s) => ({ ...s, replie: !s.replie }));
    };
    window.addEventListener('keydown', surTouche);
    return () => window.removeEventListener('keydown', surTouche);
  }, []);

  function debutGlisse(e: EvenementPointeur<HTMLElement>) {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('[data-sans-glisse]')) return;
    const r = racine.current?.getBoundingClientRect();
    if (!r) return;
    glisse.current = { dx: e.clientX - r.left, dy: e.clientY - r.top, x0: e.clientX, y0: e.clientY, bouge: false };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Pointeur déjà relâché (ou synthétique) : le glisser marche sans capture, tant que le pointeur reste dessus.
    }
  }

  function pendantGlisse(e: EvenementPointeur<HTMLElement>) {
    const g = glisse.current;
    const r = racine.current?.getBoundingClientRect();
    if (!g || !r) return;
    if (!g.bouge && Math.hypot(e.clientX - g.x0, e.clientY - g.y0) < 4) return;
    g.bouge = true;
    const p = borner(e.clientX - g.dx, e.clientY - g.dy, r.width, r.height);
    setEtat((s) => ({ ...s, position: p }));
  }

  function finGlisse() {
    vientDeGlisser.current = glisse.current?.bouge ?? false;
    glisse.current = null;
  }

  const changer = (f: (r: Reglages) => Reglages) => setEtat((s) => ({ ...s, reglages: f(s.reglages) }));

  async function copier(quoi: 'css' | 'json' | 'lien') {
    let texte: string;
    if (quoi === 'css') texte = cssDesReglagesAExporter(reglages, releve);
    else if (quoi === 'json') texte = JSON.stringify(reglages, null, 2);
    else {
      const url = new URL(window.location.href);
      url.searchParams.set(PARAMETRE_DE_PARTAGE, encoderLesReglages(reglages));
      texte = url.toString();
    }
    try {
      await navigator.clipboard.writeText(texte);
      setCopie(quoi);
      window.setTimeout(() => setCopie((c) => (c === quoi ? null : c)), 1600);
    } catch {
      // Presse-papiers refusé (contexte non sécurisé) : rien à signaler de plus utile que l'absence du « Copié ».
    }
  }

  const placement = position ? { left: position.x, top: position.y, fontFamily: POLICE_DU_CHROME } : { fontFamily: POLICE_DU_CHROME };
  // Par défaut, centré en bas : le coin bas-gauche est celui de l'indicateur de `next dev`, le bas-droit celui de
  // la messagerie. Au-dessus des barres d'onglets : celle du site public relève `--floating-dock-base` sur `:root` ;
  // celle de `/app` ne relève le dock que DANS sa coque, que le labo (monté à la racine) n'hérite pas.
  const classePlacement = position
    ? ''
    : 'left-1/2 -translate-x-1/2 bottom-[var(--floating-dock-base)] max-md:[:root:has([data-barre-onglets])_&]:bottom-[calc(var(--barre-onglets-hauteur)+1rem)]';

  const boutonDuPied = cn(
    'flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[0.75rem] font-medium text-zinc-300 transition-colors hover:bg-white/8 hover:text-zinc-100 disabled:opacity-35',
    FOCUS,
  );
  const iconeCopie = (quoi: 'css' | 'json' | 'lien', Icone: typeof Copy) =>
    copie === quoi ? <Check className="size-3.5 text-emerald-300" aria-hidden /> : <Icone className="size-3.5" aria-hidden />;

  // UNE racine pour les deux états : le bornage l'observe, et la pastille dépliée en panneau reste dans la fenêtre.
  return (
    <div ref={racine} className={cn('fixed z-[100] antialiased', classePlacement)} style={placement}>
      {replie ? (
        <button
          type="button"
          onPointerDown={debutGlisse}
          onPointerMove={pendantGlisse}
          onPointerUp={finGlisse}
          onPointerCancel={finGlisse}
          onClick={() => {
            if (vientDeGlisser.current) {
              vientDeGlisser.current = false;
              return;
            }
            setEtat((s) => ({ ...s, replie: false }));
          }}
          aria-label={t('ouvrir')}
          aria-expanded={false}
          className="group flex h-11 cursor-grab touch-none items-center gap-2.5 rounded-full bg-zinc-950/90 py-1.5 pr-3 pl-2 text-zinc-100 shadow-[0_12px_32px_-8px_rgb(0_0_0/0.55)] ring-1 ring-white/10 backdrop-blur-xl transition-transform select-none focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:outline-none active:scale-[0.97] active:cursor-grabbing motion-reduce:transition-none"
        >
          <span className="flex h-8 items-center rounded-full bg-white/8 px-1.5">
            <Pastilles graines={graines} taille="sm" />
          </span>
          <span className="flex flex-col items-start leading-tight">
            <span className="text-[0.625rem] font-medium tracking-[0.08em] text-zinc-400 uppercase">{t('titreCourt')}</span>
            <span className="text-[0.8125rem] font-semibold">{nomActif}</span>
          </span>
          <ChevronUp className="size-4 text-zinc-400 transition-transform group-hover:-translate-y-0.5" aria-hidden />
        </button>
      ) : (
        <div
          role="dialog"
          aria-modal={false}
          aria-labelledby="labo-de-palettes-titre"
          className={cn(
            'flex w-[min(24rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-2xl bg-zinc-950/92 text-zinc-100 shadow-[0_24px_64px_-12px_rgb(0_0_0/0.6)] ring-1 ring-white/10 backdrop-blur-xl',
            'animate-in fade-in zoom-in-95 duration-200 motion-reduce:animate-none',
            // Placé : la fenêtre entière (le bornage le garde dedans). Par défaut : sous le décalage du bas.
            position ? 'max-h-[calc(100dvh-1.5rem)]' : 'max-h-[calc(100dvh-var(--floating-dock-base)-5rem)]',
          )}
        >
          {/* En-tête : la poignée. Tout l'en-tête se saisit, ses boutons exceptés. */}
          <div
            onPointerDown={debutGlisse}
            onPointerMove={pendantGlisse}
            onPointerUp={finGlisse}
            onPointerCancel={finGlisse}
            className="flex cursor-grab touch-none items-center gap-2 px-3 pt-2.5 pb-2 select-none active:cursor-grabbing"
          >
            <GripVertical className="size-4 shrink-0 text-zinc-500" aria-hidden />
            <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-white/15 to-white/5 ring-1 ring-white/10">
              <Sparkles className="size-3.5 text-zinc-200" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p id="labo-de-palettes-titre" className="truncate text-[0.8125rem] font-semibold tracking-tight">
                {t('titre')}
              </p>
              <p className="truncate text-[0.6875rem] text-zinc-400">{t('sousTitre')}</p>
            </div>
            <span className="rounded-full bg-amber-400/15 px-2 py-0.5 text-[0.625rem] font-semibold tracking-wide text-amber-300 uppercase">
              {t('badge')}
            </span>
            <button
              type="button"
              data-sans-glisse=""
              onPointerDown={() => setOriginal(true)}
              onPointerUp={() => setOriginal(false)}
              onPointerLeave={() => setOriginal(false)}
              onPointerCancel={() => setOriginal(false)}
              onKeyDown={(e) => {
                if (e.key === ' ' || e.key === 'Enter') setOriginal(true);
              }}
              onKeyUp={() => setOriginal(false)}
              disabled={aLaCharte}
              aria-label={t('original')}
              title={t('original')}
              aria-pressed={original}
              className={cn('grid size-8 place-items-center rounded-lg text-zinc-400 transition-colors hover:bg-white/8 hover:text-zinc-100 disabled:opacity-30', FOCUS)}
            >
              <Eye className="size-4" aria-hidden />
            </button>
            <button
              type="button"
              data-sans-glisse=""
              onClick={() => setEtat((s) => ({ ...s, replie: true }))}
              aria-label={t('reduire')}
              title={t('reduire')}
              className={cn('grid size-8 place-items-center rounded-lg text-zinc-400 transition-colors hover:bg-white/8 hover:text-zinc-100', FOCUS)}
            >
              <Minus className="size-4" aria-hidden />
            </button>
          </div>

          {/* Les onglets */}
          <div role="tablist" aria-label={t('titre')} className="mx-3 mb-1 grid grid-cols-4 gap-0.5 rounded-xl bg-white/[0.05] p-0.5 ring-1 ring-white/8">
            {ONGLETS.map((o) => {
              const actif = o === onglet;
              return (
                <button
                  key={o}
                  type="button"
                  role="tab"
                  id={`labo-onglet-${o}`}
                  aria-selected={actif}
                  aria-controls="labo-onglet-contenu"
                  tabIndex={actif ? 0 : -1}
                  onClick={() => setEtat((s) => ({ ...s, onglet: o }))}
                  onKeyDown={(e) => {
                    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
                    const i = (ONGLETS.indexOf(o) + (e.key === 'ArrowRight' ? 1 : ONGLETS.length - 1)) % ONGLETS.length;
                    setEtat((s) => ({ ...s, onglet: ONGLETS[i]! }));
                    document.getElementById(`labo-onglet-${ONGLETS[i]}`)?.focus();
                  }}
                  className={cn(
                    'rounded-[0.625rem] py-1.5 text-[0.75rem] font-medium transition-colors',
                    actif ? 'bg-white text-zinc-950 shadow-[0_1px_2px_rgb(0_0_0/0.4)]' : 'text-zinc-400 hover:text-zinc-100',
                    FOCUS,
                  )}
                >
                  {t(`onglets.${o}`)}
                </button>
              );
            })}
          </div>

          <div
            id="labo-onglet-contenu"
            role="tabpanel"
            aria-labelledby={`labo-onglet-${onglet}`}
            className="flex-1 overflow-y-auto overscroll-contain px-3 pt-2.5 pb-4"
          >
            {onglet === 'themes' && (
              <OngletThemes
                reglages={reglages}
                t={t}
                surTheme={(theme) => setEtat((s) => ({ ...s, reglages: theme.reglages, theme: theme.id }))}
              />
            )}
            {onglet === 'couleurs' && (
              <OngletCouleurs
                reglages={reglages}
                nomActif={nomDesCouleurs}
                t={t}
                surCouleurs={(couleurs) => changer((r) => ({ ...r, couleurs }))}
              />
            )}
            {onglet === 'typographie' && <OngletTypographie reglages={reglages} t={t} surTypo={(typo) => changer((r) => ({ ...r, typo }))} />}
            {onglet === 'forme' && <OngletForme reglages={reglages} t={t} surForme={(forme) => changer((r) => ({ ...r, ...forme }))} />}
          </div>

          {/* Pied : export, partage, retour à la charte */}
          <div className="flex items-center gap-0.5 border-t border-white/8 bg-black/20 px-2 py-2">
            <button type="button" onClick={() => void copier('css')} disabled={aLaCharte} className={boutonDuPied}>
              {iconeCopie('css', Copy)}
              {copie === 'css' ? t('copie') : t('copierCss')}
            </button>
            <button type="button" onClick={() => void copier('json')} className={boutonDuPied}>
              {iconeCopie('json', Copy)}
              {copie === 'json' ? t('copie') : t('copierJson')}
            </button>
            <button type="button" onClick={() => void copier('lien')} disabled={aLaCharte} title={t('lienAide')} className={boutonDuPied}>
              {iconeCopie('lien', Link2)}
              {copie === 'lien' ? t('lienCopie') : t('partager')}
            </button>
            <button
              type="button"
              onClick={() => setEtat((s) => ({ ...s, reglages: REGLAGES_CHARTE, theme: 'takussan' }))}
              disabled={aLaCharte}
              title={t('raccourci')}
              className={cn(boutonDuPied, 'ml-auto')}
            >
              <RotateCcw className="size-3.5" aria-hidden />
              {t('reinitialiser')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
