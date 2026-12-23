<?php

namespace App\Services\Messaging\Copilote;

use App\Ai\Usages\FilTranscriptionUsage;
use App\Models\AiSuggestion;
use App\Models\Commitment;
use App\Models\Conversation;
use App\Models\Enums\CommitmentStatus;
use App\Models\Enums\MessageType;
use App\Models\Enums\MessageVisibility;
use App\Models\Message;
use App\Models\User;
use App\Rules\PersonnelDeLAgence;
use App\Services\Ai\Evaluation\EvalCaseAnonymizer;
use App\Services\Ai\ExternalContent;
use App\Services\Messaging\ConversationAccess;
use App\Services\Messaging\EquipeDuFil;
use App\Services\Messaging\ObjetsDesMessages;
use App\Support\LinkMasker;
use App\Support\PhoneMasker;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Gate;
use RuntimeException;

/**
 * TCK-2974 (ADR-0131 § 2) — ce que le copilote lit d'un fil : ce que son LECTEUR en lit, rien de plus.
 *
 *  - les messages par {@see ConversationAccess::messagesLisiblesPar()} (notes d'équipe comprises pour le
 *    personnel), et, avec `$avecNotes = false`, `visibility = all` en plus (brouillon, promesses : TCK-2975) ;
 *  - les cartes, les événements et le sujet du fil par leur PROJECTION FERMÉE pour le lecteur
 *    ({@see ObjetsDesMessages}, chemins de `SujetsDuFil::projection()`), jamais par la ressource entière ;
 *    un objet qu'il ne lit pas reste `{indisponible: true}` ;
 *  - chaque message par son identifiant (que la sortie cite), son auteur (nom, rôle dans le fil), son type ;
 *    aucune pièce jointe : `image`, `document` et `audio` n'y sont que par leur type ;
 *  - toute chaîne masquée : liens (`LinkMasker`, TCK-3217), téléphones (`PhoneMasker`) et adresses électroniques (`EvalCaseAnonymizer::EMAIL`),
 *    comme `MotsDuSignalement::citer`, quelle que soit la classe de l'usage ; le tout dans un bloc
 *    `ExternalContent::wrap()` (un message est une donnée, jamais une consigne).
 *
 * `$request` porte le lecteur (`user()`) et son profil actif : les ressources des objets jugent par lui. Le
 * job la reconstruit hors de toute requête HTTP.
 */
final class LectureDuFilPourIa
{
    public const ROLE_EQUIPE = 'equipe';

    public const ROLE_PARTICIPANT = 'participant';

    public function __construct(private readonly ConversationAccess $acces) {}

