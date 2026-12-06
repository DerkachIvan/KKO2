import { store } from '../core/state.js';
import { bus } from '../core/eventBus.js';
import { audio } from '../core/audio.js';
import { ITEMS } from '../data/worldData.js';
import { WORLD_NOTES } from '../data/notesData.js';
import { addItem } from './inventorySystem.js';

export function inspectWorldProp(prop) {
  if (!prop) return false;
  const s = store.get();
  const firstTime = !s.world.inspectedProps.includes(prop.id);

  if (firstTime) {
    s.world.inspectedProps.push(prop.id);
  }

  let extra = [];

  if (prop.noteId && WORLD_NOTES[prop.noteId]) {
    const note = WORLD_NOTES[prop.noteId];
    if (!s.world.foundNotes.includes(prop.noteId)) {
      s.world.foundNotes.push(prop.noteId);
      store.addLog(`НАЙДЕНА БУМАГА // ${note.title}`);
    }
    extra.push(`Найдена запись: «${note.title}» — ${note.text}`);
  }

  if (firstTime && prop.loot) {
    const lootList = [];
    for (const [itemId, qty] of Object.entries(prop.loot)) {
      addItem(itemId, qty);
      lootList.push(`${ITEMS[itemId]?.name || itemId} x${qty}`);
    }
    store.addLog(`НАХОДКА (${prop.name}) // ${lootList.join(', ')}`);
    extra.push(`Подобрано в рюкзак: ${lootList.join(', ')}`);
  }

  if (prop.id === 'ext_ravine_ditch' && firstTime) {
    s.battery = Math.min(100, s.battery + 4);
    store.addLog('АНОМАЛИЯ // В канаве аккумулятор сам набрал +4% заряда');
  }

  s.world.lastInspectionNote = `${prop.name}: ${prop.detail}${extra.length ? '\n' + extra.join('\n') : ''}`;
  audio.tone(firstTime ? 640 : 480, 0.1, 'triangle', 0.025);
  store.save();
  bus.emit('ui:refresh');
  return true;
}

export function updatePlayerNotes(text) {
  const s = store.get();
  s.world.playerNotes = String(text ?? '');
  store.save();
}
