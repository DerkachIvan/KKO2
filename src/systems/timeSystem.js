import { store } from '../core/state.js';
import { bus } from '../core/eventBus.js';
import { audio } from '../core/audio.js';
import { RADIO_SIGNALS } from '../data/signalsData.js';
import { getShiftRewardBreakdown } from './supplySystem.js';

export function isNight(timeMinutes) {
  const hour = Math.floor(timeMinutes / 60) % 24;
  return hour >= 20 || hour < 6;
}

export function formatTime(timeMinutes) {
  const h = String(Math.floor(timeMinutes / 60) % 24).padStart(2, '0');
  const m = String(Math.floor(timeMinutes) % 60).padStart(2, '0');
  return `${h}:${m}`;
}

export function getDayPeriodLabel(timeMinutes) {
  const h = Math.floor(timeMinutes / 60) % 24;
  if (h >= 6 && h < 12) return 'УТРО';
  if (h >= 12 && h < 18) return 'ДЕНЬ';
  if (h >= 18 && h < 22) return 'СУМЕРКИ';
  return 'НОЧЬ';
}

export function ensureDailyTasks() {
  const s = store.get();
  const hasRemainingArchive = s.signals.archivedSignalIds.length < RADIO_SIGNALS.length;
  const signalTitle = hasRemainingArchive
    ? `Принять и сдать в архив радиосигнал за смену (${Math.min(1, s.dailyShift.signalsArchivedToday || 0)} / 1)`
    : 'Провести контрольную сверку несущей в радиорубке';

  if (s.dailyShift.day === s.day && s.dailyShift.tasks.length > 0) {
    const sigTask = s.dailyShift.tasks.find((t) => t.id === 'task_daily_signal');
    if (sigTask) sigTask.title = signalTitle;
    return;
  }

  s.dailyShift.day = s.day;
  s.dailyShift.submitted = false;

  const tasks = [
    { id: 'task_daily_signal', title: signalTitle },
    { id: 'task_check_cctv', title: 'Проверить мониторы периметра на посту видеонаблюдения' },
    { id: 'task_maintain_power', title: 'Поддерживать все узлы станции без активных поломок' }
  ];

  s.dailyShift.tasks = tasks.map((t) => ({
    id: t.id,
    title: t.title,
    done: false
  }));
}

export function evaluateDailyTasks() {
  const s = store.get();
  ensureDailyTasks();
  const hasRemainingArchive = s.signals.archivedSignalIds.length < RADIO_SIGNALS.length;
  const defs = {
    task_daily_signal: (st) =>
      hasRemainingArchive
        ? (st.dailyShift.signalsArchivedToday || 0) >= 1
        : Boolean(st.dailyShift.verifiedSignalToday || (st.dailyShift.signalsArchivedToday || 0) >= 1),
    task_check_cctv: (st) => !!st.dailyShift.checkedCamerasToday,
    task_maintain_power: (st) => Object.values(st.equipment).every((eq) => eq.faults.length === 0)
  };

  for (const task of s.dailyShift.tasks) {
    if (defs[task.id]) {
      task.done = Boolean(defs[task.id](s));
    }
  }
}

export function advanceTime(minutes, reason = '') {
  const s = store.get();
  const prevHour = Math.floor(s.timeMinutes / 60);
  let dayChanged = false;
  s.timeMinutes += minutes;

  while (s.timeMinutes >= 1440) {
    s.timeMinutes -= 1440;
    dayChanged = true;
    const finishedDay = s.day;

    if (!s.dailyShift.submitted) {
      s.dailyShift.missedShifts = (s.dailyShift.missedShifts || 0) + 1;
      s.dailyShift.streak = 0;
      s.dailyShift.reputation = Math.max(0, (s.dailyShift.reputation ?? 60) - 18);
      const limitActive = s.dailyShift.reputation <= 35 || s.dailyShift.missedShifts >= 2;
      s.dailyShift.lastDispatchMsg = limitActive
        ? `ВЫГОВОР РЭС (Д${finishedDay}): отчёт не сдан (${s.dailyShift.missedShifts} пропуск подряд). Внешний фидер переведён в режим лимита, дотация ОМТС заморожена.`
        : `ЗАМЕЧАНИЕ РЭС (Д${finishedDay}): сменный отчёт не передан. Рейтинг снижен до ${s.dailyShift.reputation}%, серия прервана.`;
      store.addLog(`00:00 // ВЫГОВОР РЭС: ОТЧЁТ ЗА Д${finishedDay} НЕ ПЕРЕДАН (РЕЙТИНГ ${s.dailyShift.reputation}%)`);
      audio.tone(160, 0.35, 'sawtooth', 0.045);
    } else {
      s.dailyShift.lastDispatchMsg = `РЭС: Смена Д${finishedDay} зачтена. Талоны ОМТС доступны на рабочем ПК.`;
      store.addLog(`00:00 // СМЕНА Д${finishedDay} ПРИНЯТА БЕЗ ЗАМЕЧАНИЙ`);
    }

    s.day += 1;
    s.dailyShift.checkedCamerasToday = false;
    s.dailyShift.snappedCctvToday = false;
    s.dailyShift.signalsArchivedToday = 0;
    s.dailyShift.newSignalArchivedToday = false;
    s.dailyShift.verifiedSignalToday = false;
    s.dailyShift.submitted = false;
  }

  // Passive stamina drain when awake
  if (reason !== 'sleep') {
    const drainRate = reason === 'realtime' ? 0.045 : 0.08;
    s.stamina = Math.max(0, s.stamina - minutes * drainRate);
  }

  bus.emit('time:advanced', { minutes, reason, prevHour, dayChanged });
  evaluateDailyTasks();
  return { dayChanged };
}

