'use client';

import { useEffect, useRef, useState, type PointerEvent as EvenementPointeur } from 'react';
import { Check, ChevronUp, ClipboardPaste, Copy, Eye, GripVertical, Minus, RotateCcw, Sparkles, Wand2 } from 'lucide-react';

import { profil } from '@/lib/clavier';
import { cn } from '@/lib/utils';

import { niveauWcag } from './couleur';
import {
  controlesDeLisibilite,
  cssAExporter,
  feuilleDeLaPalette,
  genererDepuisUneCouleur,
  type Graines,
  lireUnePaletteCollee,
  PALETTES,
  paletteParId,
} from './palettes';
import { EditeurDeGraines } from './EditeurDeGraines';
import { type LibellesDuLabo, traducteur } from './libelles';
import { appliquerFeuille, type Choix, ecrireEtat, type EtatDuLabo, ID_FEUILLE, lireEtat, stockageDuNavigateur } from './stockage';

/**
 * TCK-3094 — le panneau du labo de palettes. Rendu dans le navigateur seul (`LaboDePalettes`).
 *
 * Son chrome est VOLONTAIREMENT hors charte : un verre sombre neutre (zinc), qui ne lit aucun jeton.
 * Il pilote les jetons de tout le site ; s'il les lisait, une palette personnelle ratée le rendrait
 * illisible au moment précis où l'on en a besoin pour la corriger.
 */

const MARGE = 12;

function grainesDuChoix(choix: Choix, perso: Graines): Graines {
  if (choix === 'perso') return perso;
  return paletteParId(choix)?.graines ?? perso;
}

function borner(x: number, y: number, largeur: number, hauteur: number) {
  const maxX = Math.max(MARGE, window.innerWidth - largeur - MARGE);
  const maxY = Math.max(MARGE, window.innerHeight - hauteur - MARGE);
  return { x: Math.min(Math.max(MARGE, x), maxX), y: Math.min(Math.max(MARGE, y), maxY) };
}

/** Les quatre couleurs qui disent une palette d'un coup d'œil. */
function Pastilles({ graines, taille = 'md' }: { readonly graines: Graines; readonly taille?: 'sm' | 'md' }) {
  const cote = taille === 'sm' ? 'size-4' : 'size-5';
  return (
    <span className="flex -space-x-1.5" aria-hidden>
      {[graines.primaire, graines.accent, graines.encre, graines.fond].map((c, i) => (
        <span key={i} className={cn(cote, 'rounded-full ring-2 ring-zinc-950')} style={{ background: c }} />
      ))}
    </span>
  );
}

/** Une miniature d'écran : fond, carte bordée, deux lignes d'encre, bouton primaire, puce d'accent. */
function Vignette({ graines }: { readonly graines: Graines }) {
  return (
    <span className="relative block h-16 overflow-hidden rounded-lg ring-1 ring-white/10" style={{ background: graines.fond }} aria-hidden>
      <span
        className="absolute inset-y-2 left-2 flex w-[62%] flex-col gap-1 rounded-md border p-1.5"
        style={{ background: graines.surface, borderColor: graines.bordure }}
      >
        <span className="h-1 w-4/5 rounded-full" style={{ background: graines.encre }} />
        <span className="h-1 w-1/2 rounded-full opacity-35" style={{ background: graines.encre }} />
        <span className="mt-auto h-2.5 w-9 rounded-full" style={{ background: graines.primaire }} />
      </span>
      <span className="absolute top-2 right-2 h-2 w-5 rounded-full" style={{ background: graines.accent }} />
      <span className="absolute right-2 bottom-2 size-5 rounded-full shadow-sm" style={{ background: graines.primaire }} />
    </span>
  );
}

const STYLE_NIVEAU = {
  AAA: 'bg-emerald-400/15 text-emerald-300',
  AA: 'bg-emerald-400/15 text-emerald-300',
  'AA-grand': 'bg-amber-400/15 text-amber-300',
  echec: 'bg-rose-500/15 text-rose-300',
} as const;

const CLE_NIVEAU = { AAA: 'aaa', AA: 'aa', 'AA-grand': 'aaGrand', echec: 'echec' } as const;

