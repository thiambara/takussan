import { origineSite } from '@/lib/alternates';

/**
 * Le contenu de `/llms.txt` — TCK-3021 (ADR-0141 § 4), au format de llmstxt.org : un titre, un
 * résumé en citation, des sections de liens.
 *
 * Aucun moteur ne s'en sert de façon établie ; il coûte une page (ADR-0141). Il est en ANGLAIS, la
 * langue commune des lecteurs visés, et nomme les trois langues du site. Ce n'est pas un texte
 * d'interface : aucun visiteur ne le lit, d'où l'exception TECHNIQUE de `scripts/i18n-exceptions.mjs`.
 *
 * ⚠ **L'indice n'existe pas encore** (TCK-3032 ; les guides sont servis depuis TCK-3029). Ses liens sont
 * déclarés ici, ÉTEINTS ({@link SECTIONS_A_VENIR}) : annoncer une URL qui rend 404 à un robot est
 * pire que ne rien annoncer. `llms-txt.test.ts` rougit le jour où son dossier de route apparaît
 * sans que la ligne ait été allumée.
 */

type Lien = { readonly titre: string; readonly chemin: string; readonly description: string };

export type SectionAVenir = {
  readonly titre: string;
  readonly ticket: string;
  /** Le dossier de route qui la sert, sous `src/app/[locale]/(public)/`. */
  readonly dossier: string;
  readonly disponible: boolean;
  readonly liens: readonly Lien[];
};

const LIENS_DU_SITE: readonly Lien[] = [
  { titre: 'Listings', chemin: '/en/properties', description: 'every published listing, searchable by city, neighbourhood, contract and type' },
  { titre: 'Agencies', chemin: '/en/agencies', description: 'the directory of real estate agencies and their public portfolios' },
  { titre: 'Agents', chemin: '/en/agents', description: 'the directory of agents and owners who publish listings' },
];

export const SECTIONS_A_VENIR: readonly SectionAVenir[] = [
  {
    titre: 'Guides',
    ticket: 'TCK-3029',
    dossier: 'guides',
    disponible: true,
    liens: [{ titre: 'Guides', chemin: '/en/guides', description: 'guides to renting and buying property in Senegal, in French and English, written from Senegalese law and reviewed by a named person' }],
  },
  {
    titre: 'Takussan price index',
    ticket: 'TCK-3032',
    dossier: 'price-index',
    disponible: false,
    liens: [
      { titre: 'Price index', chemin: '/en/price-index', description: 'median ASKING rents and sale prices per m² by city and neighbourhood, monthly, CC BY 4.0' },
      { titre: 'Method', chemin: '/en/price-index/method', description: 'how the index is computed: medians, quartiles, 90-day window, 10 listings per cell' },
    ],
  },
];

export function contenuDeLlmsTxt(): string {
  const origine = origineSite();
  const ligne = ({ titre, chemin, description }: Lien) => `- [${titre}](${origine}${chemin}): ${description}`;
  const section = (titre: string, liens: readonly Lien[]) => [`## ${titre}`, '', ...liens.map(ligne)].join('\n');

  return [
    '# Takussan',
    '',
    '> Takussan is a real estate platform for Senegal: rentals, short stays and sales published by agencies, agents and owners, with prices in XOF.',
    '',
    'Every public page exists in French (/fr), English (/en) and Wolof (/wo). Listings are published on Takussan itself; prices are asking prices, not transaction prices.',
    '',
    section('Site', LIENS_DU_SITE),
    ...SECTIONS_A_VENIR.filter((s) => s.disponible).flatMap((s) => ['', section(s.titre, s.liens)]),
    '',
    section('Optional', [{ titre: 'Sitemap', chemin: '/sitemap.xml', description: 'the index of every indexable page, in the three languages' }]),
    '',
  ].join('\n');
}