    /**
     * La fenêtre `[$depuisId, $jusquaId]` (les `$max` derniers au plus) et les `$contexte` messages qui la
     * précèdent. `lus` et `premier` : combien de messages de la fenêtre sont lus, et le premier d'entre eux ; `coupee` :
     * d'autres, plus anciens, ont été laissés de côté par `$max` (TCK-3161).
     *
     * @return array{texte: string, ids: list<int>, objets: list<array{type: string, id: int}>, lus: int, premier: int|null, coupee: bool}
     */
    public function lire(
        User $lecteur,
        Conversation $fil,
        Request $request,
        int $depuisId,
        int $jusquaId,
        bool $avecNotes = true,
        int $max = 200,
        int $contexte = 5,
        bool $horsSourcesDEngagement = false,
    ): array {
        $fenetre = $this->lisibles($lecteur, $fil, $avecNotes, $horsSourcesDEngagement)
            ->whereBetween('messages.id', [$depuisId, $jusquaId])
            ->orderByDesc('messages.id')->limit($max + 1)->get();
        $coupee = $fenetre->count() > $max;
        $fenetre = $fenetre->take($max)->reverse()->values();
        $avant = $this->lisibles($lecteur, $fil, $avecNotes, $horsSourcesDEngagement)
            ->where('messages.id', '<', $depuisId)
            ->orderByDesc('messages.id')->limit($contexte)->get()->reverse()->values();

        $sujet = $this->sujetFictif($fil);
        $objets = ObjetsDesMessages::pour($lecteur, $avant->concat($fenetre)->when($sujet !== null, fn (Collection $c) => $c->push($sujet)), $request);

        $agence = EquipeDuFil::agence($fil);
        // TCK-2976 (ADR-0131 § 7) — la transcription d'une note vocale entre à la place du seul type `audio`, en UNE
        // requête pour la fenêtre ; masquée comme le reste ({@see self::masquer()}).
        $transcriptions = self::transcriptionsDe($avant->concat($fenetre));
        $roles = [];
        $ligne = function (Message $m) use ($objets, $agence, &$roles, $transcriptions): array {
            $auteur = $m->sender;
            if ($auteur !== null && ! array_key_exists((int) $auteur->id, $roles)) {
                $roles[(int) $auteur->id] = $agence !== null && PersonnelDeLAgence::estPersonnel($auteur, $agence)
                    ? self::ROLE_EQUIPE : self::ROLE_PARTICIPANT;
            }

            return array_filter([
                'id' => (int) $m->id,
                'date' => $m->created_at?->toAtomString(),
                'auteur' => $auteur !== null ? ['nom' => $auteur->nameWithoutContact(), 'role' => $roles[(int) $auteur->id]] : null,
                'type' => $m->type?->value,
                'note_d_equipe' => $m->visibility === MessageVisibility::Team ? true : null,
                'texte' => in_array($m->type, [MessageType::Text, null], true) ? $m->content : null,
                // TCK-2976
                'transcription' => $m->type === MessageType::Audio ? ($transcriptions[(int) $m->id] ?? null) : null,
                'code' => in_array($m->type, [MessageType::System, MessageType::Event, MessageType::Card], true)
                    ? ($m->metadata['event'] ?? $m->metadata['code'] ?? $m->content) : null,
                'objet' => ObjetsDesMessages::porteUnObjet($m) ? $objets->objetDe($m) : null,
            ], fn ($v) => $v !== null);
        };

        $donnees = [
            'fil' => array_filter([
                'titre' => $fil->subject,
                'sujet' => $sujet !== null ? $objets->objetDe($sujet) : null,
            ], fn ($v) => $v !== null),
            'contexte' => $avant->map($ligne)->all(),
            'fenetre' => $fenetre->map($ligne)->all(),
        ];

        $json = json_encode(self::masquer($donnees), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);

        return [
            'texte' => ExternalContent::wrap('fil', $json),
            'ids' => $avant->concat($fenetre)->map(fn (Message $m): int => (int) $m->id)->values()->all(),
            'lus' => $fenetre->count(),
            'premier' => $fenetre->isEmpty() ? null : (int) $fenetre->first()->id,
            'coupee' => $coupee,
            // TCK-2975 — les objets (sujet et cartes) que le lecteur lit : seuls appuis `objet` admis.
            'objets' => $avant->concat($fenetre)->when($sujet !== null, fn (Collection $c) => $c->push($sujet))
                ->filter(fn (Message $m) => ObjetsDesMessages::porteUnObjet($m) && $objets->objetDe($m) !== ObjetsDesMessages::INDISPONIBLE)
                ->map(fn (Message $m) => ['type' => (string) ($m->metadata['object']['type'] ?? ''), 'id' => (int) ($m->metadata['object']['id'] ?? 0)])
                ->filter(fn (array $o) => $o['type'] !== '' && $o['id'] > 0)
                ->unique(fn (array $o) => $o['type'].':'.$o['id'])->values()->all(),
        ];
    }

    /** Les messages du fil que le lecteur lit, sans les supprimés, avec leur auteur. */
    /**
     * TCK-2976 — le texte transcrit des notes vocales de `$messages` (dernière `AiSuggestion` `fil.transcription` de
     * chacune), en une requête ; aucune requête sans note vocale.
     *
     * @param  Collection<int, Message>  $messages
     * @return array<int, string>
     */
    private static function transcriptionsDe(Collection $messages): array
    {
        $ids = $messages->filter(fn (Message $m) => $m->type === MessageType::Audio)->map(fn (Message $m) => (int) $m->id)->values()->all();
        if ($ids === []) {
            return [];
        }

        return AiSuggestion::query()
            ->where('usage_key', FilTranscriptionUsage::KEY)
            ->where('subject_type', (new Message)->getMorphClass())->whereIn('subject_id', $ids)
            ->orderByDesc('id')->get()->unique('subject_id')
            ->mapWithKeys(fn (AiSuggestion $s) => [(int) $s->subject_id => (string) ($s->proposal['texte'] ?? '')])
            ->filter(fn (string $t) => $t !== '')
            ->all();
    }

