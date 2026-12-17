import { Eye } from 'lucide-react';

// "Visto no link de aprovação": quem abriu este vídeo (login por pessoa), quando e quantas vezes.

export interface ApprovalViewerRow {
  name: string;
  first_viewed_at: string;
  last_viewed_at: string;
  view_count: number;
}

function when(iso: string) {
  if (!iso) return '';
  return new Date(iso)
    .toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Bahia' })
    .replace(',', ' às');
}

export function ApprovalViewers({ viewers, online }: { viewers: ApprovalViewerRow[]; online: string[] }) {
  return (
    <section aria-label="Quem visualizou no link de aprovação">
      <h4 className="mb-2 flex items-center gap-1.5 text-[13px] font-semibold text-ink-muted">
        <Eye size={13} aria-hidden="true" /> Visto no link de aprovação
      </h4>
      {viewers.length === 0 ? (
        <p className="cartao rounded-panel px-3 py-2.5 text-xs text-ink-muted">Ninguém abriu este vídeo pelo link ainda.</p>
      ) : (
        <ul className="cartao divide-y divide-border rounded-panel">
          {viewers.map((v) => {
            const now = online.includes(v.name);
            return (
              <li key={v.name} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 px-3 py-2 text-xs">
                <span className="flex items-center gap-1.5 font-semibold text-ink">
                  {now && <span aria-hidden="true" className="h-2 w-2 rounded-full bg-emerald-500" />}
                  {v.name}
                  {now && <span className="font-normal text-emerald-700">vendo agora</span>}
                </span>
                <span className="text-ink-muted">
                  {v.view_count > 1
                    ? `${v.view_count} vezes · primeira ${when(v.first_viewed_at)} · última ${when(v.last_viewed_at)}`
                    : `abriu ${when(v.first_viewed_at)}`}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
