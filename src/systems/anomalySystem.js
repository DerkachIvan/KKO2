import { store } from '../core/state.js';
import { bus } from '../core/eventBus.js';
import { audio } from '../core/audio.js';
import { isNight } from './timeSystem.js';
import { injectFault } from './equipmentSystem.js';
import { recalculateClearance } from './kkoLogic.js';

const ANOMALY_POOL = [
  {
    id: 'lamp_2700k',
    minDay: 1,
    minClearance: 0,
    nightOnly: false,
    run: (s) => {
      s.anomalies.phantomLightRoom = 'workshop';
      s.anomalies.recentMessage = 'В Мастерской сама зажглась лампа накаливания (ровный медовый свет 2700 K).';
      store.addLog('НАБЛЮДЕНИЕ // В Мастерской самопроизвольно светится лампа 2700 K');
    }
  },
  {
    id: 'cam_silhouette',
    minDay: 1,
    minClearance: 0,
    nightOnly: true,
    run: (s) => {
      const sighting = {
        camId: 'cam_gate',
        day: s.day,
        label: 'Тёплое янтарное свечение у обрезанной опоры ЛЭП-110'
      };
      s.cameras.sightings.unshift(sighting);
      if (s.cameras.sightings.length > 8) s.cameras.sightings.length = 8;
      s.anomalies.recentMessage = 'Камера 01 зафиксировала неподвижный отсвет 2700 K за внешними воротами.';
      store.addLog('КАМЕРА 01 // ЗАФИКСИРОВАН НЕОБЪЯСНИМЫЙ ОТСВЕТ У ОПОРЫ ЛЭП');
      audio.anomalyPulse();
    }
  },
  {
    id: 'mast_wind_drift',
    minDay: 2,
    minClearance: 0,
    nightOnly: false,
    run: () => {
      injectFault('antenna_array', 'mast_misaligned');
    }
  },
  {
    id: 'radio_filter_burn',
    minDay: 2,
    minClearance: 1,
    nightOnly: false,
    run: () => {
      injectFault('radio_receiver', 'desync');
    }
  },
  {
    id: 'grid_blackout_external',
    minDay: 3,
    minClearance: 1,
    nightOnly: true,
    run: (s) => {
      if (!s.zeroPhase && s.power.gridOnline) {
        s.power.gridOnline = false;
        s.anomalies.recentMessage = 'ВНЕШНИЙ БЛЭКАУТ // Линия РЭС обесточена. Запустите дизель-генератор ДГ-12!';
        store.addLog('ВНЕШНЯЯ СЕТЬ РЭС ОТКЛЮЧЕНА // ПЕРЕХОД НА РЕЗЕРВНЫЙ ГЕНЕРАТОР');
        audio.tone(140, 0.5, 'sawtooth', 0.05);
      }
    }
  },
  {
    id: 'cable_fault_feeder',
    minDay: 2,
    minClearance: 1,
    nightOnly: false,
    run: () => {
      injectFault('ext_feeder', 'cable_cut');
    }
  },
  {
    id: 'reverse_meter_hum',
    minDay: 3,
    minClearance: 2,
    nightOnly: true,
    run: (s) => {
      s.anomalies.recentMessage = 'Счётчики в Щитовой на секунду пошли в обратную сторону под гул ровно 50.00 Гц.';
      store.addLog('АНОМАЛИЯ // ОБРАТНОЕ ВРАЩЕНИЕ ДИСКА В ЩИТОВОЙ НА 50.00 Гц');
      audio.anomalyPulse();
    }
  }
];

export function triggerExternalZeroPhase() {
  const s = store.get();
  if (s.zeroPhase) return;
  s.zeroPhase = true;
  recalculateClearance(s);
  store.addLog('ОБНАРУЖЕНА ВНЕШНЯЯ ПОДПИТКА КОНТУРА // НУЛЕВАЯ ФАЗА АКТИВИРОВАНА');
  audio.tone(440, 0.25, 'sine', 0.04);
  store.save();
  bus.emit('ui:refresh');
}

export function evaluateAnomaliesOnTime({ minutes }) {
  const s = store.get();
  if (!minutes || minutes <= 0) return;

  s.anomalies.accumulatedMinutes = (s.anomalies.accumulatedMinutes || 0) + minutes;
  if (s.anomalies.accumulatedMinutes < 15) return;

  let triggeredUiChange = false;
  while (s.anomalies.accumulatedMinutes >= 15) {
    s.anomalies.accumulatedMinutes -= 15;

    const night = isNight(s.timeMinutes);
    // On Day 1 keep daytime peaceful until late afternoon
    if (s.day === 1 && s.timeMinutes < 16 * 60) continue;

    const rep = s.dailyShift?.reputation ?? 60;
    const austerity = rep <= 35 || (s.dailyShift?.missedShifts || 0) >= 2;

    // Restore external grid during daytime (much slower under RЭС limit austerity)
    const restoreChance = austerity ? 0.15 : rep >= 75 ? 0.7 : 0.45;
    if (!night && !s.power.gridOnline && Math.random() < restoreChance) {
      s.power.gridOnline = true;
      store.addLog('СЕТЬ РЭС // ВНЕШНЕЕ ПИТАНИЕ 220В ВОССТАНОВЛЕНО');
      triggeredUiChange = true;
    }

    // Under RЭС austerity/missed shifts, external feed drops into scheduled limit cuts more often
    if (austerity && !s.zeroPhase && s.power.gridOnline && Math.random() < 0.18) {
      s.power.gridOnline = false;
      s.anomalies.recentMessage = 'ЛИМИТНОЕ ОТКЛЮЧЕНИЕ РЭС // Из-за невыполненных смен внешнее питание ограничено. Запустите ДГ-12.';
      store.addLog('РЭС // ПЛАНОВОЕ ОГРАНИЧЕНИЕ ПОДАЧИ (РЕЙТИНГ СМЕНЫ НИЗКИЙ)');
      audio.tone(150, 0.4, 'sawtooth', 0.045);
      triggeredUiChange = true;
      continue;
    }

    // Tension rises gently with days, clearance, and neglected shifts
    const baseChance = 0.09 + s.clearanceLevel * 0.06 + (night ? 0.1 : 0) + (austerity ? 0.08 : 0);
    if (Math.random() > Math.min(0.4, baseChance)) continue;

    const candidates = ANOMALY_POOL.filter(
      (ev) => s.day >= (ev.minDay || 1) && s.clearanceLevel >= ev.minClearance && (!ev.nightOnly || night)
    );
    if (!candidates.length) continue;

    const chosen = candidates[Math.floor(Math.random() * candidates.length)];
    chosen.run(s);
    s.anomalies.tension = Math.min(100, s.anomalies.tension + 5);
    s.anomalies.history.unshift({
      id: chosen.id,
      day: s.day,
      time: s.timeMinutes
    });
    if (s.anomalies.history.length > 20) s.anomalies.history.length = 20;
    triggeredUiChange = true;
  }

  store.save();
  if (triggeredUiChange) {
    bus.emit('ui:refresh');
  }
}

bus.on('time:advanced', (payload) => {
  evaluateAnomaliesOnTime(payload);
});
