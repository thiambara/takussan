<?php

namespace Tests\Feature\Lecture;

use App\Models\Agency;
use App\Models\AgencyRole;
use App\Models\AgencyUpgradeRequest;
use App\Models\BankStatement;
use App\Models\BankStatementLine;
use App\Models\Booking;
use App\Models\BookingPayment;
use App\Models\CommissionEntry;
use App\Models\Commitment;
use App\Models\Conversation;
use App\Models\Customer;
use App\Models\Document;
use App\Models\DocumentShareLink;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\Capability;
use App\Models\Enums\CollaborationStatus;
use App\Models\Enums\ConversationType;
use App\Models\Enums\DocumentType;
use App\Models\Enums\InventoryStatus;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\MaintenanceStatus;
use App\Models\Enums\OwnerProfileStatus;
use App\Models\Enums\ParticipantRole;
use App\Models\Enums\PropertyStatus;
use App\Models\Enums\PropertyVisibility;
use App\Models\Enums\ServiceProviderBillStatus;
use App\Models\Guarantor;
use App\Models\Inventory;
use App\Models\Invitation;
use App\Models\Invoice;
use App\Models\KpiConfig;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\LeaseSignature;
use App\Models\MaintenanceRequest;
use App\Models\Message;
use App\Models\Payout;
use App\Models\PayoutMethod;
use App\Models\PrivacyRequest;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\Profiles\ServiceProviderAgencyCollaboration;
use App\Models\Profiles\ServiceProviderProfile;
use App\Models\Property;
use App\Models\PropertyContactLead;
use App\Models\PropertyUnavailability;
use App\Models\PropertyVisit;
use App\Models\Review;
use App\Models\RoleDelegation;
use App\Models\ServiceProviderBill;
use App\Models\Task;
use App\Models\ThresholdAlert;
use App\Models\User;
use App\Policies\ServiceProviderBillPolicy;
use App\Services\Messaging\ConversationAccess;
use Illuminate\Auth\Access\Response;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Gate;
use PHPUnit\Framework\Attributes\DataProvider;
use ReflectionClass;
use ReflectionMethod;
use ReflectionNamedType;
use ReflectionUnionType;
use Spatie\MediaLibrary\MediaCollections\Models\Media;
use Tests\ApiTestCase;

/**
 * P273.07 (TCK-3303) — un geste de policy accordé suppose la lecture : pour chaque modèle et chaque
 * acteur du décor, aucun geste n'est vrai sur une ligne dont la fiche est refusée, hors
 * {@see self::EXCEPTIONS}. ADR-0138 garde l'accord entre la liste et la fiche
 * ({@see ListeEtFicheParityTest}) ; cette classe garde l'accord entre la fiche et les gestes.
 *
 * Les gestes ne s'énumèrent pas à la main : {@see self::gestes()} les relève par réflexion dans
 * `app/Policies`. Une policy ou un geste neufs entrent donc seuls au test, et un modèle neuf y rougit
 * tant qu'il n'est ni décoré ({@see self::lignes()}) ni écarté avec sa raison ({@see self::HORS_DU_TEST}).
 *
 * Trois listes se comparent EXACTEMENT, dans les deux sens : les exceptions, les modèles écartés, les
 * gestes que le décor n'accorde à personne. Une entrée qui ne sert plus rougit comme une entrée qui
 * manque : qui corrige P273.01 retire sa ligne ici.
 *
 * Portée : la règle écrite dans la policy, jamais ce qu'un contrôleur refuse ou accorde en plus d'elle.
 */
class GesteEtFicheParityTest extends ApiTestCase
{
    use ActeursDeLecture;
    use RefreshDatabase;

    /**
     * Admin de A dont le rôle personnalisé perd la seule capacité qui ouvre la LECTURE du modèle jugé, et
     * garde toutes celles qui agissent : la forme qui sépare « lire » d'« agir » (P273.01, P273.02,
     * P273.06, où `team.assign_role` n'est plus la seule à ouvrir la lecture). Il n'existe que pour les modèles de {@see self::CAPACITE_DE_LECTURE}.
     */
    private const SANS_LECTURE = 'admin de A sans la capacité de lecture';

    /** @var array<class-string<Model>, Capability> la capacité que lit la règle de lecture du modèle */
    private const CAPACITE_DE_LECTURE = [
        Customer::class => Capability::CrmViewAll,
        PropertyContactLead::class => Capability::CrmViewAll,
        Task::class => Capability::CrmViewAll,
        Document::class => Capability::CrmViewAll,
        Payout::class => Capability::PayoutsCreate,
        PayoutMethod::class => Capability::PayoutsCreate,
        AgencyRole::class => Capability::TeamAssignRole,
        BankStatement::class => Capability::PaymentsReconcile,
        BankStatementLine::class => Capability::PaymentsReconcile,
        Invitation::class => Capability::TeamInvite,
        RoleDelegation::class => Capability::TeamDelegateRole,
        CommissionEntry::class => Capability::ReportsViewAgency,
    ];

    /**
     * TCK-3505 (P291.04) — agent de A dont le rôle personnalisé porte UNE capacité de plus que le rôle système : la
     * forme qui dit si la fiche suit le geste qu'on vient d'accorder. La capacité est celle du geste du modèle jugé
     * ({@see self::CAPACITE_EN_PLUS}).
     */
    private const AGENT_ETENDU = 'agent de A avec une capacité de plus';

