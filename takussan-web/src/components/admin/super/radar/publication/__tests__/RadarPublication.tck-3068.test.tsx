import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { GardeDePageDeConsole } from '@/components/admin/super/briques';
import { ficheDeRetour } from '@/components/admin/super/briques/GardeDePageDeConsole';
import { autorisationDepuis, pagesDeLInventaire } from '@/lib/navigation/inventaire-console';
import { PLATFORM_ABILITIES, type PlatformAbilities } from '@/lib/platform-abilities';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { annonceur, prise } from '../../annonceur/__tests__/mocks';
import { gestesMasquesAuTelephone } from '../../__tests__/atteignable-au-telephone'; // TCK-3068
import { RadarPublication } from '../RadarPublication';
import { annonce, apercu, messagePublie, publiee } from './mocks';

/**
 * TCK-3068 (audit 12, chantier F ; maquette `console-f12-publication` a) — « Publier pour lui » : une liste de contrôle
 * par annonce, en ambre et jamais en rouge, chaque point non tenu avec son remède ; « Reste à faire » au récapitulatif ;
 * « Réservé » au `support` et au `viewer` avec le retour à la fiche (le `support` seul : il ouvre la fiche), sans lire
 * l'aperçu.
 */
const chemin = vi.hoisted(() => ({ valeur: '/super-admin/radar/advertisers/7/publish' }));
vi.mock('next/navigation', async () => {
  const { moduleNavigation } = await import('@/test/navigation-url');
  return { ...moduleNavigation, usePathname: () => chemin.valeur };
});

const api = doublerLApi();

const SUPER: PlatformAbilities = { level: 'super_admin', abilities: [...PLATFORM_ABILITIES] };
const SUPPORT: PlatformAbilities = {
  level: 'support',
  abilities: ['platform.console.access', 'platform.radar.operate', 'platform.users.view'],
};
const VIEWER: PlatformAbilities = { level: 'viewer', abilities: ['platform.console.access', 'platform.reports.view'] };

/** L'écran de la maquette : la n° 12 sans photo (la source en montre 5), la n° 13 complète. */
const APERCU = apercu({
  listings: [
    annonce(12, { photos: [], photo_preparation: { status: 'done', total: 5, done: 0 }, blocking: ['radar.publish.no_photo'] }),
    annonce(13, { neighborhood: 'Fann Résidence' }),
  ],
});

function servir(detail = APERCU) {
  chemin.valeur = '/super-admin/radar/advertisers/7/publish';
  api.sur('GET', '/api/admin/radar/advertisers/7/publication-preview', { data: detail });
  api.sur('GET', '/api/admin/radar/advertisers/7', { data: annonceur({ claim: prise({ until: '2099-01-01T00:00:00+00:00' }) }) });
  // La prise tenue se renouvelle en arrière-plan (`usePriseEnCharge`) : elle se sert, elle ne se juge pas ici.
  api.sur('POST', '/api/admin/radar/advertisers/7/claim', { data: prise({ until: '2099-01-01T00:00:00+00:00' }) });
}

/** Une classe de couleur rouge posée sur un élément (pas la variante `aria-invalid:` des boutons, inerte ici). */
const rouges = (racine: HTMLElement) =>
  [racine, ...racine.querySelectorAll<HTMLElement>('*')].flatMap((el) => [...el.classList].filter((c) => /^(text|bg|border)-destructive/.test(c)));

