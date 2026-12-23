import type { ReactNode } from 'react';

import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

/**
 * Les tons SÉMANTIQUES, et il n'y en a que six.
 *
 * Le ton dit ce que le statut VEUT DIRE, jamais la couleur qu'il porte : c'est ce qui permettra à
 * TCK-358 de changer la palette sans rouvrir un seul écran. Un appelant qui aurait besoin d'un
 * septième ton a probablement besoin d'une colonne, pas d'une couleur de plus.
 *
 * TCK-2687 — le sixième, `primary`, vient des maquettes retenues de `/app` (ADR-0106) : « Nouvelle »,
 * « Aujourd'hui » — ce qui DEMANDE l'attention sans rien signaler d'anormal. Ni `attention` (un
 * risque), ni `info` (un état en cours) ne le disent.
 */
type StatusTone = 'neutral' | 'success' | 'attention' | 'danger' | 'info' | 'primary';

interface StatusBadgeProps {
  /** Libellé affiché. Déjà traduit — cf. le docblock d'`EmptyState`. */
  readonly label: ReactNode;
  readonly tone?: StatusTone;
  /** Icône lucide en `size-3`, posée avant le libellé. */
  readonly icon?: ReactNode;
  readonly className?: string;
  readonly 'data-testid'?: string;
}

