import type { Day, HealthEntry, HoardItem, LibraryItem, UserDoc, WeeklyReport } from '../lib/types';
import { normalizeDay } from './repo';
import { getRepo, useApp } from './store';

export interface BackupFile {
  app: 'purine-control';
  version: 2;
  exportedAt: string;
  user: UserDoc;
  days: Day[];
  library: LibraryItem[];
  hoard: HoardItem[];
  health: HealthEntry[];
  reports: WeeklyReport[];
}

export async function makeBackup(): Promise<BackupFile> {
  const s = useApp.getState();
  const days = await getRepo().getAllDays();
  return {
    app: 'purine-control',
    version: 2,
    exportedAt: new Date().toISOString(),
    user: s.user,
    days,
    library: [...s.library.values()],
    hoard: s.hoard,
    health: s.health,
    reports: s.reports,
  };
}

export function parseBackup(text: string): BackupFile {
  const data = JSON.parse(text) as Partial<BackupFile>;
  if (data?.app !== 'purine-control' || data.version !== 2 || !Array.isArray(data.days)) {
    throw new Error('Este archivo no es una copia de Purine Control v2.');
  }
  return {
    app: 'purine-control',
    version: 2,
    exportedAt: data.exportedAt ?? '',
    user: data.user as UserDoc,
    days: data.days.filter((d) => d && typeof d.date === 'string').map((d) => normalizeDay(d)),
    library: (data.library ?? []).filter((i) => i && i.key),
    hoard: (data.hoard ?? []).filter((i) => i && i.id),
    health: (data.health ?? []).filter((i) => i && i.id),
    reports: (data.reports ?? []).filter((i) => i && i.id),
  };
}

/** Restores on top of the current data: same dates/ids are replaced, everything else stays. */
export async function restoreBackup(b: BackupFile, onProgress?: (msg: string) => void) {
  const repo = getRepo();
  if (b.user) {
    onProgress?.('Perfil y ajustes…');
    await repo.saveUser({ profile: b.user.profile, limits: b.user.limits, settings: b.user.settings });
  }
  onProgress?.(`Diario (${b.days.length} días)…`);
  await repo.putDays(b.days);
  onProgress?.(`Despensa (${b.library.length})…`);
  await repo.putLibrary(b.library);
  onProgress?.('Tesoro, salud y crónicas…');
  for (const h of b.hoard) await repo.putHoard(h);
  for (const h of b.health) await repo.putHealth(h);
  for (const r of b.reports) await repo.putReport(r);
}
