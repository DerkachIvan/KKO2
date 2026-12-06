import { store } from '../core/state.js';
import { bus } from '../core/eventBus.js';
import { ITEMS } from '../data/worldData.js';
import { WORLD_NOTES } from '../data/notesData.js';
import { equipItem, hasItem } from '../systems/inventorySystem.js';
import { evaluateDailyTasks } from '../systems/timeSystem.js';
import { updatePlayerNotes } from '../systems/explorationSystem.js';
import { useThermosCoffee } from '../systems/supplySystem.js';
import { openTerminalModal } from './terminalModal.js';

export function renderSidePanel(container) {
  if (container._onSideTick) {
    bus.off('time:tick', container._onSideTick);
    container._onSideTick = null;
  }

  const s = store.get();
  evaluateDailyTasks();
  const foundNotes = (s.world.foundNotes || []).map((id) => WORLD_NOTES[id]).filter(Boolean);
  const rep = s.dailyShift.reputation ?? 60;
  const austerity = rep <= 35 || (s.dailyShift.missedShifts || 0) >= 2;
  const hasThermos = hasItem('thermos_coffee', 1);
  const allTasksDone = s.dailyShift.tasks.every((t) => t.done);

  container.innerHTML = `
    <aside class="side-stack">
      <div class="panel">
        <div class="headrow">
          <div>
            <div class="eyebrow">БЛОКНОТ НАБЛЮДАТЕЛЯ</div>
            <h3>Личные заметки</h3>
          </div>
          <button type="button" id="sideArchiveBtn" class="tiny">[ БУМАГИ: ${foundNotes.length} ]</button>
        </div>
        <textarea
          id="playerNotesInput"
          class="notes-area"
          rows="5"
          placeholder="Записывайте сюда частоты, азимуты, координаты, показания приборов и свои догадки..."
        >${s.world.playerNotes || ''}</textarea>
      </div>

      ${s.anomalies.recentMessage ? `
        <div class="panel">
          <div class="eyebrow">ОПЕРАТИВНОЕ ПРЕДУПРЕЖДЕНИЕ</div>
          <div class="notice warning tiny" style="margin-top:6px">${s.anomalies.recentMessage}</div>
        </div>
      ` : ''}

      <div class="panel">
        <div class="headrow">
          <div>
            <div class="eyebrow">НАРЯД СМЕНЫ // ДЕНЬ ${s.day}</div>
            <h3>Задачи и ОМТС</h3>
          </div>
          <span id="sideShiftTag" class="tag">${s.dailyShift.credits || 0} КР · ${rep}%</span>
        </div>
        ${austerity ? '<div class="notice warning tiny" style="margin-bottom:8px">ЛИМИТ РЭС: пропуски смен вызывают перебои внешнего питания.</div>' : ''}
        <div id="sideTaskList" class="task-list">
          ${s.dailyShift.tasks.map((t) => `
            <div class="task-row tiny ${t.done ? 'done' : ''}">
              <span>${t.done ? '[✓]' : '[ ]'}</span>
              <span>${t.title}</span>
            </div>
          `).join('')}
        </div>
        <div id="sideShiftNotice">
          ${s.dailyShift.submitted
            ? '<div class="notice good tiny" style="margin-top:8px">Сменный отчёт передан, талоны ОМТС зачислены.</div>'
            : allTasksDone
              ? '<div class="notice tiny" style="margin-top:8px">Наряд готов! Сдайте отчёт на Рабочем ПК в Диспетчерской для премии ОМТС.</div>'
              : ''}
        </div>
      </div>

      <div class="panel">
        <div class="eyebrow">РЮКЗАК ИНЖЕНЕРА</div>
        <h3>Инструменты и ЗИП</h3>
        <div class="inv-list">
          ${s.inventory.length ? s.inventory.map((entry) => {
            const item = ITEMS[entry.id];
            const equipped = s.equippedItem === entry.id;
            return `
              <button
                type="button"
                class="inv-item ${equipped ? 'equipped' : ''}"
                data-item="${entry.id}"
                title="${item?.desc || ''}"
              >
                <span>${item?.name || entry.id}</span>
                <span>x${entry.qty}${equipped ? ' ★' : ''}</span>
              </button>
            `;
          }).join('') : '<p class="tiny muted">Рюкзак пуст. Возьмите инструменты на Складе.</p>'}
        </div>
        ${hasThermos ? `
          <div class="actions" style="margin-top:8px">
            <button type="button" id="useThermosBtn" class="tiny" style="width:100%">[ ВЫПИТЬ КОФЕ ИЗ ТЕРМОСА (+35%) ]</button>
          </div>
        ` : ''}
      </div>

      <div class="panel">
        <div class="eyebrow">ЖУРНАЛ СТАНЦИИ</div>
        <h3>Лента событий</h3>
        <div id="sideLogBox" class="mono-box tiny log-box">${s.logs.slice(0, 14).join('\n')}</div>
      </div>
    </aside>
  `;

  const notesEl = container.querySelector('#playerNotesInput');
  if (notesEl) {
    notesEl.addEventListener('input', () => updatePlayerNotes(notesEl.value));
  }

  const archBtn = container.querySelector('#sideArchiveBtn');
  if (archBtn) archBtn.onclick = () => openTerminalModal('archive');

  const thermosBtn = container.querySelector('#useThermosBtn');
  if (thermosBtn) thermosBtn.onclick = () => useThermosCoffee();

  container.querySelectorAll('.inv-item').forEach((btn) => {
    btn.onclick = () => equipItem(btn.dataset.item);
  });

  const onSideTick = () => {
    if (!container.isConnected) {
      bus.off('time:tick', onSideTick);
      container._onSideTick = null;
      return;
    }
    const cur = store.get();
    const tagEl = container.querySelector('#sideShiftTag');
    const taskEl = container.querySelector('#sideTaskList');
    const shiftNoticeEl = container.querySelector('#sideShiftNotice');
    const logEl = container.querySelector('#sideLogBox');
    if (tagEl) tagEl.textContent = `${cur.dailyShift.credits || 0} КР · ${cur.dailyShift.reputation ?? 60}%`;
    if (taskEl) {
      taskEl.innerHTML = cur.dailyShift.tasks.map((t) => `
        <div class="task-row tiny ${t.done ? 'done' : ''}">
          <span>${t.done ? '[✓]' : '[ ]'}</span>
          <span>${t.title}</span>
        </div>
      `).join('');
    }
    if (shiftNoticeEl) {
      const done = cur.dailyShift.tasks.every((t) => t.done);
      shiftNoticeEl.innerHTML = cur.dailyShift.submitted
        ? '<div class="notice good tiny" style="margin-top:8px">Сменный отчёт передан, талоны ОМТС зачислены.</div>'
        : done
          ? '<div class="notice tiny" style="margin-top:8px">Наряд готов! Сдайте отчёт на Рабочем ПК в Диспетчерской для премии ОМТС.</div>'
          : '';
    }
    if (logEl) {
      logEl.textContent = cur.logs.slice(0, 14).join('\n');
    }
  };
  container._onSideTick = onSideTick;
  bus.on('time:tick', onSideTick);
}