/**
 * Les classes de chaque ton — la table de référence, et **le seul endroit du dépôt où la couleur
 * d'un statut de la CONSOLE est décidée**.
 *
 * ⚠ **Cette ligne disait « le seul endroit du dépôt où la couleur d'un statut est décidée », sans
 * réserve, et c'était faux** (TCK-472). Relevé du 2026-08-30, pris par une commande qui cherche
 * les DÉFINITIONS et non les importateurs — un homonyme local n'importe rien, il est invisible à
 * un relevé qui part des imports, et c'est ainsi que trois doublons ont vécu :
 *
 * ```
 * grep -rnE '^[[:space:]]*(export[[:space:]]+)?(async[[:space:]]+)?(function|const)[[:space:]]+\
 * [A-Za-z]*StatusBadge\b' src --include='*.tsx' --include='*.ts'
 * ```
 *
 * *Une affirmation fausse en tête du fichier canonique est ce qui a permis aux doublons de vivre :
 * on ne va pas chercher un second décideur quand le premier jure qu'il est seul.* La réserve
 * « de la CONSOLE » n'est donc pas une atténuation de style — c'est ce qui reste vrai après
 * mesure, et `scripts/check-status-badge-unique.mjs` la tient.
 *
 * **Ce qui n'est PAS gardé, nommément** (AC4 de TCK-472, remesuré par TCK-484) : **TROIS**
 * fichiers décident encore une couleur depuis une table à eux, sous un autre vocabulaire que
 * `StatusBadge` — `inventory/labels.ts` (types et états d'élément), `maintenance/labels.ts` (onze
 * statuts) et `calendar/event-colors.ts` (types d'événement). Le contrôle C de la garde les tient
 * par un cliquet à DEUX sens (aucun de plus, et aucun de moins) : ils ne peuvent ni se multiplier
 * ni disparaître en silence.
 *
 * ✅ **Ils étaient CINQ, et le compte a baissé pour la première fois — TCK-484.**
 * `calendar/CalendarPage.tsx` recopiait `event-colors.ts` (et la copie avait divergé : sa légende
 * peignait la visite de la couleur d'une réservation) ; elle dérive désormais.
 * `maintenance/MaintenancePriorityBadge.tsx` n'était retenu que par une variante `dark:` — laquelle
 * rendait **2,16:1**, crème sur crème ; ses quatre priorités traduisent maintenant vers quatre des
 * cinq tons d'ici. *Un cliquet dont le compte ne baisse jamais n'est pas une dette suivie, c'est
 * une tolérance.*
 *
 * ⚠ **Deux de ces trois familles ont absorbé une partie d'elles-mêmes sans quitter la liste** :
 * `inventory/labels.ts` a rendu ses STATUTS (`INVENTORY_STATUS_TONE` → un ton, plus une classe) et
 * `maintenance/labels.ts` a perdu sa table de PRIORITÉS, morte et contradictoire avec le badge qui
 * la doublait. Le cliquet est par FICHIER : il ne peut pas voir ça, et c'est sa limite — le compte
 * baisse moins vite que la dette.
 *
 * Elles ne citent que des jetons publiés par `globals.css` (`--muted`, `--success`, `--warning`,
 * `--destructive`, `--info`). Aucune couleur Tailwind brute : au 2026-08-26, la
 * console portait huit pastilles faites main en ambre 100, émeraude 100, rouge 100, pierre 200 et
 * vert 50 — cinq familles pour quatre statuts.
 *
 * ⚠ Ces cinq classes étaient écrites ici EN TANT QUE CLASSES jusqu'au 2026-08-27, et c'est ce qui
 * a empêché ce fichier d'entrer dans le périmètre de `scripts/check-super-admin-tokens.mjs` : la
 * garde n'exclut pas les commentaires, délibérément, parce qu'un docblock qui montre une classe
 * brute est précisément la documentation périmée d'où le motif repousse. *Le récit d'une migration
 * s'écrit en toutes lettres ; sinon c'est un presse-papier.*
 *
 * `attention` empruntait `--primary` (terracotta) faute d'un jeton d'avertissement ; TCK-358 a
 * posé `--warning` dans `globals.css` et le ton l'a repris, d'une ligne, comme annoncé ici. Le
 * détour valait mieux que la couleur en dur : il s'est refermé sans rouvrir un seul écran.
 *
 * ⚠ **`success` empruntait `--accent` — l'accent de MARQUE — jusqu'au 2026-08-29, et le même
 * récit vaut mot pour mot** (TCK-450). Deux défauts, pas un, et le second ne se voit qu'en
 * mesurant :
 *
 *  · **Sémantique.** `--accent` (sage) est documenté par `docs/design-guidelines.md` comme
 *    l'accent des badges *featured*. Un ton nommé `success` rendu avec lui fait porter la même
 *    teinte à « mis en avant » (site public) et à « approuvé » (console) — et retire au produit
 *    le moyen de dire « ça a marché ». `--success` existe depuis TCK-381 exactement pour ça.
 *  · **Contraste.** `text-accent` sur `bg-accent/15` échouait AA (4,5:1, texte normal — la
 *    pastille porte du `text-xs`) sur **toutes** les surfaces réelles des deux thèmes : de 4,52:1
 *    sur `--card` en clair à 3,05:1 sur une ligne de `DataTable` sélectionnée en sombre.
 *
 * ⚠⚠ **L'aplat est à 10 %, pas à 15 %, et l'écart n'est pas cosmétique.** TCK-450 prescrivait
 * `bg-success/15`; mesuré sur les SEPT surfaces réelles (cf.
 * `__tests__/StatusBadge.contraste-tck-450.test.tsx`), `/15` tombe à **4,29:1 en clair** sur la
 * ligne sélectionnée de `kyc-queue.tsx` et `admin/super/moderation.tsx`, qui posent `bg-muted`
 * PLEIN — une surface que le ticket n'avait pas relevée. `/10` tient partout (pire cas 4,60:1),
 * et c'est aussi l'alpha que le docblock de `--success` avait mesuré dans `globals.css` : *« #3f6b45
 * sur success/10 aplati sur Lin → 5,13:1 ← le cas réel de la pastille »*. Sur un aplat de la
 * couleur du texte, **moins d'opacité = plus de contraste** : l'intuition inverse est le piège.
 *
 * ⚠ **`info` empruntait `--secondary` — le beige de chrome — jusqu'au 2026-08-30, et c'est le
 * même récit une troisième fois** (TCK-472). `--info` (#3f5a6b) existe depuis TCK-381, posé par
 * `globals.css` pour « une pastille *en cours* » ; le ton qui porte ce nom ne s'en servait pas.
 * Le défaut ne se voyait pas tant que `info` restait rare — il est devenu visible en absorbant
 * `PropertyList`, où `rented` et `sold` rendaient `bg-info/10 text-info`. Les faire passer sur
 * `bg-secondary` (#f3ead8) les aurait rendus indiscernables de `neutral` (`--muted`, #f1ece0) :
 * **deux jetons distants de trois points sur chaque canal.** Un ton de statut qu'on ne peut pas
 * distinguer du ton « rien à signaler » ne dit plus rien.
 *
 * `bg-info/10 text-info` mesure 5,36:1 au pire cas en clair et 4,90:1 en sombre sur les sept
 * surfaces réelles, contre 14,67:1 / 12,53:1 pour le beige plein — la substitution DESCEND le
 * ratio et reste au-dessus d'AA. Écrit ici parce que le chiffre qui baisse est celui qu'on doit
 * pouvoir défendre.
 *
 * ⚠⚠ **`danger` A ÉTÉ SOUS AA sur les sept surfaces, et il ne l'est plus — TCK-480.** Ce
 * paragraphe portait le relevé suivant, qu'on garde parce que c'est sa CONCLUSION qui instruit :
 * `bg-destructive/10 text-destructive` mesurait **3,41 à 3,99:1** en clair, la cause était le
 * jeton (`#e7000b`, relevé au moteur de rendu), et *aucun alpha d'aplat ne rattrape une encre
 * trop claire* — **« cela ne se corrige pas ici »**. C'était juste : le correctif est descendu
 * dans `globals.css`, pas dans cette table, et cette table n'a pas changé d'un caractère.
 *
 * Remesuré le 2026-08-30 sur les sept surfaces, après le nouveau jeton :
 * **4,93 à 5,77:1 en clair, 4,55 à 5,51:1 en sombre.**
 *
 * ⚠ Et le sombre était fautif LUI AUSSI, ce que ni TCK-472 ni le ticket du jeton n'avaient vu :
 * il passait sur `--card` et `--background`, échouait à 4,10:1 sur les lignes `bg-muted` de
 * `kyc-queue.tsx` et `moderation.tsx`. *Une surface qu'on n'a pas listée est une mesure qu'on
 * n'a pas faite* — les sept surfaces de `StatusBadge.contraste-tck-450.test.tsx` sont la liste,
 * et c'est elle qui a rattrapé le jeu de valeurs intermédiaire.
 * `scripts/check-destructive-contrast.mjs` tient le jeton et le plafond de ses aplats (/10).
 */
