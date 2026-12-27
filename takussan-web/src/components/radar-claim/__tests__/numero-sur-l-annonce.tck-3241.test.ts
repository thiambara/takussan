import { describe, expect, it } from 'vitest';

import en from '@/messages/en.json';
import fr from '@/messages/fr.json';
import wo from '@/messages/wo.json';

/**
 * TCK-3241 (P265.01) — la publication pose le numéro de l'annonceur en contact du bien, servi à tout visiteur : la page où il
 * confirme ne peut pas dire le contraire. Le numéro ne s'écrit pas dans le TEXTE de l'annonce ; il s'obtient par le bouton de contact.
 */
const NIE = /appara[iî]t pas|pas (affiché|visible|montré|communiqué)|masqué|par Takussan|doesn['’]t appear|not (shown|visible|displayed)|hidden|through Takussan/i;

describe.each([
  ['fr', fr, 'bouton de contact'],
  ['en', en, 'contact button'],
  ['wo', wo, 'bouton de contact'],
] as const)('le numéro de l’annonceur, dit en %s', (_langue, messages, bouton) => {
  it.each([
    ['phoneHint', messages.radarClaim.phoneHint],
    ['avantageNumero', messages.lienPublic.reclamation.avantageNumero],
  ])('%s ne nie pas l’affichage du numéro et dit d’où les visiteurs l’obtiennent', (_cle, texte) => {
    expect(texte).not.toMatch(NIE);
    expect(texte).toContain(bouton);
  });
});
