import { store } from '../core/state.js';
import { bus } from '../core/eventBus.js';
import { audio } from '../core/audio.js';
import { ITEMS } from '../data/worldData.js';
import { isRoomPowered } from './equipmentSystem.js';

export function getItemQty(itemId) {
  const s = store.get();
  const entry = s.inventory.find((i) => i.id === itemId);
  return entry ? entry.qty : 0;
}

export function hasItem(itemId, qty = 1) {
  return getItemQty(itemId) >= qty;
}

export function addItem(itemId, qty = 1) {
  const s = store.get();
  const entry = s.inventory.find((i) => i.id === itemId);
  if (entry) {
    entry.qty += qty;
  } else {
    s.inventory.push({ id: itemId, qty });
  }
}

export function consumeItem(itemId, qty = 1) {
  const s = store.get();
  const idx = s.inventory.findIndex((i) => i.id === itemId);
  if (idx === -1 || s.inventory[idx].qty < qty) return false;
  s.inventory[idx].qty -= qty;
  if (s.inventory[idx].qty <= 0) {
    s.inventory.splice(idx, 1);
    if (s.equippedItem === itemId) {
      s.equippedItem = s.inventory[0]?.id || '';
    }
  }
  return true;
}

export function equipItem(itemId) {
  const s = store.get();
  if (!hasItem(itemId, 1)) return;
  s.equippedItem = itemId;
  audio.relayClick();
  store.save();
  bus.emit('ui:refresh');
}

export function takeFromWarehouse(itemId) {
  const s = store.get();
  const stock = s.warehouse[itemId] || 0;
  if (stock <= 0) {
    store.addLog('НА СКЛАДЕ НЕТ ДАННОЙ ПОЗИЦИИ');
    return false;
  }
  s.warehouse[itemId] = stock - 1;
  addItem(itemId, 1);
  if (!s.equippedItem) s.equippedItem = itemId;
  store.addLog(`СКЛАД // ВЗЯТО: ${ITEMS[itemId]?.name || itemId}`);
  audio.relayClick();
  store.save();
  bus.emit('ui:refresh');
  return true;
}

export function returnToWarehouse(itemId) {
  const s = store.get();
  if (!consumeItem(itemId, 1)) return false;
  s.warehouse[itemId] = (s.warehouse[itemId] || 0) + 1;
  store.addLog(`СКЛАД // СДАНО: ${ITEMS[itemId]?.name || itemId}`);
  audio.relayClick();
  store.save();
  bus.emit('ui:refresh');
  return true;
}

export function craftPartInWorkshop(partId, quality = 1) {
  const s = store.get();
  if (!isRoomPowered('workshop')) {
    store.addLog('МАСТЕРСКАЯ ОБЕСТОЧЕНА // ВКЛЮЧИТЕ АВТОМАТ В ЩИТОВОЙ');
    audio.tone(170, 0.2, 'sawtooth', 0.03);
    return false;
  }
  if (!hasItem('soldering_iron', 1)) {
    store.addLog('ДЛЯ СБОРКИ НА ВЕРСТАКЕ НУЖЕН ПАЯЛЬНИК 220В (ВОЗЬМИТЕ НА СКЛАДЕ)');
    return false;
  }
  addItem(partId, 1);
  const staminaCost = quality < 0.75 ? 9 : 6;
  s.stamina = Math.max(5, s.stamina - staminaCost);
  store.addLog(`МАСТЕРСКАЯ // СОБРАНА ДЕТАЛЬ: ${ITEMS[partId]?.name || partId}`);
  audio.tone(680, 0.15, 'triangle', 0.035);
  store.save();
  bus.emit('ui:refresh');
  return true;
}

export function rechargeBatteryInWorkshop(targetPct = 100) {
  const s = store.get();
  if (!isRoomPowered('workshop')) {
    store.addLog('МАСТЕРСКАЯ ОБЕСТОЧЕНА // ЗАРЯДКА НЕВОЗМОЖНА');
    return false;
  }
  const next = Math.min(100, Math.max(s.battery, Math.round(targetPct)));
  s.battery = next;
  store.addLog(`МАСТЕРСКАЯ // ПОЛЕВОЙ АККУМУЛЯТОР ЗАРЯЖЕН ДО ${Math.round(s.battery)}%`);
  audio.tone(820, 0.12, 'sine', 0.03);
  store.save();
  bus.emit('ui:refresh');
  return true;
}
