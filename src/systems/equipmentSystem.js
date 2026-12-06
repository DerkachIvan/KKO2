import { store } from '../core/state.js';
import { bus } from '../core/eventBus.js';
import { audio } from '../core/audio.js';
import { FAULT_CATALOG, ITEMS } from '../data/worldData.js';
import { hasItem, consumeItem } from './inventorySystem.js';
import { hasUpgrade } from './supplySystem.js';

export const MAX_GRID_LOAD_KW = 11.5;

export function recalcAntennaAlignment(eq) {
  if (!eq || !Array.isArray(eq.mastTuning) || !Array.isArray(eq.mastTargets)) return 100;
  let totalDiff = 0;
  for (let i = 0; i < 3; i += 1) {
    const val = Math.max(0, Math.min(100, Number(eq.mastTuning[i] ?? 50)));
    const target = Math.max(0, Math.min(100, Number(eq.mastTargets[i] ?? 50)));
    eq.mastTuning[i] = Math.round(val);
    totalDiff += Math.abs(eq.mastTuning[i] - target);
  }
  const avgDiff = totalDiff / 3;
  eq.alignment = Math.max(0, Math.min(100, Math.round(100 - avgDiff * 2.0)));
  return eq.alignment;
}

export function getAntennaInfo(state = store.get()) {
  const eq = state?.equipment?.antenna_array;
  if (!eq) {
    return {
      alignment: 100,
      mastTuning: [50, 50, 50],
      mastTargets: [50, 50, 50],
      operational: true,
      angularErrorDeg: 0
    };
  }
  const alignment = typeof eq.alignment === 'number' ? eq.alignment : recalcAntennaAlignment(eq);
  const faulted = Array.isArray(eq.faults) && eq.faults.length > 0;
  const angularErrorDeg = faulted
    ? 14
    : alignment >= 80
      ? Number(((100 - alignment) * 0.025).toFixed(1))
      : Number(((100 - alignment) * 0.25).toFixed(1));
  return {
    alignment,
    mastTuning: Array.isArray(eq.mastTuning) ? [...eq.mastTuning] : [58, 44, 70],
    mastTargets: Array.isArray(eq.mastTargets) ? [...eq.mastTargets] : [62, 40, 74],
    operational: !faulted,
    angularErrorDeg
  };
}

export function tuneAntennaMasts(values) {
  const s = store.get();
  const eq = s.equipment.antenna_array;
  if (!eq || !Array.isArray(values) || values.length < 3) return false;
  eq.mastTuning = [0, 1, 2].map((i) => Math.max(0, Math.min(100, Math.round(Number(values[i]) || 0))));
  const alignment = recalcAntennaAlignment(eq);
  store.addLog(`АНТЕННОЕ ПОЛЕ // ЮСТИРОВКА МАЧТ А1–А3 СОХРАНЕНА: КОНТУР ${alignment}%`);
  audio.tone(alignment >= 80 ? 780 : 420, 0.14, 'sine', 0.035);
  store.save();
  bus.emit('ui:refresh');
  return true;
}

export function getMaxGridLoadKw(state = store.get()) {
  return hasUpgrade('grid_stabilizer', state) ? 15.5 : MAX_GRID_LOAD_KW;
}

export function getStationPowerState() {
  const s = store.get();
  const gen = s.equipment.generator_unit;
  const genActive = s.power.generatorRunning && s.power.generatorFuel > 0 && gen.faults.length === 0;
  const hasSupply = s.zeroPhase || s.power.gridOnline || genActive;

  let loadKw = 0;
  for (const eq of Object.values(s.equipment)) {
    if (eq.roomId.startsWith('territory:')) {
      if (s.power.breakers.radio_room && hasSupply) loadKw += eq.powerKw;
    } else if (eq.roomId === 'electrical_room' || eq.roomId === 'generator_room') {
      if (hasSupply) loadKw += eq.powerKw;
    } else if (s.power.breakers[eq.roomId] && hasSupply && !eq.faults.includes('blown_fuse')) {
      loadKw += eq.powerKw;
    }
  }

  return {
    hasSupply,
    gridOnline: s.power.gridOnline,
    genActive,
    loadKw: Number(loadKw.toFixed(1)),
    overloaded: loadKw > getMaxGridLoadKw(s) && !s.zeroPhase,
    voltage: s.zeroPhase ? 50.0 : hasSupply ? 220.0 : 0.0,
    frequency: s.calibrated || s.zeroPhase ? 50.00 : hasSupply ? 49.20 : 0.00
  };
}