const TONE_CLASSES: Record<StatusTone, string> = {
  neutral: 'bg-muted text-muted-foreground',
  success: 'bg-success/10 text-success',
  attention: 'bg-warning/12 text-warning',
  danger: 'bg-destructive/10 text-destructive',
  info: 'bg-info/10 text-info',
  // TCK-2687 — le beige de chrome et l'encre profonde : 6,72:1 en clair, 5,09:1 en sombre, sur
  // toute surface (l'aplat est opaque, la surface ne compte pas).
  primary: 'bg-secondary text-primary-deep',
};

/**
 * TCK-2687 (ADR-0106) — CE QUI CHANGE SOUS LA PORTÉE `/app`, et seulement là : le site public et
 * `/super-admin` gardent la table ci-dessus au pixel (AC6). Une variante `portee-app:` et non un
 * jeton : aucun appelant ne repeint une pastille (relevé du 2026-11-11 : les `className` passés
 * règlent marges, retour à la ligne et taille de texte, jamais la couleur) — et la classe reste
 * LITTÉRALE, lisible par `check-destructive-contrast.mjs` et par le test de contraste.
 *
 *  · `neutral` — l'encre douce de TCK-2685 (opaque) au lieu de l'encre discrète : la maquette
 *    écrit l'encre principale à 75 %, une encre à alpha que `encre-sans-alpha` refuse.
 *  · `success` — l'aplat le plus fort qui tient 4,5:1 sur les sept surfaces, dans les deux thèmes :
 *    `/11` (pire cas : `--muted` plein en clair, 4,54:1). `/12` y rend 4,49:1, et la maquette écrit `/15`.
 *  · `attention` — encre PRINCIPALE sur un aplat ocre plus fort, comme la maquette : 11,3:1 au pire
 *    en clair, 8,5:1 en sombre. L'ocre en encre ne tenait que 4,52:1.
 *  · `danger` ne change pas : la maquette écrit `/12`, que le plafond de
 *    `check-destructive-contrast.mjs` refuse (thème sombre, `--muted` : 4,37:1).
 *  · `info` ne change pas : la maquette écrit l'accent de MARQUE, réservé aux badges *featured*.
 *
 * Les chiffres sont recalculés par `__tests__/StatusBadge.portee-app-tck-2687.test.tsx`.
 */
