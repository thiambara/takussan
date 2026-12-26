<?php

namespace Tests\Support;

use App\Http\Resources\Accounting\MatchCandidateResource;
use App\Http\Resources\Accounting\ReconciliationPendingPaymentResource;
use App\Http\Resources\AgentProfileResource;
use App\Http\Resources\Api\Admin\AdminPlaceTextResource;
use App\Http\Resources\Api\Admin\AgencyDetailResource;
use App\Http\Resources\Api\Admin\AgencyProvisioningResource;
use App\Http\Resources\Api\Admin\AgencySubscriptionRowResource;
use App\Http\Resources\Api\Admin\ModerationItemResource;
use App\Http\Resources\Api\Admin\PropertyCatalogResource; // TCK-3053
use App\Http\Resources\Api\Admin\PropertySheetResource; // TCK-3053
use App\Http\Resources\Api\Admin\RadarAdvertiserRankingResource;
use App\Http\Resources\Api\Admin\UserDetailResource;
use App\Http\Resources\Api\Admin\UserListResource;
use App\Http\Resources\Api\Me\ProfileResource;
use App\Http\Resources\ConversationContextResource;
use App\Http\Resources\Credits\CreditBoostResource;
use App\Http\Resources\Credits\CreditSuggestionResource;
use App\Http\Resources\Credits\CreditWalletResource;
use App\Http\Resources\DocumentVersionResource;
use App\Http\Resources\IncludedUserResource;
use App\Http\Resources\MaintenanceJournalEntryResource;
use App\Http\Resources\MediaResource;
use App\Http\Resources\Messaging\GroupContextLeaseResource;
use App\Http\Resources\Messaging\GroupContextPropertyResource;
use App\Http\Resources\Messaging\MessagingContactResource;
use App\Http\Resources\OwnerProfileDetailResource;
use App\Http\Resources\OwnerProfileResource;
use App\Http\Resources\PayoutClawbackResource;
use App\Http\Resources\PropertyMapGeoJsonResource;
use App\Http\Resources\PropertyModerationDetailResource;
use App\Http\Resources\PropertySitemapResource;
use App\Http\Resources\PropertyTagResource;
use App\Http\Resources\PublicInvitationPreviewResource;
use App\Http\Resources\ServiceProviderAgencyCollaborationResource;
use App\Http\Resources\ServiceProviderDirectoryResource;
use App\Models\Agency;
use App\Models\AgencySubscription;
use App\Models\BookingPayment;
use App\Models\Invitation;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\PlaceText;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\Profiles\ServiceProviderAgencyCollaboration;
use App\Models\Profiles\ServiceProviderProfile;
use App\Models\Property;
use App\Models\PropertyBoost;
use App\Models\Tag;
use App\Models\User;
use ReflectionClass;
use SplFileInfo;
use Symfony\Component\Finder\Finder;

/**
 * L'inventaire DÉRIVÉ des ressources d'API — TCK-327, AC2.
 *
 * **Pourquoi cette classe existe.** `scripts/check-resource-date-format.mjs` reconnaît une date
 * à son NOM de clé (`*_at`, `*_date`, `*_since`, `period_start`…). C'est un plancher, jamais un
 * inventaire : `member_since` lui échappait jusqu'à ce qu'on ajoute `_since`, et rien n'aurait
 * signalé une clé nommée `horodatage`. *Une garde qui ne peut pas énumérer sa cible ne peut pas
 * établir un « toutes ».* C'est très exactement le motif pour lequel AC2 a été décoché le
 * 2026-08-20 après avoir été coché à tort.
 *
 * Cette classe-ci n'énumère pas des clés : elle énumère les **fichiers** de
 * `app/Http/Resources/`, et rend de quoi INSTANCIER chacun. `DateInventoryTest` regarde ensuite
 * ce que la ressource ÉMET, valeur par valeur. Une date s'y reconnaît à ce qu'elle est, pas à
 * comment on l'a nommée.
 *
 * **La propriété qui compte n'est pas « les 45 ressources sont couvertes » — c'est « une
 * ressource NOUVELLE ne peut pas entrer sans être soit éprouvée, soit inscrite ».** Un
 * dispositif qui se vide en silence est pire qu'aucun dispositif : il continue d'afficher son
 * vert. Les trois registres ci-dessous sont donc gardés dans les DEUX sens par
 * {@see self::anomaliesDuRegistre()} — une entrée sans fichier réel rougit, un fichier sans
 * entrée rougit.
 *
 * Le patron (Finder + ReflectionClass + cache statique) est copié de {@see SearchableModels},
 * pour la même raison qu'elle : *aucune liste maintenue à la main ne reste juste ; seule une
 * liste dérivée le reste.*
 */
