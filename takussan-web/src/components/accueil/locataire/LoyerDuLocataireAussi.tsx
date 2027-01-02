'use client';

import { carteDuLoyer } from '@/lib/accueil/carte-du-loyer';
import { useResumeDuLoyer } from '@/lib/queries/payments';
import { aujourdHuiADakar } from '@/components/payments/locataire/resume';
import { useAttendreLesLectures, useLecturesDuServeur } from '@/lib/lectures-du-serveur';

import { CarteDuLoyer } from './CarteDuLoyer';

/**
 * P376.02 (TCK-4076) — le loyer dû du compte dont l'espace actif n'est pas celui d'un locataire : sa carte, en tête de
 * l'accueil de son métier, tant qu'il doit quelque chose. À jour, sans échéance ou illisible, l'accueil reste le sien.
 */
export function LoyerDuLocataireAussi() {
  useLecturesDuServeur();
  const resume = useResumeDuLoyer();
  useAttendreLesLectures();
  if (carteDuLoyer(resume.data?.data, aujourdHuiADakar())?.genre !== 'du') return null;
  return <CarteDuLoyer className="max-md:mx-4" />;
}