export function restInQuarters(hours = 6) {
  const s = store.get();
  const minutes = hours * 60;
  s.stamina = Math.min(100, s.stamina + hours * 15);
  advanceTime(minutes, 'sleep');
  store.addLog(`ОТДЫХ В ЖИЛБЛОКЕ (${hours} Ч) // БОДРОСТЬ: ${Math.round(s.stamina)}%`);
  audio.tone(420, 0.25, 'sine', 0.03);
  store.save();
  bus.emit('ui:refresh');
}

export function drinkCoffee() {
  const s = store.get();
  if (!s.power.breakers.living_quarters || !hasAnyStationPower()) {
    store.addLog('ПЛИТКА НЕ РАБОТАЕТ // НЕТ ПИТАНИЯ В ЖИЛБЛОКЕ');
    audio.tone(180, 0.2, 'sawtooth', 0.03);
    return false;
  }
  s.stamina = Math.min(100, s.stamina + 25);
  store.addLog(`КРЕПКИЙ КОФЕ // БОДРОСТЬ ${Math.round(s.stamina)}%`);
  audio.tone(620, 0.14, 'triangle', 0.035);
  store.save();
  bus.emit('ui:refresh');
  return true;
}

export function submitDailyShiftReport() {
  const s = store.get();
  evaluateDailyTasks();
  const doneCount = s.dailyShift.tasks.filter((t) => t.done).length;
  if (doneCount < s.dailyShift.tasks.length) {
    store.addLog(`ОТЧЁТ НЕ ПРИНЯТ // ВЫПОЛНЕНО ЗАДАЧ: ${doneCount}/${s.dailyShift.tasks.length}`);
    audio.tone(190, 0.22, 'square', 0.03);
    return false;
  }
  if (s.dailyShift.submitted) {
    store.addLog('ОТЧЁТ ЗА ЭТУ СМЕНУ УЖЕ ПЕРЕДАН В РЭС');
    return true;
  }

  const reward = getShiftRewardBreakdown(s);
  s.dailyShift.submitted = true;
  s.dailyShift.totalShiftsCompleted += 1;
  s.dailyShift.streak = (s.dailyShift.streak || 0) + 1;
  s.dailyShift.missedShifts = 0;
  s.dailyShift.reputation = Math.min(100, (s.dailyShift.reputation ?? 60) + 12);
  s.dailyShift.credits = (s.dailyShift.credits || 0) + reward.total;
  s.dailyShift.lastDispatchMsg = `Смена Д${s.day} закрыта! Начислено +${reward.total} кр. ОМТС (серия ${s.dailyShift.streak}, рейтинг ${s.dailyShift.reputation}%).`;

  store.addLog(`СМЕНА Д${s.day} ЗАКРЫТА // +${reward.total} КР. ОМТС // РЕЙТИНГ: ${s.dailyShift.reputation}%`);
  audio.tone(880, 0.2, 'sine', 0.04);
  store.save();
  bus.emit('ui:refresh');
  return true;
}

export function hasAnyStationPower() {
  const s = store.get();
  return s.zeroPhase || s.power.gridOnline || (s.power.generatorRunning && s.power.generatorFuel > 0 && s.equipment.generator_unit.faults.length === 0);
}