    /** @var array<class-string<Model>, Capability> une capacité que le rôle système d'agent n'a pas, et qui agit sur le modèle */
    private const CAPACITE_EN_PLUS = [
        OwnerProfile::class => Capability::OwnersUpdate,
        AgencyRole::class => Capability::RolesEditCustom,
        BankStatement::class => Capability::PaymentsReconcile,
        BankStatementLine::class => Capability::PaymentsReconcile,
        Payout::class => Capability::PayoutsApprove,
        Invitation::class => Capability::TeamInvite,
        RoleDelegation::class => Capability::TeamDelegateRole,
    ];

    /** Admin de A, agent de B, et l'espace B ouvert (P273.05). */
    private const ADMIN_AILLEURS = 'admin de A, agent de B (actif : B)';

    private const PRESTATAIRE = 'prestataire de A';

    /** Il garde la lecture et perd l'écriture (ADR-0031 § 2) ; joué sur les documents, où un geste lui est propre. */
    private const BAILLEUR_BLOQUE = 'bailleur bloqué dans A';

    /**
     * `geste / ligne` => [acteurs, raison]. La ligne est le début de son libellé, jusqu'à la première
     * virgule. Une raison cite la Réf encore ouverte du fichier de pistes, ou la règle écrite qui veut l'écart.
     *
     * @var array<string, array{0: list<string>, 1: string}>
     */
    private const EXCEPTIONS = [
        // Le geste juge l'agence de l'objet, la fiche celle de l'espace ouvert.
        'Invitation.tientLesGestes / A' => [[self::ADMIN_AILLEURS], 'aucune route : choisit les destinataires d\'un avis ; `revoke` et `resend` exigent l\'espace ouvert (TCK-3327)'],
        'Guarantor.viewSensitive / hors agence' => [[self::ADMIN], 'caution sans agence : le geste retombe sur l\'agence de son auteur (TCK-955), la fiche non ; relevé par TCK-3303, sans Réf'],
        'Customer.viewSensitive / A' => [[self::SANS_LECTURE], 'ADR-0070 § 5 l\'accorde à tout admin actif de l\'agence, `crm.view_all` ou non'],
        'Customer.viewSensitive / fiche du locataire' => [[self::SANS_LECTURE], 'ADR-0070 § 5, comme ci-dessus'],
        'Customer.viewSensitive / sa propre fiche' => [[self::SANS_LECTURE], 'ADR-0070 § 5, comme ci-dessus'],

        'OwnerProfile.viewInterlocutor / A' => [[self::BAILLEUR], 'TCK-2838 : une lecture, celle de son interlocuteur ; la fiche est le compte que l\'agence tient sur lui'],

        // Hors d'une fiche client, le personnel passe la policy et reçoit 422 `document.internal_customer_only`.
        'Document.setVisibility / demande de passage en agence' => [[self::AGENT], 'TCK-2759 § 4 : le contrôleur refuse'],
        'Document.setVisibility / carte d\'identité du bailleur' => [[self::ADMIN, self::AGENT, self::SANS_LECTURE], 'TCK-2759 § 4 : le contrôleur refuse'],
        'Document.readsInternalOf / A' => [[self::SANS_LECTURE], 'ADR-0099, amendement du 2026-11-12, § 3 : tout le personnel actif de l\'agence'],
        'Document.keepsInternalOn@Customer / A' => [[self::SANS_LECTURE], 'ADR-0099, amendement du 2026-11-12, § 3'],
        'Document.readsInternalOf / fiche du locataire' => [[self::SANS_LECTURE], 'ADR-0099, amendement du 2026-11-12, § 3'],
        'Document.keepsInternalOn@Customer / fiche du locataire' => [[self::SANS_LECTURE], 'ADR-0099, amendement du 2026-11-12, § 3'],
        'Document.readsTarget@Customer / A' => [[self::SANS_LECTURE], 'les pièces d\'une fiche client sont au personnel actif de l\'agence'],
        'Document.attachTo@Customer / A' => [[self::SANS_LECTURE], 'les pièces d\'une fiche client sont au personnel actif de l\'agence'],
        // La personne lit et joint ses pièces ; la fiche que l'agence écrit sur elle lui reste fermée (TCK-2757).
        'Document.readsTarget@Customer / fiche du locataire' => [[self::LOCATAIRE, self::SANS_LECTURE], 'TCK-2757, et le personnel actif'],
        'Document.readsTarget@Customer / sa propre fiche' => [[self::SANS_LECTURE], 'TCK-2757'],
        'Document.attachTo@Customer / fiche du locataire' => [[self::LOCATAIRE, self::SANS_LECTURE], 'TCK-2757, et le personnel actif'],
        'Document.attachTo@Customer / sa propre fiche' => [[self::SANS_LECTURE], 'TCK-2757'],

        'AgencyUpgradeRequest.revoke / A' => [[self::AGENT, self::BAILLEUR, self::DOUBLE], 'ADR-0031, amendement du 2026-10-25, D2 : le déposant encore membre, même s\'il n\'est plus admin'],
        'AgencyUpgradeRequest.revoke / B' => [[self::ETRANGER], 'ADR-0031, amendement du 2026-10-25, D2'],
        'RoleDelegation.revokeAbsence / absence de l\'agent' => [[self::AGENT], 'ADR-0035 : l\'absent lève la sienne ; elle se lit par `viewAbsences`'],
        'RoleDelegation.updateAbsence / absence de l\'agent' => [[self::AGENT], 'ADR-0035, comme ci-dessus'],
        'ServiceProviderBill.manage / brouillon de A' => [[self::ADMIN, self::AGENT], 'ADR-0120 § 1 : chaque geste refuse derrière, 422, une facture non envoyée'],
        'ServiceProviderBill.manage / brouillon de B' => [[self::ETRANGER, self::DOUBLE, self::ADMIN_AILLEURS], 'ADR-0120 § 1, comme ci-dessus'],
        'ServiceProviderProfile.manageCollaboration / le prestataire de A' => [[self::ADMIN_AILLEURS], 'P273.05'],
        'ServiceProviderProfile.manageCollaboration / sans collaboration' => [[self::ADMIN, self::ADMIN_AILLEURS], 'le geste juge l\'agence qui collabore, passée en second argument'],
    ];

