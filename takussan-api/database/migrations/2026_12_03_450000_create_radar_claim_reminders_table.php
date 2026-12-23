<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * TCK-3063 (ADR-0143) — les relances de réclamation : un texte fixe (`reclamation.v1`) qui renvoie à l'annonceur le lien du
 * message d'accord (`radar_outreach_id`), sans le renouveler. Une table voisine de `radar_outreaches`, et non une ligne de
 * plus : un message envoyé sans issue y entrerait dans les files « en attente » et « à relancer », dans le verrou d'une
 * réponse non tranchée et dans la purge des brouillons — une relance de réclamation n'attend aucune réponse.
 *
 * Le texte ne porte aucune donnée personnelle (ni nom ni numéro : la formule est fixe, le lien est un jeton signé) ; la
 * purge d'ADR-0077 §9 n'a donc rien à y effacer.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('radar_claim_reminders', function (Blueprint $table) {
            $table->id();
            // restrictOnDelete, comme les messages : la trace d'un envoi ne disparaît pas avec son annonceur.
            $table->foreignId('radar_advertiser_id')->constrained('radar_advertisers', 'id', 'radar_claim_reminders_advertiser_fk')->restrictOnDelete();
            // Le message d'accord dont le lien est renvoyé : « par accord », les deux relances au plus se comptent sur lui.
            $table->foreignId('radar_outreach_id')->constrained('radar_outreaches', 'id', 'radar_claim_reminders_outreach_fk')->restrictOnDelete();
            $table->string('version', 30);
            $table->string('locale', 5);
            // Le texte EXACT envoyé (lien `wa.me` ou gabarit hydraté) : composé par `ConsentMessageComposer::claimReminder()`.
            $table->text('message');
            $table->string('channel', 30)->default('whatsapp_manual');
            $table->string('provider_message_id', 128)->nullable();
            $table->string('provider_status', 20)->nullable();
            $table->timestamp('sent_at');
            $table->foreignId('sent_by_id')->nullable()->constrained('users', 'id', 'radar_claim_reminders_sent_by_fk')->nullOnDelete();
            $table->timestamps();

            $table->index(['radar_advertiser_id', 'sent_at'], 'radar_claim_reminders_advertiser_idx');
            $table->index('radar_outreach_id', 'radar_claim_reminders_outreach_idx');
            $table->index('sent_by_id', 'radar_claim_reminders_sent_by_idx');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('radar_claim_reminders');
    }
};