export function PanneauDuLabo({ libelles }: { readonly libelles: LibellesDuLabo }) {
  const t = traducteur(libelles);
  const [etat, setEtat] = useState<EtatDuLabo>(() => lireEtat(stockageDuNavigateur()));
  const [original, setOriginal] = useState(false);
  const [collage, setCollage] = useState<{ ouvert: boolean; texte: string; erreur: boolean }>({ ouvert: false, texte: '', erreur: false });
  const [copie, setCopie] = useState<'css' | 'json' | null>(null);
  const racine = useRef<HTMLDivElement>(null);
  const glisse = useRef<{ dx: number; dy: number; x0: number; y0: number; bouge: boolean } | null>(null);
  const vientDeGlisser = useRef(false);

  const { choix, perso, replie, position } = etat;
  const graines = grainesDuChoix(choix, perso);
  const feuille = choix === 'lin' ? null : feuilleDeLaPalette(graines);
  const paletteActive = choix === 'perso' ? null : paletteParId(choix);
  const nomActif = paletteActive?.nom ?? t('maPalette');

  // La feuille suit le choix — et se mémorise pour le script du `<head>`, qui la repose avant peinture.
  useEffect(() => {
    appliquerFeuille(feuille);
  }, [feuille]);

  useEffect(() => {
    ecrireEtat(stockageDuNavigateur(), etat);
  }, [etat]);

  // « Voir l'original » : la feuille est neutralisée, pas retirée, le temps de l'appui.
  useEffect(() => {
    const style = document.getElementById(ID_FEUILLE);
    if (!style) return;
    if (original) style.setAttribute('media', 'not all');
    else style.removeAttribute('media');
  }, [original, feuille]);

  // Le composant reste dans la fenêtre : au redimensionnement de la fenêtre ET du panneau (déplier).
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
      if (cible instanceof Element && cible.closest('input, textarea, [contenteditable="true"]')) return;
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

  const choisir = (c: Choix) => setEtat((s) => ({ ...s, choix: c }));
  const changerPerso = (g: Graines) => setEtat((s) => ({ ...s, choix: 'perso', perso: g }));

  async function copier(quoi: 'css' | 'json') {
    const texte = quoi === 'css' ? cssAExporter(graines) : JSON.stringify(graines, null, 2);
    try {
      await navigator.clipboard.writeText(texte);
      setCopie(quoi);
      window.setTimeout(() => setCopie((c) => (c === quoi ? null : c)), 1600);
    } catch {
      // Presse-papiers refusé (contexte non sécurisé) : rien à signaler de plus utile que l'absence du « Copié ».
    }
  }

  function appliquerCollage() {
    const lue = lireUnePaletteCollee(collage.texte, perso);
    if (!lue) {
      setCollage((c) => ({ ...c, erreur: true }));
      return;
    }
    changerPerso(lue);
    setCollage({ ouvert: false, texte: '', erreur: false });
  }

  const placement = position ? { left: position.x, top: position.y } : undefined;
  // Par défaut, centré en bas : le coin bas-gauche est celui de l'indicateur de `next dev`, le bas-droit celui de
  // la messagerie. Au-dessus des barres d'onglets : celle du site public relève `--floating-dock-base` sur `:root` ;
  // celle de `/app` ne relève le dock que DANS sa coque, que le labo (monté à la racine) n'hérite pas.
  const classePlacement = position
    ? ''
    : 'left-1/2 -translate-x-1/2 bottom-[var(--floating-dock-base)] max-md:[:root:has([data-barre-onglets])_&]:bottom-[calc(var(--barre-onglets-hauteur)+1rem)]';

  // UNE racine pour les deux états : le bornage l'observe, et la pastille dépliée en panneau reste dans la fenêtre.
  return (
    <div ref={racine} className={cn('fixed z-[100]', classePlacement)} style={placement}>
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
          className="group flex h-11 cursor-grab touch-none items-center select-none gap-2.5 rounded-full bg-zinc-950/90 py-1.5 pr-3 pl-2 text-zinc-100 shadow-[0_12px_32px_-8px_rgb(0_0_0/0.55)] ring-1 ring-white/10 backdrop-blur-xl transition-transform active:cursor-grabbing active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:outline-none motion-reduce:transition-none"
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
            'flex w-[min(22.5rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-2xl bg-zinc-950/92 text-zinc-100 shadow-[0_24px_64px_-12px_rgb(0_0_0/0.6)] ring-1 ring-white/10 backdrop-blur-xl',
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
            className="flex cursor-grab touch-none items-center gap-2 border-b border-white/8 px-3 py-2.5 select-none active:cursor-grabbing"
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
              disabled={choix === 'lin'}
              aria-label={t('original')}
              title={t('original')}
              aria-pressed={original}
              className="grid size-8 place-items-center rounded-lg text-zinc-400 transition-colors hover:bg-white/8 hover:text-zinc-100 focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:outline-none disabled:opacity-30"
            >
              <Eye className="size-4" aria-hidden />
            </button>
            <button
              type="button"
              data-sans-glisse=""
              onClick={() => setEtat((s) => ({ ...s, replie: true }))}
              aria-label={t('reduire')}
              title={t('reduire')}
              className="grid size-8 place-items-center rounded-lg text-zinc-400 transition-colors hover:bg-white/8 hover:text-zinc-100 focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:outline-none"
            >
              <Minus className="size-4" aria-hidden />
            </button>
          </div>

          <div className="flex-1 space-y-5 overflow-y-auto overscroll-contain px-3 pt-3 pb-4">
            {/* Les palettes */}
            <section aria-labelledby="labo-palettes">
              <h2 id="labo-palettes" className="mb-2 px-0.5 text-[0.6875rem] font-semibold tracking-[0.08em] text-zinc-400 uppercase">
                {t('palettes')}
              </h2>
              <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-labelledby="labo-palettes">
                {PALETTES.map((p) => {
                  const actif = choix === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      role="radio"
                      aria-checked={actif}
                      onClick={() => choisir(p.id)}
                      className={cn(
                        'group relative flex flex-col gap-2 rounded-xl p-1.5 text-left transition-all focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:outline-none',
                        actif ? 'bg-white/10 ring-1 ring-white/35' : 'bg-white/[0.03] ring-1 ring-white/8 hover:bg-white/[0.07] hover:ring-white/15',
                      )}
                    >
                      <Vignette graines={p.graines} />
                      <span className="flex items-center justify-between gap-1 px-1 pb-0.5">
                        <span className="min-w-0">
                          <span className="block truncate text-[0.8125rem] font-semibold">{p.nom}</span>
                          <span className="block truncate text-[0.6875rem] text-zinc-400">{t(`descriptions.${p.id}`)}</span>
                        </span>
                        {actif && (
                          <span className="grid size-5 shrink-0 place-items-center rounded-full bg-white text-zinc-950">
                            <Check className="size-3" strokeWidth={3} aria-hidden />
                          </span>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Ma palette */}
            <section aria-labelledby="labo-perso" className="rounded-xl bg-white/[0.03] p-2.5 ring-1 ring-white/8">
              <div className="mb-2.5 flex items-center gap-2">
                <button
                  type="button"
                  role="radio"
                  aria-checked={choix === 'perso'}
                  onClick={() => choisir('perso')}
                  className={cn(
                    'flex min-w-0 flex-1 items-center gap-2.5 rounded-lg text-left focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:outline-none',
                  )}
                >
                  <span
                    className={cn(
                      'grid size-5 shrink-0 place-items-center rounded-full ring-1 transition-colors',
                      choix === 'perso' ? 'bg-white text-zinc-950 ring-white' : 'ring-white/25',
                    )}
                  >
                    {choix === 'perso' && <Check className="size-3" strokeWidth={3} aria-hidden />}
                  </span>
                  <span className="min-w-0">
                    <span id="labo-perso" className="block text-[0.8125rem] font-semibold">
                      {t('maPalette')}
                    </span>
                    <span className="block truncate text-[0.6875rem] text-zinc-400">{t('persoDescription')}</span>
                  </span>
                </button>
                <Pastilles graines={perso} />
              </div>

              <EditeurDeGraines graines={perso} surChangement={changerPerso} t={t} />

              <div className="mt-2.5 grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => changerPerso(genererDepuisUneCouleur(perso.primaire))}
                  className="flex items-center justify-center gap-1.5 rounded-lg bg-white/8 px-2 py-1.5 text-[0.75rem] font-medium transition-colors hover:bg-white/14 focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:outline-none"
                >
                  <Wand2 className="size-3.5" aria-hidden />
                  {t('generer')}
                </button>
                <button
                  type="button"
                  onClick={() => changerPerso({ ...graines })}
                  disabled={choix === 'perso'}
                  className="flex items-center justify-center gap-1.5 rounded-lg bg-white/8 px-2 py-1.5 text-[0.75rem] font-medium transition-colors hover:bg-white/14 focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:outline-none disabled:opacity-35"
                >
                  <Copy className="size-3.5" aria-hidden />
                  {t('partirDe')}
                </button>
                <button
                  type="button"
                  onClick={() => setCollage((c) => ({ ...c, ouvert: !c.ouvert, erreur: false }))}
                  aria-expanded={collage.ouvert}
                  className="col-span-2 flex items-center justify-center gap-1.5 rounded-lg bg-white/8 px-2 py-1.5 text-[0.75rem] font-medium transition-colors hover:bg-white/14 focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:outline-none"
                >
                  <ClipboardPaste className="size-3.5" aria-hidden />
                  {t('coller')}
                </button>
              </div>

              {collage.ouvert && (
                <div className="mt-2 space-y-1.5">
                  <label htmlFor="labo-collage" className="block text-[0.6875rem] leading-snug text-zinc-400">
                    {t('collerAide')}
                  </label>
                  <textarea
                    {...profil('texte-long')}
                    id="labo-collage"
                    rows={3}
                    value={collage.texte}
                    onChange={(e) => setCollage({ ouvert: true, texte: e.target.value, erreur: false })}
                    className="w-full resize-none rounded-lg bg-black/40 px-2.5 py-2 font-mono text-[0.75rem] text-zinc-100 ring-1 ring-white/10 placeholder:text-zinc-500 focus:ring-white/40 focus:outline-none"
                    placeholder={t('collerExemple')}
                    aria-invalid={collage.erreur}
                    aria-describedby="labo-collage-erreur"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <span id="labo-collage-erreur" className="text-[0.6875rem] text-rose-300" role="status">
                      {collage.erreur ? t('collerErreur') : ''}
                    </span>
                    <button
                      type="button"
                      onClick={appliquerCollage}
                      className="rounded-lg bg-white px-3 py-1.5 text-[0.75rem] font-semibold text-zinc-950 transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:outline-none"
                    >
                      {t('collerAppliquer')}
                    </button>
                  </div>
                </div>
              )}
            </section>

            {/* Lisibilité */}
            <section aria-labelledby="labo-lisibilite">
              <h2 id="labo-lisibilite" className="mb-2 px-0.5 text-[0.6875rem] font-semibold tracking-[0.08em] text-zinc-400 uppercase">
                {t('lisibilite', { nom: nomActif })}
              </h2>
              <ul className="divide-y divide-white/6 overflow-hidden rounded-xl bg-white/[0.03] ring-1 ring-white/8">
                {controlesDeLisibilite(graines).map((c) => {
                  const niveau = niveauWcag(c.ratio);
                  return (
                    <li key={c.cle} className="flex items-center gap-2.5 px-2.5 py-2">
                      <span
                        className="grid h-6 w-8 shrink-0 place-items-center rounded-md text-[0.6875rem] font-bold ring-1 ring-white/10"
                        style={{ background: c.fond, color: c.encre }}
                        aria-hidden
                      >
                        {t('echantillon')}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-[0.75rem] text-zinc-300">{t(`controles.${c.cle}`)}</span>
                      <span className="font-mono text-[0.75rem] text-zinc-200 tabular-nums">{c.ratio.toFixed(2)}</span>
                      <span className={cn('w-16 rounded-full px-1.5 py-0.5 text-center text-[0.625rem] font-semibold', STYLE_NIVEAU[niveau])}>
                        {t(`niveaux.${CLE_NIVEAU[niveau]}`)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          </div>

          {/* Pied : export et retour à la charte */}
          <div className="flex items-center gap-1.5 border-t border-white/8 bg-black/20 px-3 py-2.5">
            <button
              type="button"
              onClick={() => void copier('css')}
              className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[0.75rem] font-medium text-zinc-300 transition-colors hover:bg-white/8 hover:text-zinc-100 focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:outline-none"
            >
              {copie === 'css' ? <Check className="size-3.5 text-emerald-300" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
              {copie === 'css' ? t('copie') : t('copierCss')}
            </button>
            <button
              type="button"
              onClick={() => void copier('json')}
              className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[0.75rem] font-medium text-zinc-300 transition-colors hover:bg-white/8 hover:text-zinc-100 focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:outline-none"
            >
              {copie === 'json' ? <Check className="size-3.5 text-emerald-300" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
              {copie === 'json' ? t('copie') : t('copierJson')}
            </button>
            <button
              type="button"
              onClick={() => choisir('lin')}
              disabled={choix === 'lin'}
              title={t('raccourci')}
              className="ml-auto flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[0.75rem] font-medium text-zinc-300 transition-colors hover:bg-white/8 hover:text-zinc-100 focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:outline-none disabled:opacity-35"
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