const TONE_CLASSES_APP: Partial<Record<StatusTone, string>> = {
  neutral: 'portee-app:text-encre-douce',
  success: 'portee-app:bg-success/11',
  attention: 'portee-app:bg-warning/20 portee-app:text-foreground',
};

/**
 * L'UNIQUE pastille de statut de la console, bâtie sur `<Badge>`.
 *
 * Elle ne connaît AUCUN statut métier : c'est l'appelant qui fait correspondre son vocabulaire
 * (`pending`, `flagged`, `available`, …) à un ton. Le contraire aurait fait de ce fichier une
 * table de tous les statuts du produit — et le premier statut ajouté ailleurs y aurait manqué en
 * silence.
 *
 * ⚠ **La contrepartie de ce choix est un homonyme.** Chaque vocabulaire métier a besoin d'un
 * traducteur `statut → ton`, et trois d'entre eux se sont appelés `StatusBadge` sans être
 * celui-ci. Dans un fichier qui définit son propre `StatusBadge`, `<StatusBadge …>` résout vers le
 * local ; ni le typage ni le lint ne le signalent. La forme JUSTE est celle de
 * `kyc/kyc-components.tsx` : garder le nom, importer celui-ci sous alias, ne traduire que le
 * SENS. `scripts/check-status-badge-unique.mjs` refuse toute autre forme.
 */
/**
 * Clôture du 2026-12-04 (ADR-0142, amendement) — les tons des maquettes de la console (`Pastille` de `f10-pieces`,
 * `f11-pieces`, `f12-pieces`) : aplat `foreground/7` pour le neutre (son encre reste `encre-douce`, opaque —
 * TCK-658), `success/12`, `warning/12` et encre `warning` (5,03:1 sur `background`), `primary/12` ; pastille ronde
 * (`rounded-full`) sans marge verticale (sa hauteur est fixe). Variantes `portee-console:`, déclarées APRÈS
 * `portee-app:` dans `globals.css` : à spécificité égale, elles l'emportent ; `/app` ne les voit pas.
 */
const TONE_CLASSES_CONSOLE: Partial<Record<StatusTone, string>> = {
  neutral: 'portee-console:bg-foreground/7',
  success: 'portee-console:bg-success/12',
  attention: 'portee-console:bg-warning/12 portee-console:text-warning',
  primary: 'portee-console:bg-primary/12',
};

export function StatusBadge({
  label,
  tone = 'neutral',
  icon,
  className,
  'data-testid': dataTestId,
}: StatusBadgeProps) {
  return (
    <Badge
      variant="outline"
      data-tone={tone}
      data-testid={dataTestId}
      // TCK-2687 — 24 px sous la portée `/app` (`h-6`, 21,6 au bureau), 22 ailleurs (`h-auto` :
      // 16 de texte, `py-0.5`, le bord transparent).
      // ADR-0142 (amendement du 2026-12-03) — hauteur, texte et bord par les jetons du bloc
      // `portee-de-la-console` : hors portée `h-auto`, `text-xs` et le bord de 1 px de `Badge` ; sous
      // `/app`, `h-6` ; sous la console, 22 px, 12 px, sans bord (sa maquette) — ronds d'étape compris.
      className={cn(
        'h-pastille-statut gap-1 border-(length:--epaisseur-pastille-statut) border-transparent py-0.5 text-pastille-statut',
        'portee-console:rounded-full portee-console:py-0',
        TONE_CLASSES[tone],
        TONE_CLASSES_APP[tone],
        TONE_CLASSES_CONSOLE[tone],
        className,
      )}
    >
      {icon}
      {label}
    </Badge>
  );
}

export type { StatusBadgeProps, StatusTone };