    /** @var array<string, string> geste => raison */
    private const JAMAIS_ACCORDES = [
        'AgencyUpgradeRequest.approve' => 'réservé à la console',
        'AgencyUpgradeRequest.reject' => 'réservé à la console',
    ];

    /** @var array<class-string, string> */
    private const HORS_DU_TEST = [
        Agency::class => 'aucune fiche `view` : chaque geste d\'agence se juge par sa propre capacité, et sa page est publique',
        AgentProfile::class => 'aucune fiche `view` : le taux de commission lisible et modifiable sous un autre espace est en P273.05',
        Media::class => '`MediaPolicy::view` accorde à tout connecté ; le fichier privé se juge par le modèle qui le porte',
        Message::class => '`modifyMessage` ne juge que le type du message ; l\'accès est celui de son fil, jugé ici',
        PrivacyRequest::class => 'tout y est refusé hors de la console',
        Review::class => 'aucune fiche `view` : un avis publié est public, et la file de modération a sa propre portée',
        ServiceProviderAgencyCollaboration::class => 'aucune fiche `view` : son seul geste est à son titulaire',
        User::class => 'le seul geste est une lecture (`PayoutMethodPolicy::viewHolder`), jugée sur la destination de versement',
    ];

    /**
     * Les gestes typés `Model` qui visent le PARENT (joindre une pièce à un bien, une tâche à une fiche
     * client), et non le modèle de leur policy.
     */
    private const GESTES_SUR_UN_PARENT = [
        'Document.attachTo' => [Property::class, Lease::class, Booking::class, Customer::class, Inventory::class],
        'Document.readsTarget' => [Property::class, Lease::class, Booking::class, Customer::class, Inventory::class],
        'Document.keepsInternalOn' => [Customer::class],
        'Task.attachTo' => [Customer::class, Property::class],
    ];

    protected function setUp(): void
    {
        parent::setUp();

        $this->poserLesActeurs();
        $ailleurs = $this->agencyAdmin($this->a);
        AgentProfile::factory()->create(['user_id' => $ailleurs->id, 'agency_id' => $this->b->id]);

        $prestataire = User::factory()->create();
        ServiceProviderAgencyCollaboration::query()->create([
            'service_provider_profile_id' => ServiceProviderProfile::factory()->create(['user_id' => $prestataire->id])->id,
            'agency_id' => $this->a->id,
            'status' => CollaborationStatus::Active,
            'started_at' => now()->toDateString(),
        ]);

        $this->acteurs += [self::ADMIN_AILLEURS => $ailleurs, self::PRESTATAIRE => $prestataire];
    }

    private function poserLActeurSansLecture(string $modele): void
    {
        if (isset(self::CAPACITE_DE_LECTURE[$modele])) {
            $this->acteurs[self::SANS_LECTURE] = $this->adminWithout($this->a, self::CAPACITE_DE_LECTURE[$modele]);
        }
    }

    private function poserLAgentEtendu(string $modele): void
    {
        if (isset(self::CAPACITE_EN_PLUS[$modele])) {
            $this->acteurs[self::AGENT_ETENDU] = $this->agentWith($this->a, self::CAPACITE_EN_PLUS[$modele]);
        }
        // TCK-3713 (P311.09) — le bailleur qui la tient n'agit pas sur ce que sa fiche lui ferme.
        if ($modele === Invitation::class) {
            $this->acteurs['bailleur de A avec `team.invite`'] = $this->ownerWith($this->a, Capability::TeamInvite);
        }
    }

    private function poserLesProfilsActifs(): void
    {
        // Le profil que `ResolveActiveProfile` installe seul quand le compte n'a qu'une agence : sans
        // lui, les gestes qui lisent `activeProfile()` seraient refusés à tous.
        foreach ($this->acteurs as $acteur) {
            $this->profilsActifs[$acteur->id] ??= AgentProfile::query()->where('user_id', $acteur->id)->first()
                ?? AgencyAdminProfile::query()->where('user_id', $acteur->id)->first()
                ?? OwnerProfile::query()->where('user_id', $acteur->id)->first();
        }
    }

    /** @return iterable<string, array{0: class-string<Model>}> */
    public static function modeles(): iterable
    {
        foreach (array_diff(array_keys(self::gestes()), array_keys(self::HORS_DU_TEST)) as $modele) {
            yield class_basename($modele) => [$modele];
        }
    }

