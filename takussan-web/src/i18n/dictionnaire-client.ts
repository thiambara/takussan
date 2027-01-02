import {
  dictionnaireEnregistre,
  type Messages,
} from './dictionnaire-reference';

const enCours = new Map<string, Promise<Messages>>();

/** Délai avant la seconde et dernière demande d'un dictionnaire dont le script a échoué. */
const REPRISE_MS = 1_000;

function injecter(src: string): Promise<void> {
  return new Promise((resoudre, rejeter) => {
    const script = document.createElement('script');
    script.async = true;
    script.src = src;
    script.onload = () => resoudre();
    script.onerror = () => rejeter(new Error(`Dictionnaire injoignable : ${src}`));
    document.head.append(script);
  });
}

/** Le script que le HTML du serveur annonce déjà (`preinit`) ; `null` s'il n'y en a pas, ou s'il est retombé. */
function attendreCeluiDuDocument(url: string): Promise<void> | null {
  // Document chargé et registre vide : le script annoncé a échoué, son `error` est passé avant nous.
  if (document.readyState === 'complete') return null;
  const annonce = [...document.scripts].find((s) => s.getAttribute('src') === url);
  if (!annonce) return null;
  return new Promise((resoudre, rejeter) => {
    annonce.addEventListener('load', () => resoudre(), { once: true });
    annonce.addEventListener('error', () => rejeter(new Error(`Dictionnaire injoignable : ${url}`)), { once: true });
    // Filet : `load` de la fenêtre attend tous les scripts `async` du document, échoués compris.
    window.addEventListener('load', () => resoudre(), { once: true });
  });
}

async function charger(url: string): Promise<Messages> {
  const lire = () => dictionnaireEnregistre(url);
  await (attendreCeluiDuDocument(url) ?? injecter(url)).catch(() => undefined);
  if (!lire()) {
    await new Promise((r) => setTimeout(r, REPRISE_MS));
    // Un autre `src` : un navigateur ne redemande pas un script qu'il tient pour échoué.
    await injecter(`${url}?reprise=1`);
  }
  const messages = lire();
  if (!messages) throw new Error(`Dictionnaire vide : ${url}`);
  return messages;
}

/**
 * La promesse d'un dictionnaire, stable pour une même URL : `use()` exige la même à chaque rendu.
 * Un échec s'oublie, pour que « Réessayer » d'une frontière d'erreur redemande le fichier.
 */
export function dictionnaireALire(url: string): Promise<Messages> {
  let promesse = enCours.get(url);
  if (!promesse) {
    promesse = charger(url);
    enCours.set(url, promesse);
    promesse.catch(() => enCours.delete(url));
  }
  return promesse;
}
