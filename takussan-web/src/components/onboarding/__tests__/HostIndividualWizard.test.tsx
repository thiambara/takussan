import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';

import frMessages from '@/messages/fr.json';

/**
 * TCK-496 — l'assistant hôte compte TROIS étapes.
 *
 * L'étape « mode de paiement » demandait par quel opérateur être payé à
 * quelqu'un qui n'avait pas encore d'annonce, et la réponse n'était lue par
 * rien : le service back reporte lui-même la configuration réelle au premier
 * encaissement. *Ce qui est demandé doit servir à ce qu'on est en train de
 * faire.*
 *
 * ⚠ Le point qui n'est PAS évident et que ce fichier garde : un brouillon
 * enregistré sous l'ancien parcours porte un index d'étape qui n'existe plus.
 * Un assistant qui s'ouvrirait sur `steps[3]` d'un tableau qui en compte trois
 * rendrait un écran blanc, à quelqu'un qui reprend son inscription.
 */

const phoneSendOtpAction = vi.fn();
const phoneVerifyOtpAction = vi.fn();
const hostIndividualOnboardAction = vi.fn();

vi.mock('@/app/actions/security', () => ({
  phoneSendOtpAction: (...args: unknown[]) => phoneSendOtpAction(...args),
  phoneVerifyOtpAction: (...args: unknown[]) => phoneVerifyOtpAction(...args),
}));

vi.mock('@/app/actions/onboarding', () => ({
  hostIndividualOnboardAction: (...args: unknown[]) => hostIndividualOnboardAction(...args),
}));

const refreshUser = vi.fn();
const UTILISATEUR_VERIFIE = {
  first_name: 'Awa',
  last_name: 'Diop',
  phone: '+221770000000' as string | null,
  phone_verified_at: new Date().toISOString() as string | null,
};
let utilisateur = UTILISATEUR_VERIFIE;
vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({
    user: utilisateur,
    token: 'token',
    isLoading: false,
    setUser: vi.fn(),
    refreshUser,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
  }),
}));

let localisation: { city: string; currency: string; country_calling_code?: string } = {
  city: 'Dakar',
  currency: 'XOF',
};
vi.mock('@/components/providers/UserLocationProvider', () => ({
  useUserLocation: () => ({ location: localisation, loading: false }),
}));

const routerPush = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: routerPush, prefetch: vi.fn() }),
}));

/**
 * Le brouillon serveur est piloté par test : c'est LUI le sujet de l'AC4.
 * `{ ok: true, ecrit: false }` est ce que `flush()` rend au repos (TCK-475).
 */
let brouillon: { step: number; data: Record<string, unknown> } | null = null;
// TCK-566 — espions stables : le brouillon fantôme hérité doit être SUPPRIMÉ
// (et non réécrit) à la réouverture.
const sauverBrouillon = vi.fn();
// P237.04 — `clear()` rend son sort (`true` : effacé).
const effacerBrouillon = vi.fn().mockResolvedValue(true);
vi.mock('@/hooks/useWizardDraft', () => ({
  useWizardDraft: () => ({
    draft: brouillon,
    isLoading: false,
    save: sauverBrouillon,
    flush: vi.fn().mockResolvedValue({ ok: true, ecrit: false }),
    clear: effacerBrouillon,
  }),
}));

const toastAdd = vi.fn();
vi.mock('@/components/ui/toast', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/components/ui/toast')>();
  return { ...actual, useToast: () => ({ add: toastAdd }) };
});

import { HostIndividualWizard } from '../HostIndividualWizard';

function withIntl(node: React.ReactNode) {
  return (
    <NextIntlClientProvider locale="fr" messages={frMessages}>
      {node}
    </NextIntlClientProvider>
  );
}

const RAIL = frMessages.onboarding.host.steps;