final class ResourceInventory
{
    /**
     * Racine des ressources, résolue par le chemin du fichier et NON par `app_path()` :
     * les `#[DataProvider]` de PHPUnit sont appelés avant qu'un conteneur Laravel n'existe.
     */
    private const RESOURCES_PATH = __DIR__.'/../../app/Http/Resources';

    /**
     * Les ressources que la convention `<Modele>Resource` ne résout pas, et le modèle qu'elles
     * enveloppent réellement. Chaque entrée porte la raison de l'écart de nommage.
     *
     * Ce n'est PAS une liste d'exemptions : ces ressources sont éprouvées comme les autres.
     * C'est une table de correspondance que le nom ne suffit pas à déduire.
     *
     * @var array<class-string, array{modeles: array<int,class-string>, raison: string}>
     */
    public const MODELES_EXPLICITES = [
        AdminPlaceTextResource::class => ['modeles' => [PlaceText::class], 'raison' => 'TCK-3027 — un texte de lieu vu par la console (relecteur, version lue) : le préfixe `Admin` casse la convention.'],
        // TCK-3053 — un bien vu par le catalogue de la console : une ligne (confiance comprise), puis sa fiche latérale.
        PropertyCatalogResource::class => ['modeles' => [Property::class], 'raison' => 'TCK-3053 — un bien vu comme une ligne du catalogue de la console : le préfixe `Catalog` dit la vue, pas le modèle.'],
        PropertySheetResource::class => ['modeles' => [Property::class], 'raison' => 'TCK-3053 — la fiche latérale d’un bien dans le catalogue de la console : le suffixe `Sheet` dit la vue, pas le modèle.'],
        AgencySubscriptionRowResource::class => ['modeles' => [AgencySubscription::class], 'raison' => 'TCK-3045 — un abonnement vu comme une ligne de la liste transverse de la console : le suffixe `Row` dit la vue, pas le modèle.'],
        CreditWalletResource::class => ['modeles' => [Agency::class], 'raison' => 'TCK-633 lot F — un espace vu par son portefeuille de crédits : le nom dit la vue, pas le modèle.'],
        AgencyDetailResource::class => [
            'modeles' => [Agency::class],
            'raison' => "Vue « détail » d'une agence pour l'admin — le suffixe `Detail` casse la convention.",
        ],
        UserDetailResource::class => [
            'modeles' => [User::class],
            'raison' => "Vue « détail » d'un utilisateur pour l'admin — le suffixe `Detail` casse la convention.",
        ],
        IncludedUserResource::class => [
            'modeles' => [User::class],
            'raison' => 'Le compte chargé par `include=user` sous une liste (TCK-693, P21.01), en projection fixe — le préfixe `Included` dit la vue, pas le modèle.',
        ],
        UserListResource::class => [
            'modeles' => [User::class],
            'raison' => "Vue « liste » d'un utilisateur pour l'admin — le suffixe `List` casse la convention.",
        ],
        GroupContextPropertyResource::class => [
            'modeles' => [Property::class],
            'raison' => 'Un bien auquel rattacher un groupe, vu par le sélecteur de la messagerie (TCK-576) — le nom dit le rôle, pas le modèle.',
        ],
        // TCK-2674 — deux modèles derrière une même forme.
        ReconciliationPendingPaymentResource::class => [
            'modeles' => [LeasePayment::class, BookingPayment::class],
            'raison' => 'TCK-2674 — un paiement à rapprocher (échéance de bail ou acompte de réservation) et sa ligne proposée — le nom dit la vue, pas le modèle.',
        ],
        PropertyModerationDetailResource::class => [
            'modeles' => [Property::class],
            'raison' => 'TCK-2672 — un bien soumis vu par la modération d\'agence, en entier avec sa liste de contrôle — le nom dit la vue, pas le modèle.',
        ],
        GroupContextLeaseResource::class => [
            'modeles' => [Lease::class],
            'raison' => 'Un bail auquel rattacher un groupe, vu par le sélecteur de la messagerie (TCK-576) — le nom dit le rôle, pas le modèle.',
        ],
        MessagingContactResource::class => [
            'modeles' => [User::class],
            'raison' => 'Une personne joignable, vue par le sélecteur de participants de la messagerie (TCK-565) — le nom dit le rôle, pas le modèle.',
        ],
        PropertyMapGeoJsonResource::class => [
            'modeles' => [Property::class],
            'raison' => 'Enveloppe un Property sous une Feature GeoJSON — le nom décrit le format de sortie, pas le modèle.',
        ],
        PropertySitemapResource::class => [
            'modeles' => [Property::class],
            'raison' => 'Enveloppe un Property sous les deux clés que le protocole sitemap attend '
                .'(`slug`, `updated_at`) — même écart de nommage que la GeoJSON juste au-dessus : '
                .'le suffixe décrit le FORMAT DE SORTIE, pas le modèle. Ajoutée par TCK-431 et '
                .'oubliée ici ; la garde de registre est le seul mécanisme qui l\'ait dit.',
        ],
        ServiceProviderDirectoryResource::class => [
            'modeles' => [ServiceProviderProfile::class],
            'raison' => 'Une ligne du carnet des prestataires d\'une agence, `metadata` réduite à ce que le front lit (TCK-904, P21.06) — '
                .'le nom dit la vue, et le modèle vit sous `Profiles\\`.',
        ],
        ServiceProviderAgencyCollaborationResource::class => [
            'modeles' => [ServiceProviderAgencyCollaboration::class],
            'raison' => 'Une collaboration du prestataire, l\'agence incluse par `AgencyResource` (TCK-1049, P61.02) — '
                .'le modèle vit sous `Profiles\\`, la convention ne le trouve pas.',
        ],
        AgentProfileResource::class => [
            'modeles' => [AgentProfile::class],
            'raison' => 'Le profil d\'agent rendu par `PATCH /api/profiles/{agent_profile}/suspend`, sans `metadata` (TCK-2045, P61.04) — '
                .'le modèle vit sous `Profiles\\`, la convention ne le trouve pas.',
        ],
        PropertyTagResource::class => [
            'modeles' => [Tag::class],
            'raison' => 'Une étiquette rattachée à un bien, sans son `pivot` (TCK-2045, P61.04) — le préfixe `Property` dit la vue, pas le modèle.',
        ],
        OwnerProfileResource::class => [
            'modeles' => [OwnerProfile::class],
            'raison' => 'Le profil de bailleur tel que le carnet de l\'agence le lit, identifiants masqués (TCK-601) — '
                .'le modèle vit sous `Profiles\\`, la convention ne le trouve pas.',
        ],
        ProfileResource::class => [
            'modeles' => [
                OwnerProfile::class,
                AgentProfile::class,
                AgencyAdminProfile::class,
                ServiceProviderProfile::class,
            ],
            'raison' => '« Profil » est POLYMORPHE : quatre tables distinctes, aucun modèle `Profile`. '
                .'Les quatre sont éprouvées, pas un représentant — le principe non négociable n°1 en '
                .'fait quatre contrats et non un. '
                .'La liste des sujets suit la liste des alias de `ActiveProfileResolver::TYPE_MAP` ; '
                .'elle ne la précède pas (`aliasFor()` LÈVE pour une classe absente de la carte). '
                .'Le profil courtier y a figuré, puis a quitté le code (TCK-495, ADR-0030).',
        ],
        // TCK-2663
        CreditBoostResource::class => [
            'modeles' => [PropertyBoost::class],
            'raison' => 'TCK-2663 — une mise en avant vue par la page Crédits, avec ses mesures : le préfixe `Credit` dit la vue, pas le modèle.',
        ],
        // TCK-2663
        CreditSuggestionResource::class => [
            'modeles' => [Property::class],
            'raison' => 'TCK-2663 — un bien à pousser, vu par la page Crédits : le nom dit la vue, pas le modèle.',
        ],
        // TCK-2609
        PublicInvitationPreviewResource::class => [
            'modeles' => [Invitation::class],
            'raison' => "TCK-2609 — l'aperçu public d'une invitation par son jeton (ADR-0094) : le nom dit la vue, pas le modèle.",
        ],
    ];