    /** @param  class-string<Model>  $modele */
    #[DataProvider('modeles')]
    public function test_aucun_geste_accorde_sans_la_lecture(string $modele): void
    {
        $this->poserLActeurSansLecture($modele);
        $this->poserLAgentEtendu($modele);
        $this->poserLesProfilsActifs();
        $lignes = $this->lignes($modele);
        $ecarts = $exemples = $accordes = $lectures = [];

        foreach ($this->acteurs as $nom => $acteur) {
            $u = $this->sousLeProfilActif($acteur);
            foreach ($lignes as $libelle => $ligne) {
                $relue = $ligne->newQueryWithoutScopes()->findOrFail($ligne->getKey());
                $lit = $this->lit($u, $relue);
                $lectures[(int) $lit] = true;

                foreach (self::gestes()[$modele] as $geste => [$policy, $methode]) {
                    // Lisible et déjà vu accordé : le verdict n'apprendrait rien.
                    if (($lit && isset($accordes[$geste])) || ! $this->accorde($policy, $methode, $u, $relue)) {
                        continue;
                    }
                    $accordes[$geste] = true;
                    if (! $lit) {
                        $ecarts["{$geste} / ".explode(', ', $libelle)[0]][$nom] = true;
                        $exemples[] = "{$geste} / {$nom} / {$libelle}";
                    }
                }
            }
        }

        $this->assertCount(2, $lectures, 'un décor où tout se lit, ou rien, n\'éprouve rien');
        $duModele = fn (string $cle): bool => isset(self::gestes()[$modele][explode(' / ', $cle)[0]]);
        $this->assertSame(
            self::trie(array_map(fn (array $e) => $e[0], array_filter(self::EXCEPTIONS, $duModele, ARRAY_FILTER_USE_KEY))),
            self::trie(array_map(array_keys(...), $ecarts)),
            "gestes accordés sans la lecture, ou exceptions qui ne servent plus :\n".implode("\n", $exemples),
        );
        $this->assertEqualsCanonicalizing(
            array_keys(array_filter(self::JAMAIS_ACCORDES, $duModele, ARRAY_FILTER_USE_KEY)),
            array_values(array_diff(array_keys(self::gestes()[$modele]), array_keys($accordes))),
            'gestes que le décor n\'accorde à personne : le test ne les éprouve pas',
        );
    }

    /** Une clé mal écrite dans une liste ne s'appliquerait à rien, sans rougir ailleurs. */
    public function test_les_listes_ne_nomment_que_des_gestes_et_des_modeles_releves(): void
    {
        $gestes = array_merge(...array_map(array_keys(...), array_values(self::gestes())));

        $nommes = [...array_map(fn (string $cle): string => explode(' / ', $cle)[0], array_keys(self::EXCEPTIONS)), ...array_keys(self::JAMAIS_ACCORDES)];

        $this->assertSame([], array_values(array_diff($nommes, $gestes)), 'gestes nommés et absents des policies');
        $this->assertSame(
            [],
            array_values(array_diff([...array_keys(self::HORS_DU_TEST), ...array_keys(self::CAPACITE_DE_LECTURE), ...array_keys(self::CAPACITE_EN_PLUS)], array_keys(self::gestes()))),
            'modèles nommés qu\'aucune policy ne juge',
        );
    }

    /**
     * Tous les gestes de `app/Policies` qui jugent une ligne : les méthodes publiques, rendant un verdict,
     * dont le premier argument après l'appelant est un modèle.
     *
     * @return array<class-string<Model>, array<string, array{0: class-string, 1: string}>>
     */
    private static function gestes(): array
    {
        static $gestes = null;
        if ($gestes !== null) {
            return $gestes;
        }

        $racine = dirname(__DIR__, 3).'/app/';
        foreach ([...glob($racine.'Policies/*Policy.php'), ...glob($racine.'Policies/*/*Policy.php')] as $fichier) {
            $classe = new ReflectionClass('App\\'.str_replace('/', '\\', substr($fichier, strlen($racine), -4)));
            if ($classe->isAbstract()) {
                continue;
            }
            $nom = substr($classe->getShortName(), 0, -strlen('Policy'));
            foreach ($classe->getMethods(ReflectionMethod::IS_PUBLIC) as $methode) {
                // Une méthode héritée de `BasePolicy` n'accorde rien sans capacité ; la lecture n'est pas un geste.
                if ($methode->isStatic() || $methode->name === 'view' || $methode->getDeclaringClass()->isAbstract()
                    || ! in_array((string) $methode->getReturnType(), ['bool', Response::class], true)) {
                    continue;
                }
                foreach (self::sujets($nom, $methode) as $sujet) {
                    $gestes[$sujet]["{$nom}.{$methode->name}".(isset(self::GESTES_SUR_UN_PARENT["{$nom}.{$methode->name}"]) ? '@'.class_basename($sujet) : '')]
                        = [$classe->getName(), $methode->name];
                }
            }
        }

        return $gestes;
    }

    /** @return list<class-string<Model>> */
    private static function sujets(string $policy, ReflectionMethod $methode): array
    {
        $type = ($methode->getParameters()[1] ?? null)?->getType();
        $types = $type instanceof ReflectionUnionType ? $type->getTypes() : [$type];
        $sujets = [];
        foreach ($types as $t) {
            if (! $t instanceof ReflectionNamedType || ! is_a($t->getName(), Model::class, true)) {
                continue;
            }
            $sujets = [...$sujets, ...($t->getName() !== Model::class
                ? [$t->getName()]
                : self::GESTES_SUR_UN_PARENT["{$policy}.{$methode->name}"] ?? [$policy === 'Media' ? Media::class : 'App\\Models\\'.$policy])];
        }

        return $sujets;
    }

