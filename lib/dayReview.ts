// «Закрити день» (вечірній огляд за хвилину, iPhone, 19.12): що зроблено сьогодні, що лишилось (сьогодні + прострочене),
// що вже стоїть на завтра. Дії: перенести все незакрите на завтра, відмітити «день закрито» (тоді вечірній пуш мовчить).
import { addDays, ymd } from "./dates";
import { mobileWork } from "./mobileWork";
import { getSetting, setSetting } from "./repo/settings";
import { updateTask } from "./repo/tasks";
import { refreshTaskEvent } from "./taskCalendar";

export const dayClosed = (day = ymd()) => getSetting("review.closed") === day;

export function dayReview() {
  const today = ymd(), tomorrow = addDays(1);
  const w = mobileWork();
  const done = w.done.filter((x) => (x.doneAt ?? "").slice(0, 10) >= today);
  const open = [...w.doing, ...w.queue, ...w.later, ...w.waiting];
  const left = open.filter((x) => x.status === "doing" || (x.due && x.due <= today));
  const next = open.filter((x) => x.due === tomorrow && x.status !== "doing");
  const minutes = done.reduce((a, x) => a + (x.spent ?? 0), 0) + w.doing.reduce((a, x) => a + (x.spent ?? 0), 0);
  return { today, tomorrow, closed: dayClosed(today), done, minutes, left, tomorrowTasks: next };
}

/** Незакрите (сьогодні + прострочене, крім «в роботі») → на завтра. Повертає скільки перенесено. */
export async function moveLeftToTomorrow(origin: string, ids?: number[]) {
  const tomorrow = addDays(1);
  const { left } = dayReview();
  const pick = left.filter((x) => x.status !== "doing" && (!ids || ids.includes(x.id)));
  for (const x of pick) { updateTask(x.id, { due_date: tomorrow }); await refreshTaskEvent(x.id, origin).catch(() => {}); }
  return pick.length;
}

export const closeDay = () => setSetting("review.closed", ymd());
