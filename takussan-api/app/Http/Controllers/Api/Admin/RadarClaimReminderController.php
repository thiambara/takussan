<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\Admin\RadarClaimReminderRequest;
use App\Http\Resources\Bases\BaseResource;
use App\Models\RadarAdvertiser;
use App\Services\Radar\RadarClaimReminders;
use Illuminate\Http\JsonResponse;

/**
 * TCK-3063 (ADR-0143) — « Relancer la réclamation » : l'aperçu (texte fixe, lien `wa.me`, blocages, relances envoyées et
 * prochaine possible), puis l'envoi — « J'ai envoyé » ou par l'API. Gardés par `super-admin` +
 * `platform-can:platform.radar.operate` (`routes/api/admin-radar.php`) : le `support` relance, il ne publie pas
 * (ADR-0047). L'envoi exige la prise en charge de l'annonceur.
 */
class RadarClaimReminderController extends Controller
{
    public function show(RadarAdvertiser $advertiser, RadarClaimReminders $reminders): JsonResponse
    {
        return $this->json(['data' => $reminders->preview($advertiser)]);
    }

    public function store(RadarClaimReminderRequest $request, RadarAdvertiser $advertiser, RadarClaimReminders $reminders): JsonResponse
    {
        $sent = $reminders->send($advertiser, $request->channel(), $request->user());

        return $this->json([
            'data' => $sent['preview'] + ['sent' => [
                'id' => $sent['reminder']->id,
                'channel' => $sent['reminder']->channel->value,
                'provider_status' => $sent['reminder']->provider_status,
                'sent_at' => BaseResource::instantOnWire($sent['reminder']->sent_at),
            ]],
        ], 201);
    }
}