    /**
     * Les ressources qu'AUCUN modèle Eloquent n'adosse, et la forme du sujet qu'il faut leur
     * fabriquer à la main. Elles sont éprouvées comme les autres : {@see ResourceSubjects}
     * construit le sujet, le test lit la sortie.
     *
     * *Une ressource éprouvée vaut mieux qu'une ressource excusée* — d'où le fait que ce registre
     * ne soit pas une liste d'exemptions mais une liste de recettes.
     *
     * @var array<class-string, string>
     */
    public const SUJETS_SUR_MESURE = [
        MatchCandidateResource::class => 'Enveloppe un DTO `readonly` (`App\\Services\\Accounting\\MatchCandidate`), pas un modèle : construit par appel direct au constructeur.',
        ModerationItemResource::class => "Enveloppe un TABLEAU issu d'un `selectRaw` unifié — ses colonnes n'ont jamais traversé un cast Eloquent, elles arrivent en chaîne SQL brute. C'est la « cinquième forme » qui a fait décocher AC2.",
        AgencyProvisioningResource::class => "Enveloppe un tableau `{agency, admin}` de deux modèles déjà persistés : le sujet est le tableau, pas l'un des deux.",
        MediaResource::class => 'Enveloppe un `Spatie\\MediaLibrary\\…\\Media`, modèle d\'un paquet tiers sans factory : instancié à la main avec des attributs concrets (`getUrl()` exige `disk`, `id`, `file_name`).',
        DocumentVersionResource::class => 'Même sujet `Media` que ci-dessus, lu par ses `custom_properties` de version.',
        RadarAdvertiserRankingResource::class => 'TCK-2393 — un `RadarAdvertiser` vu par le classement : il exige les trois `withCount` du contrôleur (`listings_count`, `published_count`, `outreaches_count`), que la convention `<Modele>Resource` ne poserait pas.',
        // TCK-2630
        ConversationContextResource::class => 'TCK-2630 — enveloppe un objet `readonly` (`App\\Services\\Messaging\\ConversationThreadContext`) qui porte le bien, le bail, l\'intervention et la fiche CRM d\'un fil : construit par appel direct au constructeur.',

        // TCK-2640
        OwnerProfileDetailResource::class => 'TCK-2640 — enveloppe le TABLEAU de la fiche d\'un bailleur composé par `App\\Services\\Owners\\OwnerDirectory::detail()` (profil, relevé servi, dernier versement) : construit par ce même appel, sur un profil et un reversement versé.',

        // TCK-2786
        MaintenanceJournalEntryResource::class => 'TCK-2786 — une ligne `App\\Models\\Activity` du log `maintenance`, telle que la lit le contrôleur (`MaintenanceJournal::entriesOf()`, auteur chargé) : la convention `<Modele>Resource` ne la trouve pas, et une `Activity` nue n\'aurait ni événement, ni auteur, ni `from`/`to`. Écrite par `MaintenanceJournal::record()`.',

        // TCK-4012
        PayoutClawbackResource::class => 'TCK-4012 — enveloppe une ligne de `DB::table(\'payout_clawbacks\')` composée par `App\\Services\\Payout\\ReprisesEnCours::liste()` : aucun modèle, donc aucun cast, et `refunded_at` arrive en chaîne SQL brute. Lue par ce même appel.',
    ];