export function isRoomPowered(roomId) {
  const s = store.get();
  if (roomId === 'electrical_room' || roomId === 'generator_room' || roomId === 'warehouse') {
    return getStationPowerState().hasSupply || roomId === 'warehouse';
  }
  const p = getStationPowerState();
  if (!p.hasSupply) return false;
  return s.power.breakers[roomId] !== false;
}

export function isEquipmentOperational(equipId) {
  const s = store.get();
  if (!equipId) return { ok: true };
  const eq = s.equipment[equipId];
  if (!eq) return { ok: true };

  const p = getStationPowerState();
  if (!p.hasSupply) {
    return { ok: false, reason: 'НЕТ ОБЩЕГО ПИТАНИЯ СТАНЦИИ // ПРОВЕРЬТЕ ЩИТОВУЮ ИЛИ ГЕНЕРАТОР' };
  }

  if (!eq.roomId.startsWith('territory:') && eq.roomId !== 'electrical_room' && eq.roomId !== 'generator_room') {
    if (s.power.breakers[eq.roomId] === false) {
      return { ok: false, reason: 'АВТОМАТ ПОМЕЩЕНИЯ ОТКЛЮЧЁН В ЭЛЕКТРОЩИТОВОЙ' };
    }
  }

  if (eq.faults.length > 0) {
    const names = eq.faults.map((f) => FAULT_CATALOG[f]?.label || f).join(', ');
    return { ok: false, reason: `НЕИСПРАВНОСТЬ: ${names}` };
  }

  if (eq.id === 'server_rack' && eq.temp >= 85) {
    return { ok: false, reason: 'ПЕРЕГРЕВ СЕРВЕРНОЙ СТОЙКИ (≥85°C) // ТРЕБУЕТСЯ ОХЛАЖДЕНИЕ' };
  }

  return { ok: true };
}

export function toggleBreaker(roomId) {
  const s = store.get();
  const prev = !!s.power.breakers[roomId];
  s.power.breakers[roomId] = !prev;
  audio.relayClick();
  store.addLog(`ЩИТ ГРЩ // АВТОМАТ «${roomId}» ${!prev ? 'ВКЛЮЧЁН' : 'ОТКЛЮЧЁН'}`);

  const p = getStationPowerState();
  if (p.overloaded) {
    s.power.breakers[roomId] = false;
    injectFault('switchboard', 'blown_fuse');
    store.addLog('ПЕРЕГРУЗКА ШИНЫ! АВТОМАТ ВЫБИЛО, СГОРЕЛ ПРЕДОХРАНИТЕЛЬ В ЩИТОВОЙ');
    audio.tone(160, 0.35, 'sawtooth', 0.05);
  }

  audio.updateHum(p.hasSupply, p.frequency, s.zeroPhase);
  store.save();
  bus.emit('ui:refresh');
}

export function toggleGenerator() {
  const s = store.get();
  const gen = s.equipment.generator_unit;
  if (!s.power.generatorRunning) {
    if (s.power.generatorFuel <= 0) {
      store.addLog('ДГ-12 // БАК ПУСТ // ЗАПРАВЬТЕ ДИЗЕЛЬ С ПОМОЩЬЮ КАНИСТРЫ');
      audio.tone(170, 0.2, 'sawtooth', 0.03);
      return false;
    }
    if (gen.faults.length > 0) {
      store.addLog('ДГ-12 // ЗАПУСК НЕВОЗМОЖЕН ИЗ-ЗА НЕИСПРАВНОСТИ');
      audio.tone(170, 0.2, 'sawtooth', 0.03);
      return false;
    }
    s.power.generatorRunning = true;
    store.addLog('ДГ-12 // РЕЗЕРВНЫЙ ГЕНЕРАТОР ЗАПУЩЕН');
    audio.tone(240, 0.25, 'triangle', 0.04);
  } else {
    s.power.generatorRunning = false;
    store.addLog('ДГ-12 // ГЕНЕРАТОР ОСТАНОВЛЕН');
    audio.relayClick();
  }
  const p = getStationPowerState();
  audio.updateHum(p.hasSupply, p.frequency, s.zeroPhase);
  store.save();
  bus.emit('ui:refresh');
  return true;
}

