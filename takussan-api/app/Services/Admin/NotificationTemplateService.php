<?php

namespace App\Services\Admin;

use App\Domain\Notifications\EditableNotificationEvents;
use App\Models\NotificationTemplate;
use App\Models\User;
use Illuminate\Validation\ValidationException;

class NotificationTemplateService
{
    public const LOCALES = ['fr', 'en', 'wo'];

    public function all(): array
    {
        return collect(EditableNotificationEvents::all())
            ->flatMap(fn (array $definition, string $event) => collect(EditableNotificationEvents::channels($event))
                ->map(fn (string $channel) => $this->get($event, $channel)))
            ->values()
            ->all();
    }

    public function get(string $event, string $channel): array
    {
        $this->ensureEditable($event, $channel);
        $definition = EditableNotificationEvents::get($event);
        $rows = NotificationTemplate::query()
            ->where('event', $event)
            ->where('channel', $channel)
            ->get()
            ->keyBy('locale');

        return [
            'event' => $event,
            'channel' => $channel,
            'name' => $definition['name'],
            'domain' => $definition['domain'],
            'placeholders' => $definition['placeholders'],
            'sample_data' => $definition['sample_data'],
            'is_active' => (bool) ($rows->first()?->is_active ?? true),
            // TCK-3058 — « Texte personnalisé » : un gabarit ACTIF existe pour ce couple, celui que
            // `renderActive()` préfère à `lang/`. `is_active` seul ne le dit pas : il vaut `true` sans ligne.
            'customized' => $rows->contains(fn (NotificationTemplate $row) => (bool) $row->is_active),
            'templates' => collect(self::LOCALES)
                ->mapWithKeys(fn (string $locale) => [
                    $locale => [
                        'subject' => $rows[$locale]->subject ?? $this->fallbackSubject($event, $channel, $locale),
                        'body' => $rows[$locale]->body ?? $this->fallbackBody($event, $channel, $locale),
                    ],
                ])
                ->all(),
        ];
    }

    public function update(string $event, string $channel, array $payload, User $actor): array
    {
        $this->ensureEditable($event, $channel);
        $templates = $payload['templates'] ?? [];
        $this->validateTemplates($event, $channel, $templates);

        // TCK-748 — seules les langues modifiées sont persistées. Une langue sans ligne et dont le
        // texte reçu est encore celui de `lang/{locale}` reste sans ligne : `renderActive()` la
        // laisse alors à la notification d'origine, au lieu d'une copie figée du texte de départ.
        $rows = NotificationTemplate::query()
            ->where('event', $event)
            ->where('channel', $channel)
            ->get()
            ->keyBy('locale');
        // TCK-2114 (P214.02) — `is_active` absent garde l'état que `get()` rend : un `PATCH` qui ne
        // portait que `templates` réactivait un gabarit coupé.
        $isActive = (bool) ($payload['is_active'] ?? $rows->first()?->is_active ?? true);

        foreach (self::LOCALES as $locale) {
            $row = $rows[$locale] ?? null;
            $data = $templates[$locale] ?? null;
            if ($data === null) {
                $row?->update(['is_active' => $isActive, 'updated_by_id' => $actor->id]);

                continue;
            }
            $subject = $data['subject'] ?? null;
            $body = (string) ($data['body'] ?? '');
            $untouched = (string) $subject === $this->fallbackSubject($event, $channel, $locale)
                && $body === $this->fallbackBody($event, $channel, $locale);
            // Désactiver un gabarit jamais modifié écrit la ligne `fr`, qui porte l'état.
            $carriesState = $locale === 'fr' && ! $isActive && $rows->isEmpty();
            if (! $row && $untouched && ! $carriesState) {
                continue;
            }
            NotificationTemplate::updateOrCreate(
                ['event' => $event, 'channel' => $channel, 'locale' => $locale],
                [
                    'subject' => $subject,
                    'body' => $body,
                    'is_active' => $isActive,
                    'updated_by_id' => $actor->id,
                ],
            );
        }

        activity('Admin')
            ->causedBy($actor)
            ->withProperties(['event' => $event, 'channel' => $channel])
            ->event('super_admin_notification_template_updated')
            ->log('Template de notification modifié');

        return $this->get($event, $channel);
    }

