import { store } from '../core/state.js';
import { bus } from '../core/eventBus.js';
import { audio } from '../core/audio.js';
import { TERRITORY_NODES, ITEMS } from '../data/worldData.js';
import { advanceTime, isNight } from './timeSystem.js';
import { addItem, hasItem } from './inventorySystem.js';
import { recalculateClearance } from './kkoLogic.js';
import { hasUpgrade } from './supplySystem.js';

let lastFieldStepTimestamp = 0;

export function isNodeUnlocked(node) {
  const s = store.get();
  if (node.alwaysVisible) return true;
  if (node.unlockCheck && node.unlockCheck(s)) return true;
  return s.world.discoveredNodes.includes(node.id);
}

export function enterRoom(roomId) {
  const s = store.get();
  if (s.currentLocation.type === 'room' && s.currentLocation.id === roomId) return;
  s.currentLocation = { type: 'room', id: roomId };
  audio.relayClick();
  store.save();
  bus.emit('ui:refresh');
}

export function goOutsideToTerritory() {
  const s = store.get();
  s.currentLocation = { type: 'world', id: 'base' };
  advanceTime(5, 'exit');
  audio.playStaticBurst(0.14, 0.018);
  store.addLog('ВЫХОД НА ТЕРРИТОРИЮ // ПРОВЕРЬТЕ ЗАРЯД И ИНСТРУМЕНТЫ');
  store.save();
  bus.emit('ui:refresh');
}

export function returnToStation(roomId = 'control_room') {
  const s = store.get();
  s.currentLocation = { type: 'room', id: roomId };
  advanceTime(5, 'enter');
  audio.relayClick();
  store.addLog('ВОЗВРАТ НА СТАНЦИЮ РЭС');
  store.save();
  bus.emit('ui:refresh');
}

export function travelToWorldNode(nodeId) {
  const s = store.get();
  const node = TERRITORY_NODES.find((n) => n.id === nodeId);
  if (!node || !isNodeUnlocked(node)) return false;

  if (s.currentLocation.type === 'world' && s.currentLocation.id === nodeId) return true;

  const night = isNight(s.timeMinutes);
  if (night && !hasItem('flashlight', 1) && nodeId !== 'base') {
    store.addLog('НОЧНОЙ ВЫХОД БЕЗ ФОНАРЯ ОПАСЕН // ВОЗЬМИТЕ ФОНАРЬ НА СКЛАДЕ');
    audio.tone(180, 0.2, 'sawtooth', 0.03);
    return false;
  }

  const extraDrain = night ? 3 : 0;
  const rawCost = node.batteryCost + extraDrain;
  const actualCost = rawCost > 0 && hasUpgrade('lithium_pack', s) ? Math.max(1, Math.round(rawCost * 0.65)) : rawCost;
  s.battery = Math.max(0, s.battery - actualCost);
  if (node.anomalyCharge) {
    s.battery = Math.min(100, s.battery + 3);
  }
  s.stamina = Math.max(5, s.stamina - Math.round(node.travelMin * 0.22));
  s.currentLocation = { type: 'world', id: nodeId };
  if (!s.world.discoveredNodes.includes(nodeId)) {
    s.world.discoveredNodes.push(nodeId);
  }
  advanceTime(node.travelMin, 'travel');
  s.world.lastTravelNote = `${node.name}: ${node.desc}`;
  s.world.lastInspectionNote = '';

  if (nodeId === 'sector0_core') {
    store.addLog('ПОДХОД К ЯДРУ СЕКТОРА-0 // ВНУТРИ ПЕРИМЕТРА ВАЖНА ТИШИНА');
  } else if (node.anomalyCharge) {
    store.addLog(`ПЕРЕХОД: ${node.name} // ВНЕЗАПНОЕ ЗАТИШЬЕ, АКБ +3% (${Math.round(s.battery)}%)`);
  } else {
    store.addLog(`ПЕРЕХОД НА УЗЕЛ: ${node.name} (ЗАРЯД ${Math.round(s.battery)}%)`);
  }

  audio.tone(440, 0.1, 'sine', 0.025);
  store.save();
  bus.emit('ui:refresh');
  return true;
}

export function lootWorldNode(nodeId) {
  const s = store.get();
  const node = TERRITORY_NODES.find((n) => n.id === nodeId);
  if (!node || !node.loot) return false;
  if (s.world.lootedNodes.includes(nodeId)) {
    store.addLog('НА ЭТОМ УЗЛЕ БОЛЬШЕ НЕТ УЦЕЛЕВШИХ ЗАПЧАСТЕЙ');
    return false;
  }

  s.world.lootedNodes.push(nodeId);
  const foundNames = [];
  for (const [itemId, qty] of Object.entries(node.loot)) {
    addItem(itemId, qty);
    foundNames.push(`${ITEMS[itemId]?.name || itemId} x${qty}`);
  }
  store.addLog(`ОСМОТР УЗЛА // НАЙДЕНО: ${foundNames.join(', ')}`);
  audio.tone(720, 0.15, 'triangle', 0.035);
  store.save();
  bus.emit('ui:refresh');
  return true;
}

export function performFieldExpeditionStep() {
  const s = store.get();
  if (s.clearanceLevel < 2 && !s.syncSolved?.core) {
    store.addLog('ЯДРО НЕ СИНХРОНИЗИРОВАНО // ЗАВЕРШИТЕ С-04 ДЛЯ СЕКТОРА-0');
    return;
  }
  if (s.fieldDone) return;

  const now = Date.now();
  const gap = lastFieldStepTimestamp ? (now - lastFieldStepTimestamp) / 1000 : 5;

  if (lastFieldStepTimestamp && gap < 4) {
    const penalty = Math.ceil((4 - gap) * 12);
    s.noise = Math.min(100, s.noise + penalty);
    s.battery = Math.max(0, s.battery - penalty);
    store.addLog(`ПРАВИЛО ТИШИНЫ НАРУШЕНО (ПАУЗА ${gap.toFixed(1)}С < 4С) // ШУМ +${penalty}% // ЗАРЯД −${penalty}%`);
    audio.tone(180, 0.3, 'sawtooth', 0.06);
  } else {
    s.noise = Math.max(2, s.noise - 5);
    s.battery = Math.max(0, s.battery - 2);
    store.addLog(`ПОЛЕВОЙ ШАГ // ПАУЗА ${gap.toFixed(1)} С // ШУМ СТАБИЛИЗИРОВАН`);
    audio.tone(520, 0.1, 'sine', 0.025);
  }

  lastFieldStepTimestamp = now;
  s.fieldStep = Math.min(4, s.fieldStep + 1);
  s.lightTemp = Math.max(0, 2700 - s.fieldStep * 550);

  if (s.fieldStep >= 4 && s.noise < 38 && s.battery > 0) {
    s.fieldDone = true;
    s.zeroPhase = true;
    s.battery = Math.min(100, s.battery + 6);
    recalculateClearance(s);
    store.addLog('ЯДРО ДОСТИГНУТО // САМОЗАРЯД БАТАРЕИ // НУЛЕВАЯ ФАЗА АКТИВИРОВАНА');
    audio.tone(500, 0.45, 'sine', 0.05);
  } else if (s.fieldStep >= 4) {
    s.fieldStep = 3;
    store.addLog('ШУМ ВЫШЕ 38% ИЛИ РАЗРЯД БАТАРЕИ // ОСТАНОВИТЕСЬ НА 5 СЕКУНД И ПОВТОРИТЕ ШАГ');
  }

  store.save();
  bus.emit('ui:refresh');
}