    /** La fiche. Un modèle sans `view` se lit par ce qui le porte. */
    private function lit(User $u, Model $ligne): bool
    {
        $gate = Gate::forUser($u);

        return match ($ligne::class) {
            BankStatementLine::class => $gate->allows('view', $ligne->statement),
            BookingPayment::class => $gate->allows('view', $ligne->booking),
            LeasePayment::class => $gate->allows('view', $ligne->lease),
            PropertyUnavailability::class => $gate->allows('view', $ligne->property),
            PayoutMethod::class => $gate->allows('viewHolder', [PayoutMethod::class, $ligne->user]),
            // La fiche, pas la ligne du carnet que `view` accorde à tout le personnel.
            OwnerProfile::class => $gate->allows('viewDetail', $ligne),
            Conversation::class => app(ConversationAccess::class)->allows($u, $ligne),
            ServiceProviderBill::class => app(ServiceProviderBillPolicy::class)->downloadPdf($u, $ligne)->allowed(),
            default => $gate->allows('view', $ligne),
        };
    }

    /** @param  class-string  $policy */
    private function accorde(string $policy, string $methode, User $u, Model $ligne): bool
    {
        foreach ($this->arguments($methode, $ligne) as $arguments) {
            $verdict = app($policy)->{$methode}($u, $ligne, ...$arguments);
            if ($verdict instanceof Response ? $verdict->allowed() : $verdict) {
                return true;
            }
        }

        return false;
    }

    /**
     * Les jeux d'arguments d'un geste qui en demande plus que la ligne ; il est accordé si l'un l'est.
     *
     * @return list<list<mixed>>
     */
    private function arguments(string $methode, Model $ligne): array
    {
        return match ($methode) {
            'sign' => $ligne instanceof Lease ? [[LeaseSignature::ROLE_TENANT], [LeaseSignature::ROLE_LANDLORD]] : [[]],
            'transitionTo', 'respondToResolution' => [[MaintenanceStatus::Acknowledged], [MaintenanceStatus::InProgress], [MaintenanceStatus::Closed]],
            'updateAbsence' => [[true], [false]],
            'removeParticipant' => [[$this->acteur(self::CLIENT)], [$this->acteur(self::PARTI)]],
            'revokeShareLink' => [[new DocumentShareLink]],
            'manageCollaboration' => [[$this->a]],
            default => [[]],
        };
    }

    /**
     * @param  array<string, array<string>>  $parGeste
     * @return array<string, list<string>>
     */
    private static function trie(array $parGeste): array
    {
        ksort($parGeste);

        return array_map(function (array $acteurs): array {
            sort($acteurs);

            return array_values($acteurs);
        }, $parGeste);
    }

    /* ───────────── Le décor ───────────── */

    /**
     * Des lignes écrites par ceux dont le titre d'auteur peut survivre, ou non, à la lecture : dans A,
     * dans B, et hors agence.
     *
     * @param  callable(User, ?int): Model  $creer
     * @return array<string, Model>
     */
    private function parAuteur(callable $creer, bool $sansAgence = true): array
    {
        $lignes = [];
        foreach ([self::PARTI, self::AGENT, self::BAILLEUR, self::DOUBLE, self::ADMIN_AILLEURS] as $nom) {
            $lignes["A, par {$nom}"] = $creer($this->acteur($nom), $this->a->id);
        }
        $lignes['B, par l\'étranger'] = $creer($this->acteur(self::ETRANGER), $this->b->id);
        if ($sansAgence) {
            $lignes['hors agence, par le personnel parti'] = $creer($this->acteur(self::PARTI), null);
            $lignes['hors agence, par l\'agent'] = $creer($this->acteur(self::AGENT), null);
        }

        return $lignes;
    }

    /**
     * Les mêmes titres, sur les biens du décor que la règle distingue, corbeille comprise.
     *
     * @param  callable(User, Property): Model  $creer
     * @return array<string, Model>
     */
    private function parBien(callable $creer): array
    {
        $lignes = [];
        foreach (['A', 'hors agence', 'A, en corbeille'] as $ou) {
            foreach ([self::PARTI, self::BAILLEUR, self::DOUBLE] as $nom) {
                $lignes["{$ou}, {$nom}"] = $creer($this->acteur($nom), $this->biens()[$ou]);
            }
        }

        return $lignes;
    }