export function setGeneratorState(running) {
  const s = store.get();
  const gen = s.equipment.generator_unit;
  if (running) {
    if (s.power.generatorFuel <= 0 || gen.faults.length > 0) return false;
    s.power.generatorRunning = true;
    store.addLog('ДГ-12 // ПУСК ДИЗЕЛЬ-ГЕНЕРАТОРА ВЫПОЛНЕН УСПЕШНО');
    audio.tone(240, 0.25, 'triangle', 0.04);
  } else {
    s.power.generatorRunning = false;
    store.addLog('ДГ-12 // ГЕНЕРАТОР ОСТАНОВЛЕН');
    audio.relayClick();
  }
  const p = getStationPowerState();
  audio.updateHum(p.hasSupply, p.frequency, s.zeroPhase);
  store.save();
  bus.emit('ui:refresh');
  return true;
}

export function refuelGenerator(amountPct = 45, spilled = false) {
  const s = store.get();
  if (!hasItem('fuel_can', 1)) {
    store.addLog('НУЖНА КАНИСТРА ДИЗЕЛЯ (ВОЗЬМИТЕ НА СКЛАДЕ)');
    return false;
  }
  consumeItem('fuel_can', 1);
  const gain = Math.max(10, Math.min(55, Math.round(amountPct)));
  s.power.generatorFuel = Math.min(100, s.power.generatorFuel + gain);
  if (spilled) {
    s.equipment.generator_unit.health = Math.max(20, s.equipment.generator_unit.health - 6);
    store.addLog(`ДГ-12 // ПРОЛИВ ТОПЛИВА ПРИ ЗАПРАВКЕ (+${gain}%, ИЗНОС УЗЛА)`);
  } else {
    store.addLog(`ДГ-12 // ЗАПРАВЛЕНО +${gain}% ТОПЛИВА (ВСЕГО ${Math.round(s.power.generatorFuel)}%)`);
  }
  audio.tone(spilled ? 210 : 480, 0.15, 'sine', 0.03);
  store.save();
  bus.emit('ui:refresh');
  return true;
}

export function injectFault(equipId, faultId) {
  const s = store.get();
  const eq = s.equipment[equipId];
  if (!eq || eq.faults.includes(faultId)) return false;
  eq.faults.push(faultId);
  eq.health = Math.max(15, eq.health - 28);
  if (equipId === 'antenna_array' && faultId === 'mast_misaligned' && Array.isArray(eq.mastTargets)) {
    const offsets = [-32, 34, -30];
    eq.mastTuning = eq.mastTargets.map((t, i) => Math.max(0, Math.min(100, t + offsets[i])));
    recalcAntennaAlignment(eq);
  }
  store.addLog(`АВАРИЯ ОБОРУДОВАНИЯ // ${eq.name}: ${FAULT_CATALOG[faultId]?.label || faultId}`);
  bus.emit('equipment:fault', { equipId, faultId });
  return true;
}