describe('<HostIndividualWizard> — trois étapes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    brouillon = null;
    utilisateur = UTILISATEUR_VERIFIE;
    localisation = { city: 'Dakar', currency: 'XOF' };
    hostIndividualOnboardAction.mockResolvedValue({
      ok: true,
      data: { active_profile_id: 'agency_admin:5' },
    });
  });

  it('le rail affiche les trois étapes, et aucune ne parle de paiement', () => {
    // AC1 — le rail reflète la longueur du parcours : une étape retirée s'y voit.
    render(withIntl(<HostIndividualWizard />));

    // `getAllByText` : le titre de l'étape COURANTE apparaît deux fois — dans le
    // rail et en tête du corps d'étape (TCK-499). C'est voulu, pas un doublon.
    expect(screen.getAllByText(RAIL.intent.title).length).toBeGreaterThan(0);
    expect(screen.getByText(RAIL.identity.title)).toBeInTheDocument();
    expect(screen.getByText(RAIL.recap.title)).toBeInTheDocument();
    expect(screen.queryByText(/mode de paiement/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Orange Money/i)).not.toBeInTheDocument();
  });

  it('un parcours complet sans nommer d’opérateur crée l’espace', async () => {
    // AC2 — et la charge utile ne porte PLUS `payment_setting` : l'assistant
    // n'invente pas une préférence par défaut pour combler le champ retiré.
    render(withIntl(<HostIndividualWizard />));

    fireEvent.click(screen.getByRole('button', { name: /Suivant/i })); // intent → identité
    fireEvent.click(screen.getByRole('button', { name: /Suivant/i })); // identité → récap

    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /Terminer|Publier|Créer/i }));

    await waitFor(() => {
      expect(hostIndividualOnboardAction).toHaveBeenCalledTimes(1);
    });
    const envoye = hostIndividualOnboardAction.mock.calls[0][0];
    expect(envoye).not.toHaveProperty('payment_setting');
    expect(envoye.cgu_accepted).toBe(true);
  });

  it('TCK-2372 (P249.03) — l’étape identité ne demande plus le type de bien principal, et rien ne l’envoie', async () => {
    // Rien ne lit ce choix depuis TCK-966 (P47.07) : l'API l'acceptait puis le jetait.
    render(withIntl(<HostIndividualWizard />));

    fireEvent.click(screen.getByRole('button', { name: /Suivant/i })); // intent → identité
    expect(screen.queryByText('Type de bien principal')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Suivant/i })); // identité → récap
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /Terminer|Publier|Créer/i }));

    await waitFor(() => expect(hostIndividualOnboardAction).toHaveBeenCalledTimes(1));
    expect(hostIndividualOnboardAction.mock.calls[0][0]).not.toHaveProperty('preferences');
  });

  it('TCK-625 — « Particulier » mène au premier bien, et le message ne promet aucun brouillon', async () => {
    render(withIntl(<HostIndividualWizard />));
    fireEvent.click(screen.getByRole('button', { name: /Suivant/i }));
    fireEvent.click(screen.getByRole('button', { name: /Suivant/i }));
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /Terminer|Publier|Créer/i }));

    await waitFor(() => expect(routerPush).toHaveBeenCalledWith('/app/properties/new'));
    // TCK-2615 — l'arrivée est marquée : la coque n'ouvrira aucune fenêtre de bienvenue.
    expect(sessionStorage.getItem('takussan:arrivee-de-parcours')).toContain('"assistant"');
    const [toast] = toastAdd.mock.calls.at(-1)!;
    expect(toast.description).not.toMatch(/brouillon/i);
  });

  it('TCK-625 — « Professionnel » n’est plus sans effet : il mène à la demande d’agence', async () => {
    render(withIntl(<HostIndividualWizard />));
    fireEvent.click(screen.getByRole('radio', { name: new RegExp(RAIL.intent.options.professional.title.replace(/[()]/g, '.')) }));
    fireEvent.click(screen.getByRole('button', { name: /Suivant/i }));
    fireEvent.click(screen.getByRole('button', { name: /Suivant/i }));
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /Terminer|Publier|Créer/i }));

    await waitFor(() => expect(routerPush).toHaveBeenCalledWith('/app/settings/agency/upgrade'));
  });

  it('le récapitulatif ne mentionne plus un fournisseur qui n’a pas été choisi', () => {
    render(withIntl(<HostIndividualWizard />));
    fireEvent.click(screen.getByRole('button', { name: /Suivant/i }));
    fireEvent.click(screen.getByRole('button', { name: /Suivant/i }));

    expect(screen.getByText(RAIL.recap.rows.spaceName)).toBeInTheDocument();
    expect(screen.queryByText(/wave/i)).not.toBeInTheDocument();
  });

  it('TCK-2616 — la devise se lit « F CFA », à l’étape de l’espace comme au récapitulatif', () => {
    // Le code `XOF` reste la valeur envoyée à l'API (`agency.currency`) ; il ne s'affiche plus.
    const { container } = render(withIntl(<HostIndividualWizard />));
    fireEvent.click(screen.getByRole('button', { name: /Suivant/i }));
    expect(screen.getAllByText(RAIL.identity.currencies.XOF).length).toBeGreaterThan(0);
    expect(container.textContent).not.toMatch(/XOF/);

    fireEvent.click(screen.getByRole('button', { name: /Suivant/i }));
    expect(screen.getByText(RAIL.recap.rows.currency)).toBeInTheDocument();
    expect(screen.getByText(RAIL.identity.currencies.XOF)).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/XOF/);
  });

  it('TCK-2616 (vérification) — la liste ouverte des devises se lit en toutes lettres, sans aucun code', async () => {
    // Le test précédent ne lit que la valeur affichée : la liste n'était jamais ouverte, et des
    // options rendues par leur code (« XOF », « EUR ») restaient vertes (ablation de la vérification).
    render(withIntl(<HostIndividualWizard />));
    fireEvent.click(screen.getByRole('button', { name: /Suivant/i }));
    fireEvent.click(screen.getByRole('combobox', { name: RAIL.identity.fields.currency }));
    const options = (await screen.findAllByRole('option')).map((o) => o.textContent?.trim());
    expect(options).toEqual(['XOF', 'XAF', 'EUR', 'USD'].map((c) => RAIL.identity.currencies[c as keyof typeof RAIL.identity.currencies]));
    expect(options.join(' ')).not.toMatch(/\b(?:XOF|XAF|EUR|USD)\b/);
  });

  it('un brouillon enregistré à l’ancienne étape 3 reprend sans casse', async () => {
    // AC4 — l'index 3 (le récapitulatif d'AVANT) n'existe plus. Le brouillon
    // doit atterrir sur une étape VALIDE, et les réponses déjà données doivent
    // survivre : c'est quelqu'un qui reprend son inscription, pas qui la
    // recommence.
    brouillon = {
      step: 3,
      data: {
        intent: 'individual',
        agency: { name: 'Espace de Awa Diop', primary_city: 'Thiès', currency: 'XOF' },
        phone_otp: { phone: '+221770000001', code: '', verified: true },
        preferences: { primary_property_type: 'house' },
        // La clé de l'ancien parcours est encore là, et elle est simplement ignorée.
        payment_setting: { preferred_provider: 'wave' },
        cgu_accepted: false,
      },
    };

    render(withIntl(<HostIndividualWizard />));

    // On atterrit sur la dernière étape existante — le récapitulatif —, pas sur
    // un écran vide.
    await waitFor(() => {
      expect(screen.getByText(RAIL.recap.rows.spaceName)).toBeInTheDocument();
    });
    // Et les réponses données avant le changement de parcours sont là.
    expect(screen.getByText('Thiès')).toBeInTheDocument();
    // TCK-566 — le récapitulatif lit le numéro par groupes (`+221 77 000 00 01`) ;
    // la valeur enregistrée, elle, reste en E.164 compact. P340.02 — le numéro vérifié du COMPTE l'emporte sur la saisie.
    expect(screen.getByText('+221 77 000 00 00')).toBeInTheDocument();
  });
});

