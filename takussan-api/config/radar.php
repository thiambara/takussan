<?php

use App\Services\Radar\Crawl\CoinafriqueAdapter;
use App\Services\Radar\Crawl\ExpatDakarAdapter;
use App\Services\Radar\Similarity\EmbeddingTextSimilarity;
use App\Services\Radar\Similarity\TrigramTextSimilarity;

/*
|--------------------------------------------------------------------------
| Radar — ADR-0077
|--------------------------------------------------------------------------
| Squelette posé par TCK-2386 (les données) ; la lecture d'URL, les bornes et les captures s'y
| ajoutent avec leurs tâches. Seules les clés de l'empreinte se lisent dans l'environnement
| (TCK-2414), déclarées dans `.env.example` et `.env.docker` (`scripts/check-env-parity.mjs`).
*/

return [

    // ADR-0077 §9, TCK-2414 — la clé de l'empreinte (HMAC) du numéro d'un annonceur qui a dit STOP.
    // Vide : `RadarPhone` la dérive de `app.key`, et une rotation d'`APP_KEY` sans `APP_PREVIOUS_KEYS`
    // rend les refus méconnaissables (le numéro en clair est purgé). À poser avant la production ;
    // la sonde de santé `radar_phone_key` la réclame hors `local`. Elle ne tourne qu'avec l'ancienne
    // valeur gardée dans `phone_hmac_previous_keys`, puis `php artisan radar:rehash-phones`.
    'phone_hmac_key' => env('RADAR_PHONE_HMAC_KEY'),

    // TCK-2414 — les clés précédentes, séparées par des virgules : une lecture y reconnaît encore un
    // refus. Une ancienne clé ne se retire JAMAIS : un refus purgé ne dit pas sous quelle clé il a été écrit (ADR-0082).
    'phone_hmac_previous_keys' => array_values(array_filter(array_map('trim', explode(',', (string) env('RADAR_PHONE_HMAC_PREVIOUS_KEYS', ''))))),

    // ADR-0077 §9 — la purge : le texte brut, les captures et le téléphone d'une annonce jamais
    // publiée s'effacent 90 jours après la collecte.
    'purge_after_days' => 90,

    // TCK-2391 (ADR-0077 §9, `privacy.ts` § 6) — la preuve d'un accord confirmé est conservée tant que les annonces
    // qu'elle couvre sont en ligne, puis ce nombre d'années à compter de leur retrait (`radar_consents.offline_since`).
    // Lu par `App\Services\Radar\RadarPurger`, et nulle part ailleurs.
    'consent_retention_years' => 3,

    // ADR-0077 §10 — la lecture d'une URL : polie (délai par domaine, `robots.txt`, User-Agent qui
    // se nomme) et protégée (SSRF, redirections suivies à la main, corps et délais bornés). Lue par
    // `App\Services\Radar\UrlFetcher` et `HtmlCleaner`.
    'fetch' => [
        // Délai minimal entre deux lectures d'un même domaine, en secondes.
        'min_delay_seconds' => 5,
        'timeout_seconds' => 10,
        'connect_timeout_seconds' => 5,
        // Délai TOTAL d'une lecture, tous sauts et `robots.txt` compris : au-delà, `radar.fetch.timeout`.
        // Sous le `$timeout` du job (85 s), pour que la lecture finisse avant que le worker ne le tue.
        'total_timeout_seconds' => 45,
        // Redirections suivies au plus, chacune contrôlée comme l'URL de départ.
        'max_redirects' => 3,
        // Corps lu au plus (en-tête `Content-Length` et octets reçus) : 2 Mo.
        'max_bytes' => 2_000_000,
        // Texte nettoyé gardé au plus, en caractères.
        'max_text_chars' => 20_000,
        'user_agent' => 'TakussanRadar/1.0 (+https://takussan.com)',
        // Durée de vie du `robots.txt` d'un domaine en cache : un jour.
        'robots_cache_seconds' => 86_400,
    ],

    // ADR-0077 §2 — la saisie par l'opérateur (`StoreRadarListingRequest`) : une seule des trois
    // entrées par envoi. Une liste d'URL, un texte collé, ou des captures d'écran.
    'intake' => [
        'max_urls' => 20,
        'max_url_length' => 2_048,
        'text_min_chars' => 20,
        'text_max_chars' => 20_000,
    ],

    // ADR-0077 §2, §9 — les captures : images seulement (type relu dans le contenu, pas dans le nom),
    // nombre et taille bornés. Réencodées à la saisie (`RadarListingIntake`) : l'EXIF — position GPS
    // comprise — ne survit pas ; l'empreinte SHA-256 de l'original reste en propriété du média.
    'captures' => [
        'max_files' => 10,
        'max_kilobytes' => 8_192,
        'mimes' => ['image/jpeg', 'image/png', 'image/webp'],
        // Bornes de PIXELS, lues dans l'en-tête avant tout décodage : un PNG uni de 20 000 × 20 000
        // pèse quelques centaines de Ko mais demanderait ~1,6 Go à GD. Une longue capture défilée
        // de téléphone (1080 × 15 000, 16 Mpx) passe. 24 Mpx ≈ 96 Mo en truecolor, ×2 quand le
        // décodeur réoriente un JPEG (balise EXIF Orientation) : sous le `memory_limit` de 256M
        // (`docker/php.ini`), où la libgd embarquée compte ses allocations.
        'max_side' => 20_000,
        'max_pixels' => 24_000_000,
    ],

    // TCK-2387 (ADR-0054) — les photos source d'une annonce-URL : lues à la volée pour en calculer
    // l'empreinte, jamais conservées. Octets et pixels bornés AVANT le décodage (bombe de
    // décompression), selon le même raisonnement mémoire que `captures`.
    'photos' => [
        // Photos tentées au plus par annonce, dans l'ordre de `photo_urls`.
        'max_per_listing' => 10,
        // Corps lu au plus, par photo : 5 Mo.
        'max_bytes' => 5_000_000,
        'mimes' => ['image/jpeg', 'image/png', 'image/webp', 'image/gif'],
        'max_side' => 12_000,
        'max_pixels' => 24_000_000,
        // Durée d'un passage du calcul : au-delà, il s'arrête et le reste se reprend au passage suivant.
        'pass_budget_seconds' => 30,
        // TCK-2389 — la réserve de photos d'une annonce après l'accord (lues ou déposées) : au plus 20.
        'reserve_max' => 20,
    ],

    // TCK-2389 (revue finale, I2) — « Publier pour lui » copie chaque photo de la réserve et encode sa vignette DANS sa
    // transaction, sous le `max_execution_time` de 60 s (temps d'horloge, image ZTS) : un travail non borné meurt sans rien
    // défaire des fichiers déjà écrits. `max_photos` borne la SOMME des réserves des annonces demandées en une requête ;
    // au-delà, 422 `radar.publish.too_many_photos` avant la moindre écriture, et l'aperçu annonce le plafond.
    // 30 photos : ~1 annonce bien garnie ×1,5 — à resserrer ou relâcher sur une mesure de la préproduction.
    // ⚠ Invariant : `max_photos` >= `photos.reserve_max` (20), sinon une annonce à réserve pleine ne se publierait jamais seule ;
    // tenu par `RadarPublisherPhotosTest::test_le_plafond_de_publication_laisse_passer_une_reserve_pleine`.
    'publish' => [
        'max_photos' => 30,
    ],

    // ADR-0077 §5 — les bornes de vraisemblance d'une extraction, lues par
    // `App\Services\Radar\ExtractionNormalizer`. Hors bornes : drapeau `out_of_bounds` et confiance
    // `low` ; la valeur reste, l'humain tranche. Montants en XOF, bornes incluses.
    // Loyers hebdomadaire et annuel : sans borne propre, ils se déduisent du loyer mensuel au
    // prorata (× 12/52 et × 12), arrondis à l'unité — une seule paire de chiffres à tenir.
    'bounds' => [
        'rent' => [
            'monthly' => ['min' => 15_000, 'max' => 20_000_000],
            'daily' => ['min' => 5_000, 'max' => 1_000_000],
        ],
        'sale' => ['min' => 1_000_000, 'max' => 10_000_000_000],
        'surface_m2' => ['min' => 5, 'max' => 100_000],
        'bedrooms' => ['min' => 0, 'max' => 30],
        'bathrooms' => ['min' => 0, 'max' => 20],
    ],

    // TCK-2388 (ADR-0077 §4, plan écran 4) — les relances (décision 4, porteur 2026-10-28). Un message envoyé sans issue
    // depuis `after_days` jours entre dans la file « à relancer » ; une relance est un nouveau message sur les
    // mêmes annonces ; après `max` relances sans réponse, la file propose « sans réponse » et une relance de
    // plus est refusée. Lu par `RadarFollowUps` et `RadarOutreachWorkflow`, et nulle part ailleurs.
    'follow_ups' => [
        'after_days' => 3,
        'max' => 2,
    ],

    // TCK-2390 (ADR-0077 §3) — le lien de réclamation des messages (`App\Services\Radar\ClaimLinks`) : il sert
    // `link_ttl_days` jours depuis son émission (le `created_at` du message d'accord, l'heure de composition du second
    // message), puis rend 410. Un STOP ou une révocation le tue avant, quelle que soit sa date.
    // TCK-2511 — `demand_min_searches` : la page de réclamation dit combien de recherches des 30 derniers jours visent le
    // quartier de ses annonces (`App\Services\Radar\ClaimDemand`, journal d'ADR-0088) ; sous ce seuil, rien (`null`).
    'claim' => [
        'link_ttl_days' => 30,
        'demand_min_searches' => 50,
        // TCK-3063 (ADR-0143 §4) — « Relancer la réclamation » : au plus `reminder_max` relances par message d'accord, à
        // `reminder_after_days` jours d'écart au moins (la première n'attend pas). Le lien n'est pas renouvelé. Lu par
        // `App\Services\Radar\RadarClaimReminders`, et nulle part ailleurs.
        'reminder_max' => 2,
        'reminder_after_days' => 7,
    ],

    // TCK-2392 (ADR-0077 §10) — la collecte automatique. ÉTEINTE par défaut : chaque site a sa ligne dans
    // `radar_crawl_sources` (créée `enabled = false`), que le porteur allume depuis la console. Ici, les adaptateurs et les
    // bornes ; la fréquence et le nombre de pages de chaque site vivent dans sa ligne (défauts ci-dessous). Lu par
    // `App\Services\Radar\Crawl\RadarCrawlSources`, `RadarCrawler` et `RadarCrawlScheduler`.
    'crawl' => [
        'sites' => [
            'expat_dakar' => ['adapter' => ExpatDakarAdapter::class, 'start_url' => 'https://www.expat-dakar.com/immobilier'],
            'coinafrique' => ['adapter' => CoinafriqueAdapter::class, 'start_url' => 'https://sn.coinafrique.com/categorie/immobilier'],
        ],
        'default_frequency_minutes' => 360,
        // Bornes de la console : pas plus d'un passage par heure, pas plus de 20 pages par passage (le job vit sur la file
        // longue, `$timeout` 1500 s : 20 pages à 45 s de lecture au pire, plus le créneau de 5 s entre deux, tiennent dedans).
        'min_frequency_minutes' => 60,
        'max_frequency_minutes' => 10_080,
        'default_max_pages' => 5,
        'max_pages_limit' => 20,
        // Le créneau du domaine pris (une extraction lit la page d'une annonce du même site) : le passage attend, au plus
        // ce nombre de fois par page, puis s'arrête (`radar.crawl.domain_busy`).
        'busy_waits' => 6,
        // Temps de travail d'un passage : au-delà, il s'arrête proprement (`radar.crawl.time_budget`), sous le `$timeout`.
        'time_budget_seconds' => 1200,
        // Un passage encore `queued` ou `running` après ce délai est perdu (worker tué, file arrêtée) : `radar:crawl` le
        // clôt en `failed`, sinon il bloquerait le site pour toujours (un seul passage actif par site).
        'stale_after_minutes' => 60,
        // TCK-2438 (ADR-0080, amendement) — les URL de départ réglées dans la console (`radar_crawl_sources.start_urls`), à
        // la place du `start_url` de chaque site ci-dessus, qui reste le défaut d'une source qui n'en règle aucune. Au plus ce
        // nombre par site, chacune au plus de cette longueur ; https, sur un hôte que l'adaptateur déclare
        // (`RadarSiteAdapter::startHosts()`). Le plafond de pages et le budget de temps restent ceux du passage entier.
        'max_start_urls' => 10,
        'start_url_max_length' => 500,
        // TCK-2467 (ADR-0087 §4) — une source réglée `sitemap` connaît tout l'inventaire du site en quelques requêtes : au
        // plus ce nombre d'URL NEUVES saisies par passage (les plus récentes d'abord), le reste attend le passage suivant.
        // C'est la borne du coût d'extraction d'un passage ; une annonce déjà connue est observée sans compter ici.
        'max_new_per_run' => 200,
        // Revue adverse du 2026-11-04 (D4) — au plus ce nombre de RELECTURES (`RefreshRadarListing`, une page chacune, sur
        // le créneau du domaine) mises en file par un passage, les `lastmod` les plus récents d'abord. Le reste attend le
        // passage suivant : sa référence (`source_lastmod`) n'a pas avancé. Sans borne, un site qui date toutes ses annonces
        // du jour tiendrait le domaine des heures (≈ 3 350 annonces × 5 s), et les passages suivants le trouveraient pris.
        'max_refresh_per_run' => 300,
    ],

    // TCK-2392 — le quatrième signal de rapprochement, la similarité de texte (`RadarMatcher::SIGNAL_TEXT`). Un pilote
    // remplaçable. `embeddings` (TCK-2423) retombe sur `trigram` sans clé, sans refus de l'entraînement déclaré ou sans table :
    // sans les deux variables, rien ne change. `trigram` (`pg_trgm`) ne demande aucun fournisseur.
    // `threshold` ≥ 0,3 : le préfiltre `%` de `pg_trgm` (seuil par défaut 0,3) ne rend rien en dessous.
    'similarity' => [
        'driver' => env('RADAR_SIMILARITY_DRIVER') ?: 'embeddings',
        'drivers' => [
            'trigram' => TrigramTextSimilarity::class,
            'embeddings' => EmbeddingTextSimilarity::class,
        ],
        'threshold' => 0.5,
        // Au-delà, le signal est `medium` ; en deçà, `low`. Jamais `high` seul : un texte type se recopie d'une annonce à l'autre.
        'close' => 0.8,
        // TCK-2423 — la similarité cosinus n'est pas sur l'échelle des trigrammes : deux textes immobiliers en français se
        // ressemblent déjà par le sens. ⚠ AUCUNE MESURE RÉELLE : ces seuils sont un point de départ, à régler sur de vraies
        // annonces. Une erreur ne fait que montrer ou cacher un rapprochement à l'opérateur, jamais `high` seul.
        'embeddings' => [
            'threshold' => 0.8,
            'close' => 0.9,
            // Doit être une sortie du modèle (`config/ai.php` ; relevé pour la série 4 de Voyage : 256, 512, 1024, 2048). La changer fait recalculer chaque annonce.
            'dimension' => 1024,
            // Annonces d'un balayage (`radar:embed-listings`, toutes les 15 min). 100 textes de 1 000 caractères au plus.
            'batch' => 100,
            // Après un refus ou une panne, plus aucun balayage pendant cette durée.
            'cooldown_minutes' => 60,
        ],
    ],

    // TCK-2392 (ADR-0080) — la fusion automatique des doublons entre sites (`RadarAutoMerge`). ÉTEINTE par défaut : les
    // rapprochements restent montrés, rien n'est fusionné sans l'opérateur, tant que le porteur ne l'a pas allumée après
    // l'avoir mesurée sur de vraies annonces.
    'merge' => [
        'auto' => (bool) env('RADAR_MERGE_AUTO', false),
    ],

    // TCK-2393 (ADR-0083 §4) — la disparition d'une annonce source (`RadarSourceWatch`). Elle se conclut de ce nombre de
    // passages complets (`reached_end`) d'affilée sans la revoir : un seul ne suffit pas, la liste glisse pendant la lecture.
    // 1 rend le comportement d'un seul passage ; plus haut, la détection est plus lente et plus sûre.
    'observe' => [
        'confirm_runs' => 2,
        // TCK-2432 — le délai, en jours, laissé au titulaire d'un bien publié pour dire s'il est toujours disponible, après
        // quoi l'équipe reçoit une PROPOSITION de retrait (`radar_withdrawal_proposed`). Jamais de retrait automatique.
        'owner_answer_days' => 7,
        // TCK-2432 — un site ne compte ses annonces « en ligne » (et ne retient la question au titulaire) que s'il est allumé et
        // qu'un passage complet y a commencé depuis ce nombre de jours, ou depuis sa fréquence × `confirm_runs` si elle est
        // plus longue. 3 jours : la fréquence par défaut (`crawl.default_frequency_minutes`, 6 h) × `confirm_runs` (2) fait
        // 12 h ; 3 jours absorbent six passages complets manqués d'affilée. Trop court, la question part plus tôt — sans
        // dommage ; trop long, un site éteint retient la question d'autant.
        'online_horizon_days' => 3,
    ],

    // TCK-2406 (décision du porteur à prendre, avec l'avocat) — la matière collectée d'une annonce PUBLIÉE (texte brut, adresse
    // de la source, extraction, réserve, captures), puis le numéro en clair de son annonceur, s'effacent avec la preuve de
    // l'accord : `consent_retention_years` après le retrait du dernier bien. Éteint : la lettre d'ADR-0077 §9 et de `privacy.ts`
    // § 6 ne purge que l'annonce jamais publiée. L'allumer change l'une et l'autre, dans la même PR (VERSION_DOCUMENTS avance).
    // Lu par `App\Services\Radar\RadarPurger`, et nulle part ailleurs.
    'purge_published_material' => false,

    // TCK-2431 (ADR-0083, amendement) — les compteurs anonymes quotidiens par nature (`radar_nature_counts`). ÉTEINTS par
    // défaut : la différence entre le compte d'un jour et celui du lendemain, avec la date du STOP gardée
    // (`do_not_contact_at`), rend la nature présumée d'un annonceur qui a dit STOP — ce que `privacy.ts` § 6 ne promet pas
    // (« ne subsiste qu'une empreinte »). Le porteur ne l'allume qu'après l'avis juridique de TCK-2434 (grain, arrondi ou
    // bruit). Éteints, `radar:count-natures` et la purge n'écrivent rien ; l'observatoire le dit. Lu par
    // `App\Services\Radar\Observatory\RadarNatureCounter`.
    'nature_counts' => [
        'enabled' => (bool) env('RADAR_NATURE_COUNTS', false),
    ],

    // TCK-2468 (ADR-0087 §5) — les cibles : ce que l'opérateur (ou la demande, TCK-2470) cherche, et qui borne ce qu'une
    // source ciblée saisit. Au plus `max_active` cibles actives, toutes origines : au-delà, 422 `radar.targets.too_many`.
    // Lu par `App\Services\Radar\Targets\RadarTargets` et `RadarTargetCriteria`, et nulle part ailleurs.
    'targets' => [
        'max_active' => 50,
        // Bornes d'une cible : éléments par liste de critères, longueur d'un nom de ville ou de quartier, fraîcheur.
        'max_list_items' => 30,
        'max_place_length' => 80,
        'max_age_days' => 365,
        // TCK-2470 (ADR-0087 §6) — au plus `max_demand` cibles `demand` actives : une création proposée par l'usage
        // `radar.cibles` au-delà est écartée (`radar.demand.too_many`). Lu par `RadarDemandCurator`, et nulle part ailleurs.
        'max_demand' => 20,
    ],

    // TCK-2394 (ADR-0077, lot 4) — la relance d'activation d'un compte créé pour l'annonceur
    // (`App\Services\Radar\RadarActivationReminders`, et nulle part ailleurs). Elle cite les chiffres d'une période :
    // depuis la dernière relance envoyée, sinon depuis la mise en ligne ; elle ne part qu'une fois cette période longue de
    // `min_interval_days` jours — chaque relance couvre ainsi au moins une semaine. 0 : dès la mise en ligne (décision
    // autonome, à revoir avec le porteur).
    'activation' => [
        'min_interval_days' => 7,
    ],

];
