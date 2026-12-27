#!/usr/bin/env node
/**
 * Garde des TRANSPORTS DE COURRIEL : chaque mailer de `takussan-api/config/mail.php` dont l'implémentation
 * vit dans un paquet a ce paquet dans `composer.lock`, hors `packages-dev` — TCK-352.
 *
 * Le défaut a été réel : `resend` était configuré et choisi, son paquet absent. L'API démarrait, et chaque
 * courriel mourait dans la file sur « Class "Resend" not found » : 36 échecs que personne ne lisait.
 *
 * La liste des mailers est LUE dans la configuration. Seule la correspondance transport → paquet est écrite
 * ici, puisque rien dans le dépôt ne la porte ; un transport inconnu fait échouer, il n'est pas supposé bon.
 *
 * Vérifie aussi que `MAIL_MAILER`, dans chaque gabarit livré et dans `docs/infra/prod-drivers.json`, nomme un
 * mailer déclaré, et que `failover`/`roundrobin` n'en citent pas d'autre.
 *
 * Usage :
 *   node scripts/check-mail-transport.mjs            # sort en 1 au moindre écart
 *   node scripts/check-mail-transport.mjs --report   # + l'inventaire
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const REPORT = process.argv.includes('--report');
const lire = (chemin) => readFileSync(join(ROOT, chemin), 'utf8');

/** Transport → paquet qui l'implémente ; `null` : fourni par laravel/framework et symfony/mailer. */
const PAQUETS = {
  smtp: null, sendmail: null, log: null, array: null, failover: null, roundrobin: null,
  resend: 'resend/resend-php',
  ses: 'aws/aws-sdk-php',
  'ses-v2': 'aws/aws-sdk-php',
  postmark: 'symfony/postmark-mailer',
  mailgun: 'symfony/mailgun-mailer',
};

/** Les gabarits qui choisissent un mailer ; `.env` et l'onglet de Dokploy sont hors dépôt. */
const GABARITS = [
  'takussan-api/.env.example',
  'takussan-api/.env.docker',
  'deploy/takussan/.env.smoke.example',
  'deploy/takussan/env.api.production.example',
];

/** Le bloc `[ … ]` qui suit `'cle' =>`, crochets équilibrés. */
function bloc(php, cle) {
  const debut = php.search(new RegExp(`'${cle}'\\s*=>\\s*\\[`));
  if (debut < 0) return null;
  const ouvre = php.indexOf('[', debut);
  for (let i = ouvre, n = 0; i < php.length; i += 1) {
    if (php[i] === '[') n += 1;
    if (php[i] === ']' && (n -= 1) === 0) return php.slice(ouvre + 1, i);
  }
  return null;
}

const php = lire('takussan-api/config/mail.php').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const mailers = bloc(php, 'mailers');
const noms = mailers ? [...mailers.matchAll(/^ {8}'([a-z0-9_-]+)'\s*=>\s*\[/gm)].map((m) => m[1]) : [];
if (noms.length === 0) {
  console.error('✗ aucun mailer lu dans takussan-api/config/mail.php — la garde ne sait plus lire sa source.');
  process.exit(1);
}

const verrou = JSON.parse(lire('takussan-api/composer.lock'));
const installes = new Set(verrou.packages.map((p) => p.name));
const ecarts = [];

for (const nom of noms) {
  const corps = bloc(mailers, nom) ?? '';
  const transport = corps.match(/'transport'\s*=>\s*'([^']+)'/)?.[1];
  if (!transport || !(transport in PAQUETS)) {
    ecarts.push(`mailer « ${nom} » : transport « ${transport ?? 'illisible'} » inconnu de la garde — l'ajouter à PAQUETS avec son paquet.`);
    continue;
  }
  const paquet = PAQUETS[transport];
  if (paquet && !installes.has(paquet)) {
    ecarts.push(`mailer « ${nom} » : ${paquet} absent des paquets de production de composer.lock — chaque envoi mourrait dans la file.`);
  }
  for (const [, cite] of (bloc(corps, 'mailers') ?? '').matchAll(/'([^']+)'/g)) {
    if (!noms.includes(cite)) ecarts.push(`mailer « ${nom} » : cite « ${cite} », que config/mail.php ne déclare pas.`);
  }
  if (REPORT) console.log(`  ${nom.padEnd(12)} ${transport.padEnd(12)} ${paquet ?? 'fourni par le framework'}`);
}

const choix = [];
for (const fichier of GABARITS) {
  if (!existsSync(join(ROOT, fichier))) {
    ecarts.push(`${fichier} est introuvable.`);
    continue;
  }
  const valeur = lire(fichier).match(/^MAIL_MAILER=["']?([^"'\s#]*)/m)?.[1];
  if (!valeur) ecarts.push(`${fichier} : MAIL_MAILER absent ou vide.`);
  else choix.push([fichier, valeur]);
}
const drivers = 'docs/infra/prod-drivers.json';
(function parcourir(noeud, ou) {
  if (!noeud || typeof noeud !== 'object') return;
  if (noeud.MAIL_MAILER) choix.push([`${drivers} (${ou})`, noeud.MAIL_MAILER.valeur ?? '']);
  for (const [cle, enfant] of Object.entries(noeud)) parcourir(enfant, noeud.nom ?? (cle === 'drivers' ? ou : cle));
})(JSON.parse(lire(drivers)), '');
if (!choix.some(([ou]) => ou.startsWith(drivers))) ecarts.push(`${drivers} : aucun MAIL_MAILER lu.`);
for (const [ou, valeur] of choix) {
  if (!noms.includes(valeur)) ecarts.push(`${ou} : MAIL_MAILER=${valeur || '(vide)'}, que config/mail.php ne déclare pas.`);
  if (REPORT) console.log(`  ${valeur.padEnd(12)} choisi par ${ou}`);
}

if (ecarts.length) {
  console.error(`✗ ${ecarts.length} transport(s) de courriel hors d'état de partir :`);
  for (const e of ecarts) console.error(`  · ${e}`);
  process.exit(1);
}
console.log(`✓ ${noms.length} mailers de config/mail.php résolubles, ${choix.length} environnements en choisissent un déclaré.`);