describe('TCK-3068 — la liste de contrôle par annonce (AC4, AC5)', () => {
  it('une annonce sans photo : « Photos : 0 · une au moins » en ambre, ses deux remèdes, rien en rouge ; la complète : ✓ partout', async () => {
    servir();
    rendre(<RadarPublication id={7} />, { gestes: SUPER });

    const aFaire = await screen.findByTestId('radar-publication-carte-12');
    const photos = within(aFaire).getByTestId('radar-publication-point-photos-12');
    expect(photos).toHaveAttribute('data-tenu', 'non');
    expect(photos).toHaveTextContent('Photos : 0 · une au moins');
    expect(photos).toHaveClass('bg-warning/[0.08]');
    expect(within(photos).getByRole('button', { name: 'Récupérer les photos de la source' })).toBeInTheDocument();
    expect(within(photos).getByRole('button', { name: 'Déposer des photos' })).toBeInTheDocument();
    // Des tâches, jamais des erreurs : aucune couleur `destructive` dans la carte.
    expect(rouges(aFaire)).toEqual([]);
    expect(within(aFaire).getByTestId('radar-publication-etat-12')).toHaveTextContent('1 point à faire');
    expect(within(aFaire).getByTestId('radar-publication-point-champs-12')).toHaveAttribute('data-tenu', 'oui');

    const prete = screen.getByTestId('radar-publication-carte-13');
    const points = within(within(prete).getByTestId('radar-publication-controles-13')).getAllByRole('listitem');
    expect(points.map((p) => p.getAttribute('data-tenu'))).toEqual(['oui', 'oui', 'oui']);
    expect(within(prete).getByText('Quartier rattaché (Fann Résidence)')).toBeInTheDocument();
    expect(within(prete).getByText('2 photos, dans l’ordre')).toBeInTheDocument();
    expect(within(prete).getByTestId('radar-publication-etat-13')).toHaveTextContent('Prête');
    // Les gestes de la réserve restent à la complète, une seule fois par carte.
    expect(within(prete).getAllByRole('button', { name: 'Déposer des photos' })).toHaveLength(1);

    expect(within(aFaire).getByRole('checkbox', { name: 'Publier l’annonce n° 12' })).not.toBeChecked();
    expect(within(prete).getByRole('checkbox', { name: 'Publier l’annonce n° 13' })).toBeChecked();
    expect(screen.getByRole('button', { name: 'Publier 1 annonce' })).toBeEnabled();
    expect(screen.getByTestId('radar-publication-pretes')).toHaveTextContent('1 prête sur 2');
  });

  it('« Corriger sur la fiche › » mène à la fiche de l’annonce à compléter, et n’est pas offert à la prête', async () => {
    servir();
    rendre(<RadarPublication id={7} />, { gestes: SUPER });

    const aFaire = await screen.findByTestId('radar-publication-carte-12');
    expect(within(aFaire).getByRole('link', { name: 'Corriger sur la fiche ›' })).toHaveAttribute('href', '/super-admin/radar/12');
    expect(within(screen.getByTestId('radar-publication-carte-13')).queryByRole('link', { name: 'Corriger sur la fiche ›' })).not.toBeInTheDocument();
  });

  it('un quartier non rattaché et des champs manquants se disent en points à faire, avec le code de l’API', async () => {
    servir(apercu({ listings: [annonce(14, { neighborhood_id: null, neighborhood: null, blocking: ['radar.publish.missing_field'] })] }));
    rendre(<RadarPublication id={7} />, { gestes: SUPER });

    const carte = await screen.findByTestId('radar-publication-carte-14');
    expect(within(carte).getByTestId('radar-publication-point-champs-14')).toHaveTextContent(/Champs requis à compléter.*Cette annonce est incomplète/);
    expect(within(carte).getByTestId('radar-publication-point-quartier-14')).toHaveAttribute('data-tenu', 'non');
    expect(within(carte).getByTestId('radar-publication-etat-14')).toHaveTextContent('2 points à faire');
  });
});