export function triggerWorkHazard({ equipId = null, roomId = null, severity = 'minor', reason = 'Ошибка при работах' } = {}) {
  const s = store.get();
  const staminaLoss = severity === 'major' ? 9 : 4;
  s.stamina = Math.max(5, s.stamina - staminaLoss);

  audio.tone(severity === 'major' ? 125 : 190, 0.25, 'sawtooth', 0.055);
  audio.playStaticBurst(0.18, 0.04);

  const details = [`−${staminaLoss}% бодрости`];
  let cascadeFault = null;
  let trippedRoom = null;

  if (severity === 'major') {
    const eq = equipId ? s.equipment[equipId] : null;
    const targetRoom = roomId || eq?.roomId || null;

    if (targetRoom && !targetRoom.startsWith('territory:') && targetRoom !== 'electrical_room' && targetRoom !== 'generator_room') {
      if (s.power.breakers[targetRoom]) {
        s.power.breakers[targetRoom] = false;
        trippedRoom = targetRoom;
        details.push(`выбит автомат отсека`);
      }
    }

    if (!s.equipment.switchboard.faults.includes('blown_fuse')) {
      injectFault('switchboard', 'blown_fuse');
      cascadeFault = { equipId: 'switchboard', faultId: 'blown_fuse' };
      details.push('сгорел предохранитель в ГРЩ');
    } else if (equipId && equipId !== 'radio_receiver' && !s.equipment.radio_receiver.faults.includes('desync')) {
      injectFault('radio_receiver', 'desync');
      cascadeFault = { equipId: 'radio_receiver', faultId: 'desync' };
      details.push('сбой опорного каскада РЭР');
    }
  }

  const msg = `ИНЦИДЕНТ // ${reason} (${details.join(', ')})`;
  store.addLog(msg);
  store.save();
  bus.emit('ui:refresh');
  return { msg, staminaLoss, trippedRoom, cascadeFault };
}

export function checkRepairRequirements(equipId, faultId) {
  const s = store.get();
  const eq = s.equipment[equipId];
  const fault = FAULT_CATALOG[faultId];
  if (!eq || !fault || !eq.faults.includes(faultId)) {
    return { ok: false, reason: 'НЕИСПРАВНОСТЬ НЕ НАЙДЕНА' };
  }
  if (fault.tool && !hasItem(fault.tool, 1)) {
    const toolName = ITEMS[fault.tool]?.name || fault.tool;
    return { ok: false, missingTool: fault.tool, reason: `ДЛЯ РЕМОНТА НУЖЕН ИНСТРУМЕНТ: ${toolName} (СКЛАД)` };
  }
  if (fault.part && !hasItem(fault.part, 1)) {
    const partName = ITEMS[fault.part]?.name || fault.part;
    return { ok: false, missingPart: fault.part, reason: `НЕ ХВАТАЕТ ЗАПЧАСТИ: ${partName} (СКЛАД)` };
  }
  return { ok: true, eq, fault };
}

export function repairEquipment(equipId, faultId) {
  const s = store.get();
  const check = checkRepairRequirements(equipId, faultId);
  if (!check.ok) {
    store.addLog(check.reason);
    audio.tone(180, 0.2, 'sawtooth', 0.03);
    return false;
  }

  const { eq, fault } = check;
  if (fault.part) consumeItem(fault.part, 1);
  eq.faults = eq.faults.filter((f) => f !== faultId);
  eq.health = Math.min(100, eq.health + 35);
  if (faultId === 'overheat') eq.temp = 42;
  if (equipId === 'antenna_array' && faultId === 'mast_misaligned' && Array.isArray(eq.mastTargets)) {
    const roughOffsets = [-12, 12, -12];
    eq.mastTuning = eq.mastTargets.map((t, i) => Math.max(0, Math.min(100, t + roughOffsets[i])));
    recalcAntennaAlignment(eq);
  }

  s.stamina = Math.max(5, s.stamina - fault.stamina);

  store.addLog(`РЕМОНТ ВЫПОЛНЕН // ${eq.name} (${fault.label} устранено)`);
  audio.tone(760, 0.16, 'sine', 0.04);
  store.save();
  bus.emit('ui:refresh');
  return true;
}