    /** @return array<string, Model> */
    private function lignes(string $modele): array
    {
        $id = fn (string $nom): int => $this->acteur($nom)->id;
        $a = $this->a->id;
        $b = $this->b->id;

        return match ($modele) {
            // Un bien privé : sur un bien publié, `viewMedia` suit la vitrine, que tout compte lit.
            Property::class => $this->parAuteur(fn (User $u, ?int $agence) => Property::factory()->create([
                'user_id' => $u->id, 'agency_id' => $agence, 'visibility' => PropertyVisibility::Private,
                'published_at' => null, 'status' => PropertyStatus::PendingReview,
            ])),
            Customer::class => [
                'fiche du locataire' => $this->ficheDuLocataire,
                ...$this->parAuteur(fn (User $u, ?int $agence) => Customer::factory()->create(['added_by_id' => $u->id, 'agency_id' => $agence])),
                // L'auteur est aussi le sujet de la fiche.
                'sa propre fiche, un membre' => Customer::factory()->create(['added_by_id' => $id(self::SANS_LECTURE), 'user_id' => $id(self::SANS_LECTURE), 'agency_id' => $a]),
            ],
            Guarantor::class => $this->parAuteur(fn (User $u, ?int $agence) => Guarantor::factory()->create(['added_by_id' => $u->id, 'agency_id' => $agence])),
            Invoice::class => [
                ...$this->parAuteur(fn (User $u, ?int $agence) => Invoice::factory()->create([
                    'issued_by_id' => $u->id, 'agency_id' => $agence, 'customer_id' => Customer::factory()->create(['agency_id' => $agence])->id,
                ])),
                'A, au client' => Invoice::factory()->create(['agency_id' => $a, 'customer_id' => $this->ficheDuClient->id]),
            ],
            Payout::class => [
                ...$this->parAuteur(fn (User $u, ?int $agence) => Payout::factory()->create(['issued_by_id' => $u->id, 'agency_id' => $agence])),
                'A, au bailleur' => Payout::factory()->create(['agency_id' => $a, 'landlord_id' => $id(self::BAILLEUR)]),
                'A, au personnel parti' => Payout::factory()->create(['agency_id' => $a, 'landlord_id' => $id(self::PARTI)]),
            ],
            Lease::class => $this->baux(),
            LeasePayment::class => array_map(fn (Lease $bail) => LeasePayment::factory()->create(['lease_id' => $bail->id]), $this->baux()),
            Booking::class => $this->reservations(),
            BookingPayment::class => array_map(fn (Booking $r) => BookingPayment::factory()->create(['booking_id' => $r->id]), $this->reservations()),
            Inventory::class => [
                ...$this->parBien(fn (User $u, Property $bien) => Inventory::factory()->create([
                    'property_id' => $bien->id, 'conducted_by' => $u->id, 'status' => InventoryStatus::PendingSignature,
                    'lease_id' => Lease::factory()->create(['property_id' => $bien->id, 'agency_id' => $bien->agency_id, 'landlord_id' => $bien->user_id])->id,
                ])),
                // `leases.landlord_id` recopie le créateur du bien, ici l'agent parti (P273.03).
                'A, bail au nom du personnel parti' => Inventory::factory()->create([
                    'property_id' => $this->biens()['A']->id, 'status' => InventoryStatus::Signed,
                    'lease_id' => Lease::factory()->create(['property_id' => $this->biens()['A']->id, 'agency_id' => $a, 'landlord_id' => $id(self::PARTI)])->id,
                ]),
                'A, du locataire' => Inventory::factory()->create(['property_id' => $this->biens()['A']->id, 'tenant_id' => $this->ficheDuLocataire->id]),
            ],
            MaintenanceRequest::class => $this->interventions(),
            PropertyVisit::class => [
                ...$this->parBien(fn (User $u, Property $bien) => PropertyVisit::factory()->create(['property_id' => $bien->id, 'agent_id' => $u->id])),
                'A, visitée par l\'étranger' => PropertyVisit::factory()->create(['property_id' => $this->biens()['A']->id, 'visitor_id' => $id(self::ETRANGER)]),
                'A, du client' => PropertyVisit::factory()->create(['property_id' => $this->biens()['A']->id, 'customer_id' => $this->ficheDuClient->id]),
                // L'agent qui a saisi le bien, parti depuis.
                'A, saisie et tenue par le personnel parti' => PropertyVisit::factory()->create([
                    'property_id' => Property::factory()->create(['agency_id' => $a, 'user_id' => $id(self::PARTI)])->id, 'agent_id' => $id(self::PARTI),
                ]),
            ],
            PropertyUnavailability::class => $this->parAuteur(fn (User $u, ?int $agence) => PropertyUnavailability::query()->create([
                'property_id' => Property::factory()->create(['user_id' => $u->id, 'agency_id' => $agence])->id,
                'starts_on' => now()->addDay(), 'ends_on' => now()->addDays(2), 'source' => 'manual',
            ])),
            PropertyContactLead::class => $this->parAuteur(fn (User $u, ?int $agence) => PropertyContactLead::factory()->create(['recipient_user_id' => $u->id, 'agency_id' => $agence])),
            Task::class => $this->taches(),
            Document::class => $this->documents(),
            Invitation::class => [
                ...$this->parAuteur(fn (User $u, ?int $agence) => Invitation::factory()->create(['invited_by' => $u->id, 'agency_id' => $agence])),
                // L'agent qui invite le client dont il lit la fiche.
                'A, l\'agent invite un client' => Invitation::factory()->create([
                    'invited_by' => $id(self::AGENT), 'agency_id' => $a,
                    'invitable_type' => $this->ficheDuClient->getMorphClass(), 'invitable_id' => $this->ficheDuClient->id,
                ]),
            ],
            AgencyRole::class => ['A' => AgencyRole::factory()->create(['agency_id' => $a]), 'B' => AgencyRole::factory()->create(['agency_id' => $b])],
            AgencyUpgradeRequest::class => $this->parAuteur(fn (User $u, ?int $agence) => AgencyUpgradeRequest::factory()->revoked()->create(['submitted_by' => $u->id, 'agency_id' => $agence]), sansAgence: false),
            BankStatement::class => ['A' => BankStatement::factory()->create(['agency_id' => $a]), 'B' => BankStatement::factory()->create(['agency_id' => $b])],
            BankStatementLine::class => array_map(fn (int $agence) => BankStatementLine::factory()->create([
                'bank_statement_id' => BankStatement::factory()->create(['agency_id' => $agence])->id,
            ]), ['A' => $a, 'B' => $b]),
            CommissionEntry::class => $this->parAuteur(fn (User $u, ?int $agence) => CommissionEntry::factory()->create(['beneficiary_id' => $u->id, 'agency_id' => $agence]), sansAgence: false),
            Conversation::class => $this->fils(),
            Commitment::class => $this->engagements(),
            KpiConfig::class => array_map(fn (int $agence) => KpiConfig::query()->create(['agency_id' => $agence, 'metric' => 'overdue_count', 'label' => 'Impayés']), ['A' => $a, 'B' => $b]),
            ThresholdAlert::class => array_map(fn (int $agence) => ThresholdAlert::query()->create([
                'agency_id' => $agence, 'metric' => 'overdue_count', 'operator' => '>', 'threshold' => 0, 'severity' => 'warning',
            ]), ['A' => $a, 'B' => $b]),
            OwnerProfile::class => [
                'A, le bailleur' => OwnerProfile::query()->where('user_id', $id(self::BAILLEUR))->firstOrFail(),
                'A' => OwnerProfile::factory()->create(['agency_id' => $a]),
                'B' => OwnerProfile::factory()->create(['agency_id' => $b]),
            ],
            PayoutMethod::class => [
                'le bailleur de A' => PayoutMethod::factory()->create(['user_id' => $id(self::BAILLEUR)]),
                'le prestataire de A' => PayoutMethod::factory()->create(['user_id' => $id(self::PRESTATAIRE)]),
                'un tiers' => PayoutMethod::factory()->create(),
            ],
            RoleDelegation::class => [
                ...$this->parAuteur(fn (User $u, ?int $agence) => RoleDelegation::factory()->create(['user_id' => $u->id, 'agency_id' => $agence]), sansAgence: false),
                'absence de l\'agent' => RoleDelegation::factory()->create(['agency_id' => $a, 'replaces_user_id' => $id(self::AGENT)]),
                'absence du personnel parti' => RoleDelegation::factory()->create(['agency_id' => $a, 'replaces_user_id' => $id(self::PARTI)]),
            ],
            ServiceProviderProfile::class => [
                'le prestataire de A' => ServiceProviderProfile::query()->where('user_id', $id(self::PRESTATAIRE))->firstOrFail(),
                'sans collaboration' => ServiceProviderProfile::factory()->create(),
            ],
            ServiceProviderBill::class => $this->facturesDePrestataire(),
            default => $this->fail("{$modele} : aucun décor. Le décorer dans lignes(), ou l'écarter avec sa raison dans HORS_DU_TEST."),
        };
    }