describe('TCK-3068 — le récapitulatif : ce qui existe désormais, et ce qui reste à faire', () => {
  it('après la publication de la prête : le compte se voit d’un clic, la n° 12 reste à compléter, le message est à préparer', async () => {
    servir();
    api.sur('POST', '/api/admin/radar/advertisers/7/publish', {
      data: publiee({ properties: [{ id: 502, slug: 'appartement-13', title: 'Appartement 13', radar_listing_id: 13, public_url: 'https://takussan.test/fr/properties/appartement-13' }] }),
    });
    api.sur('GET', '/api/admin/radar/advertisers/7/published-message', { data: messagePublie() });
    const utilisateur = userEvent.setup();
    rendre(<RadarPublication id={7} />, { gestes: SUPER });

    await utilisateur.click(await screen.findByRole('button', { name: 'Publier 1 annonce' }));
    const dialogue = await screen.findByRole('dialog');
    expect(within(dialogue).getByTestId('radar-publication-resume')).toHaveTextContent(/1 compte.*1 espace.*1 bien publié.* · avec 2 photos$/);
    expect(within(dialogue).getByText(/Elle ne se défait pas d’un clic/)).toBeInTheDocument();
    await utilisateur.click(within(dialogue).getByRole('button', { name: 'Publier' }));

    const recap = await screen.findByTestId('radar-publication-recap');
    expect(within(recap).getByRole('link', { name: 'Voir le compte ›' })).toHaveAttribute('href', '/super-admin/users/90');
    const reste = within(recap).getByTestId('radar-publication-reste');
    expect(within(reste).getByRole('heading', { name: 'Reste à faire' })).toBeInTheDocument();
    expect(within(reste).getByText('Appartement 12 (n° 12) n’est pas encore publiée.')).toBeInTheDocument();
    expect(within(reste).getByRole('link', { name: 'Compléter l’annonce n° 12' })).toHaveAttribute('href', '/super-admin/radar/12');
    expect(within(reste).queryByText(/n° 13/)).not.toBeInTheDocument();
    expect(within(reste).getByRole('link', { name: 'Préparer le message' })).toHaveAttribute('href', '#radar-publication-message');
  });
});

describe('TCK-3068 — « Réservé » sans lecture de l’aperçu (AC6)', () => {
  it('support sur /radar/advertisers/4/publish : « Réservé », le retour à la fiche, aucune requête', async () => {
    chemin.valeur = '/super-admin/radar/advertisers/4/publish';
    rendre(<GardeDePageDeConsole><RadarPublication id={4} /></GardeDePageDeConsole>, { gestes: SUPPORT });

    const reservee = screen.getByTestId('page-reservee');
    expect(within(reservee).getByRole('link', { name: 'Retour à la fiche' })).toHaveAttribute('href', '/super-admin/radar/advertisers/4');
    await api.auRepos();
    expect(api.appels()).toEqual([]);
  });

  it('viewer : « Réservé » sans retour à une fiche qu’il ne peut pas ouvrir, aucune requête', async () => {
    chemin.valeur = '/super-admin/radar/advertisers/4/publish';
    rendre(<GardeDePageDeConsole><RadarPublication id={4} /></GardeDePageDeConsole>, { gestes: VIEWER });

    const reservee = screen.getByTestId('page-reservee');
    expect(within(reservee).getByRole('link')).toHaveAttribute('href', '/super-admin');
    await api.auRepos();
    expect(api.appels()).toEqual([]);
  });

  it('le retour à la fiche ne change que la page « Publier pour lui » : toute autre page réservée garde l’accueil', () => {
    for (const abilities of [SUPPORT, VIEWER]) {
      const peut = autorisationDepuis((geste) => (geste ? abilities.abilities.includes(geste) : abilities.level === 'super_admin'));
      const avecRetour = pagesDeLInventaire()
        .filter((page) => !peut(page.geste))
        .filter((page) => ficheDeRetour(page.motif.replace(/\[[^\]]+\]/g, '4'), page, peut) !== null)
        .map((page) => page.motif);
      expect(avecRetour).toEqual(abilities === SUPPORT ? ['/super-admin/radar/advertisers/[id]/publish'] : []);
    }
  });
});

// TCK-3068 — la publication du téléphone (maquette `PublicationTelephone`) se recompose sans retirer un geste du bureau.
describe('Téléphone — chaque geste du bureau reste atteignable sous `md`', () => {
  it('« Publier 1 annonce » en barre basse pleine largeur, cocher, remèdes, prise en charge : aucun geste masqué à 390 px', async () => {
    servir();
    rendre(<RadarPublication id={7} />, { gestes: SUPER });
    const page = await screen.findByTestId('radar-publication');
    const publier = screen.getByRole('button', { name: 'Publier 1 annonce' });
    expect(publier).toHaveClass('max-md:w-full');
    expect(page.querySelectorAll('button, a[href], input').length).toBeGreaterThan(3);
    expect(gestesMasquesAuTelephone(document.body)).toEqual([]);
    await api.auRepos();
  });
});