export function coolServerRack(mode = 'auto', quality = 1) {
  const s = store.get();
  const srv = s.equipment.server_rack;
  const q = Math.max(0.4, Math.min(1, Number(quality) || 1));
  const useCoolant = mode === 'coolant' || (mode === 'auto' && hasItem('coolant', 1));

  if (useCoolant && hasItem('coolant', 1)) {
    consumeItem('coolant', 1);
    srv.temp = Math.round(36 + (1 - q) * 14);
    if (q >= 0.7) {
      srv.faults = srv.faults.filter((f) => f !== 'overheat');
    }
    srv.health = Math.min(100, srv.health + Math.round(12 + q * 10));
    store.addLog(`СЕРВЕРНАЯ // УСТАНОВЛЕН ТЕРМОБЛОК, ТЕМПЕРАТУРА СНИЖЕНА ДО ${Math.round(srv.temp)}°C`);
  } else {
    const drop = Math.round(14 + q * 12);
    srv.temp = Math.max(42, srv.temp - drop);
    store.addLog(`СЕРВЕРНАЯ // ПРОДУВКА РАДИАТОРОВ ВЫПОЛНЕНА (ТЕМП: ${Math.round(srv.temp)}°C)`);
  }
  audio.tone(540, 0.14, 'triangle', 0.03);
  store.save();
  bus.emit('ui:refresh');
  return true;
}

export function tickEquipment(minutes) {
  const s = store.get();
  const srv = s.equipment.server_rack;
  const gen = s.equipment.generator_unit;
  const ant = s.equipment.antenna_array;

  // Server heating when powered or actively downloading
  if (s.power.breakers.server_room && getStationPowerState().hasSupply) {
    const rawHeat = s.signals.activeDownload ? 0.65 : 0.12;
    const loadHeat = hasUpgrade('rack_heatsink', s) ? rawHeat * 0.5 : rawHeat;
    srv.temp = Math.min(98, srv.temp + loadHeat * minutes - 0.08 * minutes);
    if (srv.temp >= 88 && !srv.faults.includes('overheat')) {
      injectFault('server_rack', 'overheat');
    }
  } else {
    srv.temp = Math.max(22, srv.temp - 0.35 * minutes);
  }

  // Generator fuel burn & wear
  if (s.power.generatorRunning) {
    const burnRate = hasUpgrade('diesel_tuning', s) ? 0.072 : 0.12;
    s.power.generatorFuel = Math.max(0, s.power.generatorFuel - minutes * burnRate);
    gen.temp = Math.min(92, gen.temp + minutes * 0.2);
    if (s.power.generatorFuel <= 0) {
      s.power.generatorRunning = false;
      store.addLog('ДГ-12 // ТОПЛИВО ЗАКОНЧИЛОСЬ, ГЕНЕРАТОР ОСТАНОВЛЕН');
    }
  } else {
    gen.temp = Math.max(20, gen.temp - minutes * 0.25);
  }

  // Gradual wind drift on external antenna masts (~1 mast notch every 35 game minutes)
  if (ant && Array.isArray(ant.mastTuning) && Array.isArray(ant.mastTargets)) {
    ant._windDriftMin = (ant._windDriftMin || 0) + minutes;
    while (ant._windDriftMin >= 35) {
      ant._windDriftMin -= 35;
      const prevAlignment = ant.alignment ?? recalcAntennaAlignment(ant);
      const idx = Math.floor(Math.random() * 3);
      const target = ant.mastTargets[idx];
      const cur = ant.mastTuning[idx];
      const dir = cur >= target ? 1 : -1;
      ant.mastTuning[idx] = Math.max(0, Math.min(100, cur + dir));
      const nextAlignment = recalcAntennaAlignment(ant);
      if (prevAlignment >= 80 && nextAlignment < 80) {
        store.addLog(`АНТЕННОЕ ПОЛЕ // ВЕТРОВОЙ СНОС МАЧТ: КОНТУР СНИЗИЛСЯ ДО ${nextAlignment}%`);
      }
    }
  }

  // Keep audio hum synchronized
  const p = getStationPowerState();
  audio.updateHum(p.hasSupply, p.frequency, s.zeroPhase);
}

bus.on('time:advanced', ({ minutes }) => {
  tickEquipment(minutes);
});
