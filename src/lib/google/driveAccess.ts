import 'server-only';

import { driveFetch } from '@/lib/google/drive';
import { createAdminClient } from '@/utils/supabase/admin';
import { type DriveFolder, isWithinFolders } from '@/lib/google/driveScope';

// REGRA DO PROJETO (21/11/2026): o app só enxerga o que está em "Compartilhados comigo" no Drive conectado.
// "Meu Drive" e os drives compartilhados (de equipe) ficam bloqueados para todos, inclusive por ID direto.
//
// Um arquivo/pasta é liberado quando:
// - não pertence à conta conectada (ownedByMe = false: alguém compartilhou), ou
// - pertence à conta, mas está dentro de uma pasta de outra pessoa (ex.: "Capas Selecionadas" criada pelo app
//   dentro da pasta compartilhada da casa) — sobe pelas pastas de cima até achar uma que não é da conta.
// Bloqueado: qualquer coisa num drive compartilhado (driveId) ou que sobe até a raiz do Meu Drive.

interface Meta { id: string; ownedByMe?: boolean; parents?: string[]; driveId?: string }

const MAX_DEPTH = 12;
const TTL = 10 * 60 * 1000;
const cache = new Map<string, { ok: boolean; at: number }>();

// ---------------------------------------------------------------
// Pasta de cima aprendida nas listagens (tabela drive_parents, 02/12/2026): em algumas pastas compartilhadas o Google
// não devolve "parents" em files.get (só na listagem da pasta de cima). Sem isso a subida até a pasta liberada para.
// Só gravamos o que o próprio Drive listou ("X está em P"); a decisão de acesso continua sendo subir até a pasta liberada.

const learned = new Map<string, string>();

/** Registra "id está dentro de parent", vindo de uma listagem do Drive. Erro ao gravar não impede a resposta. */
export async function rememberParents(rows: { id: string; parent: string }[]) {
  const fresh = rows.filter((row) => row.id && row.parent && learned.get(row.id) !== row.parent);
  if (!fresh.length) return;
  if (learned.size > 20000) learned.clear();
  for (const row of fresh) learned.set(row.id, row.parent);
  const seenAt = new Date().toISOString();
  const { error } = await createAdminClient()
    .from('drive_parents')
    .upsert(fresh.map((row) => ({ id: row.id, parent: row.parent, seen_at: seenAt })), { onConflict: 'id' });
  if (error) console.error('Falha ao gravar drive_parents:', error.message);
}

async function learnedParent(id: string): Promise<string | null> {
  const hit = learned.get(id);
  if (hit) return hit;
  const { data } = await createAdminClient().from('drive_parents').select('parent').eq('id', id).maybeSingle();
  const parent = (data as { parent?: string } | null)?.parent ?? null;
  if (parent) learned.set(id, parent);
  return parent;
}

const meta = async (id: string): Promise<Meta> => {
  const row = (await (await driveFetch(`/files/${encodeURIComponent(id)}`, { fields: 'id,ownedByMe,parents,driveId', supportsAllDrives: 'true' })).json()) as Meta;
  if (!row.parents?.length) {
    const parent = await learnedParent(id).catch(() => null);
    if (parent) row.parents = [parent];
  }
  return row;
};

const remember = (ids: string[], ok: boolean) => {
  const at = Date.now();
  if (cache.size > 5000) cache.clear();
  for (const id of ids) cache.set(id, { ok, at });
  return ok;
};

/** O arquivo ou a pasta veio de "Compartilhados comigo"? Erro do Drive (sem acesso, apagado) = bloqueado. */
export async function isSharedWithMe(fileId: string): Promise<boolean> {
  if (!fileId || fileId === 'root') return false;
  const seen: string[] = [];
  let id: string | undefined = fileId;
  for (let depth = 0; id && depth < MAX_DEPTH; depth++) {
    const hit = cache.get(id);
    if (hit && Date.now() - hit.at < TTL) return remember(seen, hit.ok);
    seen.push(id);
    const row: Meta | null = await meta(id).catch(() => null);
    if (!row || row.driveId) return remember(seen, false);
    if (row.ownedByMe === false) return remember(seen, true);
    id = row.parents?.[0];
  }
  // chegou na raiz do Meu Drive (sem pasta de cima) ou subiu demais
  return remember(seen, false);
}

// ---------------------------------------------------------------
// Pastas por pessoa (26/11/2026): membro com team_members.drive_folders só vê essas pastas e o que está abaixo.
// A regra de cima (Compartilhados comigo) vale antes; a de pastas só restringe mais.

type DriveMember = { driveFolders: DriveFolder[] | null } | null;

const parentCache = new Map<string, { parents: string[]; at: number }>();

const cachedParents = async (id: string): Promise<string[] | null> => {
  const hit = parentCache.get(id);
  if (hit && Date.now() - hit.at < TTL) return hit.parents;
  const row = await meta(id).catch(() => null);
  if (!row) return null;
  if (parentCache.size > 5000) parentCache.clear();
  const parents = row.parents ?? [];
  parentCache.set(id, { parents, at: Date.now() });
  return parents;
};

/** O membro pode ver este arquivo ou pasta? (Compartilhados comigo + pastas dele, se restrito.) */
export async function canSeeDriveItem(member: DriveMember, id: string): Promise<boolean> {
  if (!(await isSharedWithMe(id))) return false;
  const folders = member?.driveFolders;
  if (!folders) return true;
  return isWithinFolders(id, new Set(folders.map((folder) => folder.id)), cachedParents);
}

/** Só os IDs que o membro pode ver, na mesma ordem. */
export async function onlyVisible(member: DriveMember, ids: string[]): Promise<string[]> {
  const checks = await Promise.all(ids.map(async (id) => ((await canSeeDriveItem(member, id)) ? id : null)));
  return checks.filter((id): id is string => id !== null);
}

/** Só os IDs liberados, na mesma ordem. */
export async function onlyShared(ids: string[]): Promise<string[]> {
  const checks = await Promise.all(ids.map(async (id) => ((await isSharedWithMe(id)) ? id : null)));
  return checks.filter((id): id is string => id !== null);
}