    /**
     * Les ressources qu'on n'a PAS su éprouver, et pourquoi.
     *
     * ⚠ **Ce registre est vide, et c'est un résultat mesuré le 2026-08-22, pas un oubli.** Les dix
     * ressources que TCK-327 pressentait non énumérables (cinq modèles sans factory, cinq
     * non-modèles) le sont toutes : les premières par `new Modele` non persisté, les secondes par
     * les recettes de {@see self::SUJETS_SUR_MESURE}.
     *
     * Il reste ÉCRIT, et gardé dans les deux sens, parce que sa raison d'être n'est pas de porter
     * des entrées : c'est d'être le seul endroit où une ressource peut légitimement échapper au
     * test. Sans lui, la seule issue pour une ressource récalcitrante serait de la retirer du
     * parcours en silence.
     *
     * @var array<class-string, string>
     */
    public const NON_ENUMERABLES = [];

    /** @var array<int,class-string>|null */
    private static ?array $cache = null;

    /**
     * Toute classe CONCRÈTE de `app/Http/Resources` — l'abstraite `BaseResource` exclue.
     *
     * @return array<int,class-string>
     */
    public static function toutes(): array
    {
        if (self::$cache !== null) {
            return self::$cache;
        }

        $classes = [];

        foreach (Finder::create()->files()->in(self::RESOURCES_PATH)->name('*.php') as $file) {
            $class = self::classFor($file);

            if ($class === null || ! class_exists($class)) {
                continue;
            }

            if ((new ReflectionClass($class))->isAbstract()) {
                continue;
            }

            $classes[] = $class;
        }

        sort($classes);

        return self::$cache = $classes;
    }