    /** @return array<string, Model> */
    private function baux(): array
    {
        return [
            ...$this->parAuteur(fn (User $u, ?int $agence) => Lease::factory()->create(['landlord_id' => $u->id, 'agency_id' => $agence])),
            'A, au locataire' => Lease::factory()->create(['agency_id' => $this->a->id, 'tenant_id' => $this->ficheDuLocataire->id, 'status' => LeaseStatus::Active]),
        ];
    }

    /** @return array<string, Model> */
    private function reservations(): array
    {
        return [
            ...$this->parBien(fn (User $u, Property $bien) => Booking::factory()->create(['property_id' => $bien->id, 'agency_id' => $bien->agency_id, 'created_by_id' => $u->id])),
            'A, du client' => Booking::factory()->create([
                'property_id' => $this->biens()['A']->id, 'agency_id' => $this->a->id, 'customer_id' => $this->ficheDuClient->id, 'status' => BookingStatus::Pending,
            ]),
        ];
    }

    /**
     * Demandeur, puis assigné. Le statut change les gestes offerts, jamais qui lit : trois suffisent.
     *
     * @return array<string, Model>
     */
    private function interventions(): array
    {
        $lignes = [];
        foreach (['A', 'hors agence', 'A, en corbeille'] as $ou) {
            // Hors du bien A, un seul statut.
            foreach ($ou === 'A' ? [MaintenanceStatus::Open, MaintenanceStatus::AwaitingOwner, MaintenanceStatus::Completed] : [MaintenanceStatus::Open] as $statut) {
                foreach ([self::PARTI, self::LOCATAIRE] as $nom) {
                    $lignes["{$ou}, {$statut->value}, demandée par {$nom}"] = MaintenanceRequest::factory()
                        ->create(['property_id' => $this->biens()[$ou]->id, 'requester_id' => $this->acteur($nom)->id, 'status' => $statut]);
                }
                foreach ([self::PARTI, self::PRESTATAIRE] as $nom) {
                    $lignes["{$ou}, {$statut->value}, assignée à {$nom}"] = MaintenanceRequest::factory()
                        ->create(['property_id' => $this->biens()[$ou]->id, 'assigned_to' => $this->acteur($nom)->id, 'status' => $statut]);
                }
            }
        }

        return $lignes;
    }

    /** @return array<string, Model> */
    private function taches(): array
    {
        $biens = $this->biens();
        $lignes = [];
        foreach (['bien A' => $biens['A'], 'bien A en corbeille' => $biens['A, en corbeille'], 'sans parent' => null] as $ou => $parent) {
            $rattachement = ['taskable_type' => $parent?->getMorphClass(), 'taskable_id' => $parent?->getKey()];
            foreach ([self::PARTI, self::BAILLEUR, self::DOUBLE] as $nom) {
                $lignes["{$ou}, créée par {$nom}"] = Task::factory()->create($rattachement + ['created_by_id' => $this->acteur($nom)->id]);
                $lignes["{$ou}, assignée à {$nom}"] = Task::factory()->create($rattachement + ['assigned_to_id' => $this->acteur($nom)->id]);
            }
        }

        return $lignes;
    }