/**
 * TCK-566 — retour testeur du 2026-09-23 : « L'input du téléphone. »
 *
 * Le champ était amorcé avec la VALEUR `+221` (l'indicatif géo). Le testeur a
 * cliqué en tête du champ et tapé son numéro : `78|+221` à l'écran, puis
 * `780143710+221` au récapitulatif — et c'est cette chaîne-là qui partait au
 * serveur avec la demande de code.
 */
describe('<HostIndividualWizard> — saisie du téléphone (TCK-566)', () => {
  const CHAMPS = frMessages.onboarding.host.steps.identity;

  beforeEach(() => {
    vi.clearAllMocks();
    brouillon = null;
    utilisateur = { first_name: 'Fa', last_name: 'Diop', phone: null, phone_verified_at: null };
    localisation = { city: 'Dakar', currency: 'XOF', country_calling_code: '+221' };
    phoneSendOtpAction.mockResolvedValue({ ok: true, data: { sent: true } });
  });

  // TCK-1362 (P84.03) — le code est HACHÉ et à usage unique côté API ; le brouillon serveur, gardé
  // jusqu'à 90 jours, n'en garde pas la copie en clair une fois le numéro vérifié.
  it('le code vérifié ne reste pas dans le brouillon serveur', async () => {
    phoneVerifyOtpAction.mockResolvedValue({ ok: true, data: {} });
    const user = userEvent.setup();
    render(withIntl(<HostIndividualWizard />));
    await user.click(screen.getByRole('button', { name: /Suivant/i })); // intent → identité

    await user.type(screen.getByLabelText(CHAMPS.fields.phone), '780143710', {
      initialSelectionStart: 0,
      initialSelectionEnd: 0,
    });
    await user.click(screen.getByRole('button', { name: CHAMPS.otp.sendCta }));
    await user.type(await screen.findByLabelText(CHAMPS.fields.otpCode), '123456');
    await user.click(screen.getByRole('button', { name: CHAMPS.otp.verifyCta }));

    await waitFor(() => expect(phoneVerifyOtpAction).toHaveBeenCalledWith('123456'));
    await waitFor(() => {
      const dernier = sauverBrouillon.mock.calls.at(-1) as [number, Record<string, { verified?: boolean }>];
      expect(dernier[1].phone_otp?.verified).toBe(true);
    });
    expect(JSON.stringify(sauverBrouillon.mock.calls.at(-1))).not.toContain('123456');
  });

  it('un curseur posé en tête du champ n’envoie pas « 780143710+221 » au serveur', async () => {
    const user = userEvent.setup();
    render(withIntl(<HostIndividualWizard />));
    await user.click(screen.getByRole('button', { name: /Suivant/i })); // intent → identité

    const champ = screen.getByLabelText(CHAMPS.fields.phone);
    // Le geste du testeur : curseur en position 0, puis la frappe.
    await user.type(champ, '780143710', { initialSelectionStart: 0, initialSelectionEnd: 0 });

    expect(champ).toHaveValue('780143710');
    await user.click(screen.getByRole('button', { name: CHAMPS.otp.sendCta }));

    await waitFor(() => expect(phoneSendOtpAction).toHaveBeenCalledTimes(1));
    expect(phoneSendOtpAction).toHaveBeenCalledWith('+221780143710');
  });

  it('un numéro incomplet ne part pas : le bouton d’envoi reste inactif', async () => {
    const user = userEvent.setup();
    render(withIntl(<HostIndividualWizard />));
    await user.click(screen.getByRole('button', { name: /Suivant/i }));

    await user.type(screen.getByLabelText(CHAMPS.fields.phone), '78');
    expect(screen.getByRole('button', { name: CHAMPS.otp.sendCta })).toBeDisabled();
  });

  it('le récapitulatif remet dans l’ordre un numéro enregistré sous la forme corrompue', async () => {
    // Le compte du testeur porte déjà la chaîne fautive, vérifiée : elle est
    // relue telle quelle à l'ouverture de l'assistant.
    utilisateur = {
      first_name: 'Fa',
      last_name: 'Diop',
      phone: '780143710+221',
      phone_verified_at: new Date().toISOString(),
    };
    const user = userEvent.setup();
    render(withIntl(<HostIndividualWizard />));
    await user.click(screen.getByRole('button', { name: /Suivant/i }));
    await user.click(screen.getByRole('button', { name: /Suivant/i }));

    expect(screen.getByText('+221 78 014 37 10')).toBeInTheDocument();
    expect(screen.queryByText('780143710+221')).not.toBeInTheDocument();
  });

  // Relevé par le vérificateur : l'ANCIEN autosave écrivait l'état vierge dès
  // l'ouverture, téléphone amorcé à `+221` pour un compte sans numéro (et le
  // serveur rend `''` en `null`). Le nouvel état vierge porte `''` : réinjecté
  // brut, ce `+221` rendait le brouillon différent du vierge, donc jamais
  // supprimé — il restait jusqu'à la purge à 90 jours.
  it('le brouillon fantôme hérité (téléphone « +221 » seul) est supprimé à la réouverture', async () => {
    brouillon = {
      step: 0,
      data: {
        intent: 'individual',
        agency: { name: 'Espace de Fa Diop', primary_city: 'Dakar', currency: 'XOF' },
        phone_otp: { phone: '+221', code: null, verified: false },
        preferences: { primary_property_type: 'apartment' },
        cgu_accepted: false,
      },
    };
    render(withIntl(<HostIndividualWizard />));

    await waitFor(() => expect(effacerBrouillon).toHaveBeenCalledTimes(1));
    expect(sauverBrouillon).not.toHaveBeenCalled();
  });

  // Relevé par le vérificateur (passe 3, déduit du code, reproduit ici) :
  // l'ancien autosave amorçait le téléphone avec l'indicatif géo DE CE
  // JOUR-LÀ. Rouvert sous un autre indicatif (voyage, VPN, diaspora), le
  // fantôme `+221` passait pour un numéro international : il n'était pas
  // reconnu vierge, restait sur le tableau de bord, et le champ affichait
  // « +221 » comme une saisie.
  it('le fantôme « +221 » est supprimé même quand l’indicatif géo a changé', async () => {
    localisation = { city: 'Dakar', currency: 'XOF', country_calling_code: '+33' };
    brouillon = {
      step: 0,
      data: {
        intent: 'individual',
        agency: { name: 'Espace de Fa Diop', primary_city: 'Dakar', currency: 'XOF' },
        phone_otp: { phone: '+221', code: null, verified: false },
        preferences: { primary_property_type: 'apartment' },
        cgu_accepted: false,
      },
    };
    render(withIntl(<HostIndividualWizard />));

    await waitFor(() => expect(effacerBrouillon).toHaveBeenCalledTimes(1));
    expect(sauverBrouillon).not.toHaveBeenCalled();
  });

  it('un numéro relu d’un brouillon sous la forme corrompue est remis dans l’ordre et part', async () => {
    brouillon = {
      step: 1,
      data: {
        intent: 'individual',
        agency: { name: 'Espace de Fa Diop', primary_city: 'Dakar', currency: 'XOF' },
        phone_otp: { phone: '780143710+221', code: null, verified: false },
        preferences: { primary_property_type: 'apartment' },
        cgu_accepted: false,
      },
    };
    const user = userEvent.setup();
    render(withIntl(<HostIndividualWizard />));

    const champ = await screen.findByLabelText(CHAMPS.fields.phone);
    expect(champ).toHaveValue('780143710');
    const envoyer = screen.getByRole('button', { name: CHAMPS.otp.sendCta });
    expect(envoyer).toBeEnabled();

    await user.click(envoyer);
    await waitFor(() => expect(phoneSendOtpAction).toHaveBeenCalledTimes(1));
    expect(phoneSendOtpAction).toHaveBeenCalledWith('+221780143710');
  });
});

