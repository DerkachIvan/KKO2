import { store } from '../core/state.js';
import { bus } from '../core/eventBus.js';
import { audio } from '../core/audio.js';
import { ITEMS, OMTS_SUPPLIES, STATION_UPGRADES } from '../data/worldData.js';
import { addItem, consumeItem, hasItem } from './inventorySystem.js';

export function hasUpgrade(upgradeId, state = store.get()) {
  return Array.isArray(state.dailyShift?.upgrades) && state.dailyShift.upgrades.includes(upgradeId);
}

export function getShiftRewardBreakdown(state = store.get()) {
  const base = 80;
  const streakBonus = Math.min(60, (state.dailyShift.streak || 0) * 15);
  const newSignalBonus = state.dailyShift.newSignalArchivedToday ? 40 : 0;
  const cctvBonus = state.dailyShift.snappedCctvToday ? 25 : 0;
  const total = base + streakBonus + newSignalBonus + cctvBonus;
  return { base, streakBonus, newSignalBonus, cctvBonus, total };
}

export function orderOmtsSupply(itemId) {
  const s = store.get();
  const entry = OMTS_SUPPLIES.find((x) => x.id === itemId);
  if (!entry) return false;

  if ((s.dailyShift.credits || 0) < entry.price) {
    store.addLog(`ОМТС // НЕДОСТАТОЧНО ТАЛОНОВ (НУЖНО ${entry.price} КР.)`);
    audio.tone(180, 0.2, 'sawtooth', 0.03);
    return false;
  }

  s.dailyShift.credits -= entry.price;
  if (entry.target === 'inventory') {
    addItem(itemId, 1);
    store.addLog(`ОМТС // ПОЛУЧЕНО В РЮКЗАК: ${ITEMS[itemId]?.name || itemId} (−${entry.price} кр.)`);
  } else {
    s.warehouse[itemId] = (s.warehouse[itemId] || 0) + 1;
    store.addLog(`ОМТС // ДОСТАВЛЕНО НА СКЛАД: ${ITEMS[itemId]?.name || itemId} (−${entry.price} кр.)`);
  }

  audio.tone(720, 0.14, 'sine', 0.035);
  store.save();
  bus.emit('ui:refresh');
  return true;
}

export function purchaseStationUpgrade(upgradeId) {
  const s = store.get();
  const upg = STATION_UPGRADES.find((u) => u.id === upgradeId);
  if (!upg) return false;

  if (hasUpgrade(upgradeId, s)) {
    store.addLog(`МОДЕРНИЗАЦИЯ // «${upg.name}» УЖЕ УСТАНОВЛЕНА`);
    return true;
  }

  if ((s.dailyShift.credits || 0) < upg.price) {
    store.addLog(`ОМТС // НЕ ХВАТАЕТ КРЕДИТОВ НА «${upg.name}» (${upg.price} КР.)`);
    audio.tone(180, 0.2, 'sawtooth', 0.03);
    return false;
  }

  s.dailyShift.credits -= upg.price;
  s.dailyShift.upgrades.push(upgradeId);

  if (upgradeId === 'omts_dossier' && !s.world.foundNotes.includes('note_omts_1974')) {
    s.world.foundNotes.push('note_omts_1974');
    store.addLog('АРХИВ // РАССЕКРЕЧЕНА ЗАКРЫТАЯ ОПИСЬ ОМТС-74');
  }

  store.addLog(`МОДЕРНИЗАЦИЯ УСТАНОВЛЕНА // ${upg.name} (−${upg.price} кр.)`);
  audio.tone(880, 0.22, 'triangle', 0.04);
  store.save();
  bus.emit('ui:refresh');
  return true;
}

export function useThermosCoffee() {
  const s = store.get();
  if (!hasItem('thermos_coffee', 1)) {
    store.addLog('В РЮКЗАКЕ НЕТ ТЕРМОСА С КОФЕ');
    return false;
  }
  consumeItem('thermos_coffee', 1);
  s.stamina = Math.min(100, s.stamina + 35);
  store.addLog(`ТЕРМОС КОФЕ // БОДРОСТЬ ВОССТАНОВЛЕНА ДО ${Math.round(s.stamina)}%`);
  audio.tone(640, 0.15, 'sine', 0.035);
  store.save();
  bus.emit('ui:refresh');
  return true;
}