    /**
     * Pour chaque porteur, une pièce déposée par un tiers : c'est là que seul le porteur ouvre la fiche.
     * Puis une pièce par déposant.
     *
     * @return array<string, Model>
     */
    private function documents(): array
    {
        $biens = $this->biens();
        $a = $this->a->id;
        $this->acteurs[self::BAILLEUR_BLOQUE] = User::factory()->create();
        OwnerProfile::factory()->create(['user_id' => $this->acteur(self::BAILLEUR_BLOQUE)->id, 'agency_id' => $a, 'status' => OwnerProfileStatus::Blocked]);
        $duBailleur = OwnerProfile::query()->where('user_id', $this->acteur(self::BAILLEUR)->id)->firstOrFail();
        $porteurs = [
            'bien de A' => $biens['A'],
            'bien de A, saisi par un agent' => $biens['A, saisi par un agent'],
            'bien de A, au bailleur bloqué' => Property::factory()->create(['agency_id' => $a, 'user_id' => $this->acteur(self::BAILLEUR_BLOQUE)->id]),
            'bien de A en corbeille' => $biens['A, en corbeille'],
            'bail de A' => Lease::factory()->create(['agency_id' => $a, 'landlord_id' => $this->acteur(self::BAILLEUR)->id, 'tenant_id' => $this->ficheDuLocataire->id]),
            'réservation de A' => Booking::factory()->create(['property_id' => $biens['A']->id, 'agency_id' => $a, 'customer_id' => $this->ficheDuClient->id]),
            'fiche du client' => $this->ficheDuClient,
            'état des lieux de A' => Inventory::factory()->create(['property_id' => $biens['A']->id, 'tenant_id' => $this->ficheDuLocataire->id]),
            'agence A' => $this->a,
            'demande de passage en agence' => AgencyUpgradeRequest::factory()->create(['agency_id' => $a, 'submitted_by' => $this->acteur(self::ADMIN)->id]),
            'profil du bailleur' => $duBailleur,
            'compte du client' => $this->acteur(self::CLIENT),
        ];
        $creer = fn (Model $porteur, array $attributs = []) => Document::factory()->create($attributs + [
            'documentable_type' => $porteur->getMorphClass(), 'documentable_id' => $porteur->getKey(), 'type' => DocumentType::Other,
        ]);

        $lignes = array_map(fn (Model $porteur) => $creer($porteur), $porteurs);
        $lignes['carte d\'identité du bailleur'] = $creer($duBailleur, ['type' => DocumentType::IdCard]);
        $lignes['fiche du client, interne'] = $creer($this->ficheDuClient, ['is_internal' => true]);

        return $lignes + $this->parAuteur(fn (User $u, ?int $agence) => $creer(
            Property::factory()->create(['agency_id' => $agence]), ['uploaded_by' => $u->id],
        ));
    }

    /**
     * Des fils sur le bien A, tenus par un compte et le bailleur : un groupe, un direct, et le groupe que ce
     * compte a quitté.
     *
     * @return array<string, Conversation>
     */
    private function fils(): array
    {
        $lignes = [];
        foreach ([self::PARTI, self::AGENT, self::DOUBLE, self::ADMIN_AILLEURS] as $nom) {
            foreach (['groupe' => [ConversationType::Group, null], 'direct' => [ConversationType::Direct, null], 'groupe quitté' => [ConversationType::Group, now()]] as $cas => [$type, $quitte]) {
                $acteur = $this->acteur($nom);
                $fil = Conversation::factory()->create(['type' => $type, 'property_id' => $this->biens()['A']->id, 'created_by' => $acteur->id]);
                $fil->participants()->attach($acteur->id, ['role' => ParticipantRole::Admin->value, 'joined_at' => now(), 'left_at' => $quitte]);
                $fil->participants()->attach($this->acteur(self::BAILLEUR)->id, ['role' => ParticipantRole::Member->value, 'joined_at' => now()]);
                $lignes["{$cas}, {$nom}"] = $fil;
            }
        }

        return $lignes;
    }

    /** @return array<string, Model> */
    private function engagements(): array
    {
        $lignes = [];
        foreach ($this->fils() as $libelle => $fil) {
            $lignes[$libelle] = Commitment::factory()->create([
                'conversation_id' => $fil->id, 'agency_id' => $this->a->id, 'holder_id' => $fil->created_by, 'beneficiary_id' => $this->acteur(self::BAILLEUR)->id,
            ]);
        }

        return $lignes;
    }

    /** @return array<string, Model> */
    private function facturesDePrestataire(): array
    {
        $lignes = [];
        foreach (['brouillon' => ServiceProviderBillStatus::Draft, 'envoyée' => ServiceProviderBillStatus::PendingValidation] as $cas => $statut) {
            foreach (['A', 'B'] as $ou) {
                $bien = $this->biens()[$ou];
                $lignes["{$cas} de {$ou}"] = ServiceProviderBill::factory()->create([
                    'maintenance_request_id' => MaintenanceRequest::factory()->create(['property_id' => $bien->id, 'status' => MaintenanceStatus::Completed])->id,
                    'property_id' => $bien->id, 'agency_id' => $bien->agency_id, 'provider_id' => $this->acteur(self::PRESTATAIRE)->id, 'status' => $statut,
                ]);
            }
        }

        return $lignes;
    }
}