/**
 * P340.02 (TCK-3938) — seul le compte dit si son numéro est vérifié (P305.04, `reprendreLeNumero`). Le brouillon, gardé
 * 90 jours, fermait l'étape à qui l'avait vérifié ailleurs, et l'ouvrait à qui en avait changé.
 */
describe('<HostIndividualWizard> — le numéro d’un brouillon (P340.02)', () => {
  const CHAMPS = frMessages.onboarding.host.steps.identity;
  const DEJA = { ok: false, code: 'phone.already_verified', message: 'Ce numéro est déjà vérifié.' };
  const brouillonAvec = (step: number, phone: string, verified: boolean) => ({
    step,
    data: {
      intent: 'individual',
      agency: { name: 'Espace de Awa', primary_city: 'Thiès', currency: 'XOF' },
      phone_otp: { phone, code: '', verified },
      cgu_accepted: true,
    },
  });

  beforeEach(() => {
    vi.clearAllMocks();
    localisation = { city: 'Dakar', currency: 'XOF', country_calling_code: '+221' };
    phoneSendOtpAction.mockResolvedValue({ ok: true, data: { sent: true } });
  });

  it('compte vérifié, brouillon « non vérifié » : l’étape est franchissable, avec le numéro du compte', async () => {
    utilisateur = UTILISATEUR_VERIFIE;
    brouillon = brouillonAvec(1, '+221770000001', false);
    render(withIntl(<HostIndividualWizard />));

    expect(await screen.findByText(CHAMPS.otp.statusVerified)).toBeInTheDocument();
    expect(screen.getByLabelText(CHAMPS.fields.phone)).toHaveValue('770000000');
    expect(screen.getByRole('button', { name: /Suivant/i })).toBeEnabled();
  });

  it('compte non vérifié, brouillon « vérifié » : la création ne part pas, et l’étape redemande le code', async () => {
    utilisateur = { ...UTILISATEUR_VERIFIE, phone: '+221770000000', phone_verified_at: null };
    brouillon = brouillonAvec(2, '+221782222222', true);
    render(withIntl(<HostIndividualWizard />));

    expect(await screen.findByText(RAIL.recap.warnings.otpRequired)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Terminer|Publier|Créer/i })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: /Précédent/i }));
    expect(screen.getByLabelText(CHAMPS.fields.phone)).toHaveValue('782222222');
    expect(screen.getByRole('button', { name: CHAMPS.otp.sendCta })).toBeEnabled();
  });

  it('un brouillon garde l’indicatif géolocalisé d’un numéro saisi sans lui', async () => {
    utilisateur = { ...UTILISATEUR_VERIFIE, phone: null, phone_verified_at: null };
    localisation = { city: 'Paris', currency: 'EUR', country_calling_code: '+33' };
    brouillon = brouillonAvec(1, '612345678', false);
    render(withIntl(<HostIndividualWizard />));
    fireEvent.click(await screen.findByRole('button', { name: CHAMPS.otp.sendCta }));
    await waitFor(() => expect(phoneSendOtpAction).toHaveBeenCalledWith('+33612345678'));
  });

  it.each(['l’envoi', 'la vérification', 'le code accepté'])('« déjà vérifié », ou le code juste (%s) : l’étape est faite, et le compte relu', async (moment) => {
    utilisateur = { ...UTILISATEUR_VERIFIE, phone_verified_at: null };
    brouillon = brouillonAvec(1, '+221770000000', false);
    if (moment === 'l’envoi') phoneSendOtpAction.mockResolvedValue(DEJA);
    phoneVerifyOtpAction.mockResolvedValue(moment === 'le code accepté' ? { ok: true, data: null } : DEJA);
    const user = userEvent.setup();
    render(withIntl(<HostIndividualWizard />));

    await user.click(await screen.findByRole('button', { name: CHAMPS.otp.sendCta }));
    if (moment !== 'l’envoi') {
      await user.type(await screen.findByLabelText(CHAMPS.fields.otpCode), '123456');
      refreshUser.mockClear();
      await user.click(screen.getByRole('button', { name: CHAMPS.otp.verifyCta }));
    }

    expect(await screen.findByText(CHAMPS.otp.statusVerified)).toBeInTheDocument();
    expect(refreshUser).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /Suivant/i })).toBeEnabled();
    expect(toastAdd).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'error' }));
  });
});