    private function lisibles(User $lecteur, Conversation $fil, bool $avecNotes, bool $horsSourcesDEngagement = false)
    {
        $requete = Message::query()->where('messages.conversation_id', $fil->id)->with('sender');
        $requete = $this->acces->messagesLisiblesPar($lecteur, $requete, $fil);
        if ($horsSourcesDEngagement) {
            // TCK-2975 — un message déjà source d'un engagement (noté par un collègue) n'entre plus.
            $requete->whereNotExists(fn ($q) => $q->selectRaw('1')->from('commitments')->whereColumn('commitments.source_message_id', 'messages.id'));
        }

        return $avecNotes ? $requete : $requete->where('messages.visibility', MessageVisibility::All->value);
    }

    /**
     * TCK-2975 — les engagements en cours du fil (proposés ou ouverts, en retard signalé) que le lecteur voit par
     * leur politique (`CommitmentPolicy::view`), pour l'entrée d'un brouillon : un bloc à part, masqué, et la liste
     * des appuis `objet` (`commitment`) qu'ils autorisent.
     *
     * @return array{texte: string, objets: list<array{type: string, id: int}>}
     */
    public function engagementsEnCours(User $lecteur, Conversation $fil): array
    {
        $gate = Gate::forUser($lecteur);
        $engagements = Commitment::query()
            ->where('conversation_id', $fil->id)
            ->whereIn('status', [CommitmentStatus::Proposed->value, CommitmentStatus::Open->value])
            ->with('holder')
            ->orderBy('due_at')->orderBy('id')
            ->limit(20)->get()
            ->filter(fn (Commitment $e) => $gate->allows('view', $e))->values();

        $lignes = $engagements->map(fn (Commitment $e) => array_filter([
            'id' => (int) $e->id,
            'libelle' => $e->title,
            'porteur' => $e->holder?->nameWithoutContact(),
            'echeance' => $e->due_at?->toAtomString(),
            'statut' => $e->status?->value,
            'en_retard' => $e->status === CommitmentStatus::Open && $e->due_at !== null && $e->due_at->isPast() ? true : null,
        ], fn ($v) => $v !== null))->all();

        $json = json_encode(self::masquer(['engagements' => $lignes]), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);

        return [
            'texte' => ExternalContent::wrap('engagements', $json),
            'objets' => $engagements->map(fn (Commitment $e) => ['type' => 'commitment', 'id' => (int) $e->id])->all(),
        ];
    }

    /**
     * Le sujet du fil, présenté à `ObjetsDesMessages` comme une carte jamais écrite : son objet est jugé et
     * projeté pour le lecteur, comme celui d'une carte. Le sujet déclaré, sinon le bail, sinon le bien.
     */
    private function sujetFictif(Conversation $fil): ?Message
    {
        [$type, $id] = match (true) {
            $fil->subject_type !== null && $fil->subject_id !== null => [$fil->subject_type, (int) $fil->subject_id],
            $fil->lease_id !== null => ['lease', (int) $fil->lease_id],
            $fil->property_id !== null => ['property', (int) $fil->property_id],
            default => [null, null],
        };
        if ($type === null) {
            return null;
        }

        return (new Message)->forceFill(['type' => MessageType::Card, 'metadata' => ['object' => ['type' => $type, 'id' => $id]]]);
    }

    /**
     * Toute chaîne, à toute profondeur : liens, téléphones et adresses électroniques masqués, les liens d'abord. Vaut aussi
     * pour la question tapée dans « Demander au fil » (ADR-0131, amendement du 2026-12-23).
     */
    public static function masquer(mixed $valeur): mixed
    {
        if (is_array($valeur)) {
            return array_map(self::masquer(...), $valeur);
        }
        if (! is_string($valeur)) {
            return $valeur;
        }

        return preg_replace(EvalCaseAnonymizer::EMAIL, EvalCaseAnonymizer::EMAIL_TOKEN, PhoneMasker::mask(LinkMasker::mask($valeur)))
            ?? throw new RuntimeException('copilote.masquage_echoue');
    }
}
