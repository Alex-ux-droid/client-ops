import { latestAudit, listPhotos } from "@/lib/repo/audits";
import { normAudit } from "@/lib/audit";
import AuditClient from "./AuditClient";

// Аудит клієнта (знайомство / первинний розбір). Дані — lib/repo/audits.ts, шаблон — lib/audit.ts, API — /api/audit/*.
export default function AuditTab({ clientId }: { clientId: number }) {
  const a = latestAudit(clientId);
  const photos = a ? listPhotos(a.id).map((p) => ({ id: p.id, caption: p.caption, area: p.area, url: `/api/audit/photo/${p.id}` })) : [];
  return <AuditClient key={a?.id ?? 0} clientId={clientId} initial={a?.data ?? normAudit({})} photos={photos} summary={a?.summary ?? null} updatedAt={a?.updated_at ?? null} />;
}