    /**
     * Les modèles qu'une ressource enveloppe : la convention `<Modele>Resource` d'abord,
     * {@see self::MODELES_EXPLICITES} ensuite. Vide si la ressource n'adosse aucun modèle.
     *
     * @return array<int,class-string>
     */
    public static function modelesPour(string $resource): array
    {
        if (isset(self::MODELES_EXPLICITES[$resource])) {
            return self::MODELES_EXPLICITES[$resource]['modeles'];
        }

        $court = preg_replace('/Resource$/', '', class_basename($resource));
        $modele = 'App\\Models\\'.$court;

        return class_exists($modele) ? [$modele] : [];
    }

    /**
     * Les ressources que le test doit éprouver : tout ce qui n'est pas inscrit
     * {@see self::NON_ENUMERABLES}.
     *
     * @return array<int,class-string>
     */
    public static function enumerables(): array
    {
        return array_values(array_filter(
            self::toutes(),
            fn (string $r) => ! array_key_exists($r, self::NON_ENUMERABLES),
        ));
    }

    /**
     * **Le contrôle qui empêche le dispositif de pourrir, dans les deux sens.**
     *
     * 1. une entrée de registre qui ne correspond plus à un fichier réel → anomalie (c'est le
     *    défaut que `EXCEPTIONS_JUSTIFIEES` de la garde statique attrape déjà : *une autorisation
     *    qui survit à son motif est le mécanisme par lequel une liste devient une passoire*) ;
     * 2. une ressource NOUVELLE que ni la convention, ni les modèles explicites, ni les recettes,
     *    ni les non-énumérables ne couvrent → anomalie. **C'est le point le plus important** :
     *    sans lui, ajouter une ressource sortirait du périmètre sans rien faire rougir ;
     * 3. une même ressource inscrite à deux registres, ou un modèle inscrit qui n'existe pas ;
     * 4. une raison écrite vide — une exemption sans motif n'en est pas une.
     *
     * @return array<int,string>
     */
    public static function anomaliesDuRegistre(): array
    {
        $toutes = self::toutes();
        $connues = array_flip($toutes);
        $anomalies = [];

        $registres = [
            'MODELES_EXPLICITES' => array_keys(self::MODELES_EXPLICITES),
            'SUJETS_SUR_MESURE' => array_keys(self::SUJETS_SUR_MESURE),
            'NON_ENUMERABLES' => array_keys(self::NON_ENUMERABLES),
        ];

        $vus = [];

        foreach ($registres as $nom => $cles) {
            foreach ($cles as $cle) {
                if (! isset($connues[$cle])) {
                    $anomalies[] = "{$nom} inscrit « {$cle} », qui n'est plus une ressource concrète de "
                        .'app/Http/Resources/. Une entrée qui survit à son fichier est le mécanisme par '
                        .'lequel un registre devient une passoire : la retirer.';

                    continue;
                }

                if (isset($vus[$cle])) {
                    $anomalies[] = "« {$cle} » est inscrit à la fois dans {$vus[$cle]} et dans {$nom} : "
                        .'un sujet, un registre.';
                }

                $vus[$cle] = $nom;
            }
        }

        foreach (self::MODELES_EXPLICITES as $resource => $entree) {
            if (trim($entree['raison']) === '') {
                $anomalies[] = "MODELES_EXPLICITES[{$resource}] n'écrit aucune raison.";
            }

            if ($entree['modeles'] === []) {
                $anomalies[] = "MODELES_EXPLICITES[{$resource}] ne nomme aucun modèle.";
            }

            foreach ($entree['modeles'] as $modele) {
                if (! class_exists($modele)) {
                    $anomalies[] = "MODELES_EXPLICITES[{$resource}] nomme « {$modele} », classe inexistante.";
                }
            }
        }

        foreach ([self::SUJETS_SUR_MESURE, self::NON_ENUMERABLES] as $registre) {
            foreach ($registre as $resource => $raison) {
                if (trim((string) $raison) === '') {
                    $anomalies[] = "« {$resource} » est inscrit sans raison écrite. Une exemption sans "
                        .'motif est une exemption qu\'on ne pourra jamais réexaminer.';
                }
            }
        }

        foreach ($toutes as $resource) {
            if (isset($vus[$resource])) {
                continue;
            }

            if (self::modelesPour($resource) !== []) {
                continue;
            }

            $anomalies[] = "« {$resource} » n'est adossée à AUCUN modèle par la convention "
                .'`<Modele>Resource`, et n\'est inscrite à aucun registre. Le dispositif ne peut donc '
                ."ni l'éprouver ni justifier de ne pas l'éprouver — et il ne se videra pas en silence. "
                .'Trois issues, dans cet ordre de préférence : lui donner une recette dans '
                .'ResourceSubjects + SUJETS_SUR_MESURE ; la déclarer dans MODELES_EXPLICITES si elle '
                .'enveloppe bien un modèle sous un autre nom ; l\'inscrire en NON_ENUMERABLES avec la '
                .'raison écrite de ce qui a empêché de l\'éprouver.';
        }

        sort($anomalies);

        return $anomalies;
    }

    /** @return class-string|null */
    private static function classFor(SplFileInfo $file): ?string
    {
        $root = realpath(self::RESOURCES_PATH);
        $path = $file->getRealPath() ?: $file->getPathname();

        if ($root === false || ! str_starts_with($path, $root)) {
            return null;
        }

        $relative = substr($path, strlen($root) + 1, -strlen('.php'));

        /** @var class-string $class */
        $class = 'App\\Http\\Resources\\'.str_replace(DIRECTORY_SEPARATOR, '\\', $relative);

        return $class;
    }
}