/** P340.03 (TCK-3940) — un code ne vaut que pour le numéro qui l'a reçu. */
describe('<HostIndividualWizard> — le numéro change après l’envoi du code (P340.03)', () => {
  const CHAMPS = frMessages.onboarding.host.steps.identity;
  const REFUS = {
    ok: false,
    status: 422,
    message: 'Ce numéro n’est pas celui de votre compte : renvoyez le code à ce numéro.',
    errors: { 'phone_otp.phone': ['Ce numéro n’est pas celui de votre compte : renvoyez le code à ce numéro.'] },
  };

  beforeEach(() => {
    vi.clearAllMocks();
    brouillon = null;
    localisation = { city: 'Dakar', currency: 'XOF', country_calling_code: '+221' };
    phoneSendOtpAction.mockResolvedValue({ ok: true, data: { sent: true } });
    phoneVerifyOtpAction.mockResolvedValue({ ok: true, data: null });
  });
  afterEach(() => {
    refreshUser.mockReset();
  });

  it('le champ du code et le code saisi disparaissent ; un nouvel envoi part au nouveau numéro', async () => {
    utilisateur = { ...UTILISATEUR_VERIFIE, phone: null, phone_verified_at: null };
    const user = userEvent.setup();
    render(withIntl(<HostIndividualWizard />));
    await user.click(screen.getByRole('button', { name: /Suivant/i }));
    const champ = screen.getByLabelText(CHAMPS.fields.phone);
    await user.type(champ, '770000000');
    await user.click(screen.getByRole('button', { name: CHAMPS.otp.sendCta }));
    await user.type(await screen.findByLabelText(CHAMPS.fields.otpCode), '123456');

    await user.clear(champ);
    await user.type(champ, '782222222');
    expect(screen.queryByLabelText(CHAMPS.fields.otpCode)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: CHAMPS.otp.sendCta }));
    expect(await screen.findByLabelText(CHAMPS.fields.otpCode)).toHaveValue('');
    expect(phoneSendOtpAction.mock.calls).toEqual([['+221770000000'], ['+221782222222']]);
    expect(phoneVerifyOtpAction).not.toHaveBeenCalled();
  });

  it('un numéro changé PENDANT l’envoi n’ouvre pas le champ du code', async () => {
    utilisateur = { ...UTILISATEUR_VERIFIE, phone: null, phone_verified_at: null };
    let repondre: (r: unknown) => void = () => {};
    phoneSendOtpAction.mockReturnValue(new Promise((r) => (repondre = r)));
    const user = userEvent.setup();
    render(withIntl(<HostIndividualWizard />));
    await user.click(screen.getByRole('button', { name: /Suivant/i }));
    const champ = screen.getByLabelText(CHAMPS.fields.phone);
    await user.type(champ, '770000000');
    await user.click(screen.getByRole('button', { name: CHAMPS.otp.sendCta }));
    await user.clear(champ);
    await user.type(champ, '782222222');
    repondre({ ok: true, data: { sent: true } });

    await waitFor(() => expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({ title: CHAMPS.otp.sentTitle })));
    expect(screen.queryByLabelText(CHAMPS.fields.otpCode)).not.toBeInTheDocument();
  });

  it.each([
    ['vérifié', new Date().toISOString()],
    ['non vérifié', null],
  ])('création refusée sur le numéro : l’écran reprend celui du compte, %s', async (_etat, verifieLe) => {
    utilisateur = { ...UTILISATEUR_VERIFIE, phone: '+221782222222' };
    hostIndividualOnboardAction.mockResolvedValue(REFUS);
    // Le compte porte en réalité un autre numéro (changé dans un autre onglet) : la relecture le dit.
    refreshUser.mockImplementation(async () => {
      utilisateur = { ...UTILISATEUR_VERIFIE, phone: '+221770000000', phone_verified_at: verifieLe };
      return 'ouverte';
    });
    const user = userEvent.setup();
    render(withIntl(<HostIndividualWizard />));
    await user.click(screen.getByRole('button', { name: /Suivant/i }));
    await user.click(screen.getByRole('button', { name: /Suivant/i }));
    expect(screen.getByText('+221 78 222 22 22')).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: /Terminer|Publier|Créer/i }));

    expect(await screen.findByText('+221 77 000 00 00')).toBeInTheDocument();
    if (verifieLe) {
      expect(screen.getByText(RAIL.recap.rows.yes)).toBeInTheDocument();
      hostIndividualOnboardAction.mockResolvedValue({ ok: true, data: { active_profile_id: 'agency_admin:5' } });
      await user.click(screen.getByRole('button', { name: /Terminer|Publier|Créer/i }));
      await waitFor(() => expect(hostIndividualOnboardAction).toHaveBeenCalledTimes(2));
      expect(hostIndividualOnboardAction.mock.calls[1][0].phone_otp.phone).toBe('+221770000000');
    } else {
      expect(screen.getByText(RAIL.recap.warnings.otpRequired)).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: /Précédent/i }));
      expect(screen.getByRole('button', { name: CHAMPS.otp.sendCta })).toBeEnabled();
    }
  });
});