    /**
     * TCK-3058 — `$draft` porte la SAISIE de l'éditeur (`subject`, `body`, chacun facultatif) : une clé présente est
     * rendue à la place de la version enregistrée, une clé absente laisse la version enregistrée. Rien n'est écrit :
     * l'aperçu montre ce que `renderActive()` enverrait si l'on enregistrait maintenant.
     *
     * @param  array{subject?: ?string, body?: ?string}  $draft
     */
    public function preview(string $event, string $channel, string $locale, array $sampleData = [], array $draft = []): array
    {
        $detail = $this->get($event, $channel);
        $data = array_replace_recursive($detail['sample_data'], $sampleData);
        $template = $detail['templates'][$locale] ?? $detail['templates']['fr'];
        foreach (['subject', 'body'] as $field) {
            if (array_key_exists($field, $draft)) {
                $template[$field] = (string) ($draft[$field] ?? '');
            }
        }
        if ($draft !== []) {
            // Les bornes de l'enregistrement (variables connues, SMS ≤ 960) : l'erreur se lit sous le champ dès la saisie.
            $this->checkTemplate($event, $channel, $locale, $template);
        }

        return [
            'event' => $event,
            'channel' => $channel,
            'locale' => $locale,
            'subject' => $this->renderString((string) ($template['subject'] ?? ''), $data),
            'body' => $this->renderString((string) $template['body'], $data),
        ];
    }

    public function renderActive(string $event, string $channel, string $locale, array $data, array $fallback): array
    {
        $row = NotificationTemplate::query()
            ->where('event', $event)
            ->where('channel', $channel)
            ->where('locale', $locale)
            ->where('is_active', true)
            ->first();

        if (! $row) {
            return $fallback;
        }

        return [
            'subject' => $this->renderString((string) $row->subject, $data),
            'body' => $this->renderString($row->body, $data),
        ];
    }

    private function ensureEditable(string $event, string $channel): void
    {
        if (! EditableNotificationEvents::has($event)) {
            throw ValidationException::withMessages(['event' => 'notification_event_not_editable']);
        }
        if (! in_array($channel, EditableNotificationEvents::channels($event), true)) {
            throw ValidationException::withMessages(['channel' => 'notification_channel_not_editable']);
        }
    }

    private function validateTemplates(string $event, string $channel, array $templates): void
    {
        if (! isset($templates['fr']['body']) || trim((string) $templates['fr']['body']) === '') {
            throw ValidationException::withMessages(['templates.fr.body' => 'required']);
        }
        foreach ($templates as $locale => $template) {
            $this->checkTemplate($event, $channel, (string) $locale, (array) $template);
        }
    }

    /** Les bornes d'une langue d'un gabarit, communes à l'enregistrement et à l'aperçu de la saisie (TCK-3058). */
    private function checkTemplate(string $event, string $channel, string $locale, array $template): void
    {
        $allowed = EditableNotificationEvents::get($event)['placeholders'];
        foreach (['subject', 'body'] as $field) {
            $content = (string) ($template[$field] ?? '');
            preg_match_all('/{{\s*([a-zA-Z0-9_.]+)\s*}}/', $content, $matches);
            foreach ($matches[1] ?? [] as $placeholder) {
                if (! in_array($placeholder, $allowed, true)) {
                    throw ValidationException::withMessages(["templates.{$locale}.{$field}" => "unknown_placeholder:{$placeholder}"]);
                }
            }
            if ($channel === 'sms' && $field === 'body' && mb_strlen($content) > 960) {
                throw ValidationException::withMessages(["templates.{$locale}.body" => 'sms_too_long']);
            }
        }
    }

    /**
     * TCK-2718 — une variable rendue vide emporte l'espace qui la précède quand une ponctuation la
     * suit : « Bonjour {{ user.first_name }}, » rend « Bonjour, » pour un compte sans prénom
     * (TCK-2605), et non « Bonjour , ». Une valeur non vide, et le texte autour, restent tels quels.
     */
    private function renderString(string $template, array $data): string
    {
        return preg_replace_callback(
            '/(\h*){{\s*([a-zA-Z0-9_.]+)\s*}}(?=([,.!?:]?))/u',
            function (array $match) use ($data): string {
                $value = (string) data_get($data, $match[2], '');

                return $value === '' && $match[3] !== '' ? '' : $match[1].$value;
            },
            $template,
        ) ?? $template;
    }

    private function fallbackSubject(string $event, string $channel, string $locale): string
    {
        if ($channel === 'sms') {
            return '';
        }

        return $this->langText($event, 'subject', $locale);
    }

    private function fallbackBody(string $event, string $channel, string $locale): string
    {
        return $this->langText($event, 'body', $locale);
    }

    /**
     * TCK-748 — texte de départ lu dans `lang/{locale}/notifications.php`, et non plus du français
     * en dur pour les trois langues.
     */
    private function langText(string $event, string $field, string $locale): string
    {
        $key = "notifications.editable_templates.{$event}.{$field}";
        $text = __($key, [], $locale);

        return is_string($text) && $text !== $key ? $text : EditableNotificationEvents::get($event)['name'];
    }
}
