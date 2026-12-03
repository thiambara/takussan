import { FileDePropositions } from '@/components/admin/super/FileDePropositions';
import { garderPageDeConsole } from '@/lib/navigation/garde-de-page-de-console-server';

/** TCK-633 (AC5, ADR-0062 §7) — les équipements saisis hors du catalogue. */
export default async function SuperAdminTagProposalsPage() {
  // TCK-3037 (ADR-0142 § 2) — avant toute lecture : sans le geste de la page, « Réservé » et rien de lu.
  const reservee = await garderPageDeConsole('/super-admin/tags/proposals');
  if (reservee) return reservee;
  return <FileDePropositions genre="tags" />;
}
