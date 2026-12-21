// Посилання ззовні (віджет на головному екрані): clientops://widget?task=ID — картка задачі, ?day=YYYY-MM-DD — задачі.
import { openTask } from '@/lib/taskSheet';

export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  try {
    if (!path.includes('widget')) return path;
    const q = new URLSearchParams(path.split('?')[1] ?? '');
    const task = Number(q.get('task'));
    if (task > 0) { setTimeout(() => openTask(task), 300); return '/'; }
    if (q.get('day')) return `/calendar?day=${q.get('day')}`;
    return '/';
  } catch {
    return '/';
  }
}
