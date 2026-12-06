import { store } from '../../core/state.js';
import { bus } from '../../core/eventBus.js';
import { ARCHIVE_RECORDS } from '../../data/loreData.js';
import { ITEMS, OMTS_SUPPLIES, STATION_UPGRADES } from '../../data/worldData.js';
import {
  evaluateDailyTasks,
  formatTime,
  getDayPeriodLabel,
  submitDailyShiftReport
} from '../../systems/timeSystem.js';
import { getMaxGridLoadKw, getStationPowerState } from '../../systems/equipmentSystem.js';
import {
  getShiftRewardBreakdown,
  hasUpgrade,
  orderOmtsSupply,
  purchaseStationUpgrade
} from '../../systems/supplySystem.js';

let activePcTab = 'shift';

export function renderPcTerminal(container, openTerminal) {
  if (container._onPcTick) {
    bus.off('time:tick', container._onPcTick);
    container._onPcTick = null;
  }
  const s = store.get();
  evaluateDailyTasks();
  const p = getStationPowerState();
  const maxKw = getMaxGridLoadKw(s);
  const unreadArchive = ARCHIVE_RECORDS.filter((r) => r.available(s) && !s.archiveRead.includes(r.id)).length;
  const faulted = Object.values(s.equipment).filter((e) => e.faults.length > 0);
  const doneTasks = s.dailyShift.tasks.filter((t) => t.done).length;
  const reward = getShiftRewardBreakdown(s);
  const rep = s.dailyShift.reputation ?? 60;
  const austerity = rep <= 35 || (s.dailyShift.missedShifts || 0) >= 2;

  container.innerHTML = `
    <div class="actions" style="margin-top:0;margin-bottom:12px">
      <button type="button" id="pcTabShift" class="${activePcTab === 'shift' ? 'active-node' : ''}">
        [ НАРЯД СМЕНЫ И ДИАГНОСТИКА ]
      </button>
      <button type="button" id="pcTabOmts" class="${activePcTab === 'omts' ? 'active-node' : ''}">
        [ СНАБЖЕНИЕ ОМТС И АПГРЕЙДЫ (${s.dailyShift.credits || 0} КР.) ]
      </button>
    </div>

    ${activePcTab === 'shift' ? `
      <div class="split">
        <div class="panel" style="margin:0">
          <div class="eyebrow">РАБОЧИЙ ПК ДИСПЕТЧЕРА // СМЕНА ДЕНЬ ${s.day}</div>
          <h3 id="pcShiftHeading">Наряд-задание на смену (${formatTime(s.timeMinutes)} · ${getDayPeriodLabel(s.timeMinutes)})</h3>
          <div id="pcShiftMetrics" class="mono-box tiny" style="margin-bottom:10px">
НАПРЯЖЕНИЕ ШИН: ${p.voltage.toFixed(1)} V // ЧАСТОТА: ${p.frequency.toFixed(2)} Гц
НАГРУЗКА СЕТИ: ${p.loadKw} / ${maxKw} кВт // СЕРВЕРНАЯ: ${Math.round(s.equipment.server_rack.temp)}°C
ТАЛОНЫ ОМТС: ${s.dailyShift.credits || 0} КР. // РЕЙТИНГ РЭС: ${rep}% (СЕРИЯ: ${s.dailyShift.streak || 0})
          </div>
          ${s.dailyShift.lastDispatchMsg ? `
            <div class="notice ${austerity || s.dailyShift.missedShifts > 0 ? 'warning' : ''} tiny" style="margin-bottom:10px">
              ${s.dailyShift.lastDispatchMsg}
            </div>
          ` : ''}
          <div id="pcTaskList" class="task-list">
            ${s.dailyShift.tasks.map((t) => `
              <div class="task-row ${t.done ? 'done' : ''}">
                <span>${t.done ? '[ ВЫПОЛНЕНО ]' : '[ ОЖИДАЕТ ]'}</span>
                <span>${t.title}</span>
              </div>
            `).join('')}
          </div>
          <div class="mono-box tiny" style="margin-top:10px">
РАСЧЁТ ПРЕМИИ ЗА СМЕНУ: ${reward.total} КР. ОМТС
(База ${reward.base} + Серия +${reward.streakBonus} + Новый сигнал +${reward.newSignalBonus} + Кадр CCTV +${reward.cctvBonus})
          </div>
          <div class="actions">
            <button type="button" id="pcSubmitShift" ${s.dailyShift.submitted || doneTasks < s.dailyShift.tasks.length ? 'disabled' : ''}>
              ${s.dailyShift.submitted ? '[ ОТЧЁТ ПЕРЕДАН В РЭС ]' : `[ СДАТЬ ОТЧЁТ (+${reward.total} КР.) ]`}
            </button>
            <button type="button" id="pcOpenArchive">[ ОТКРЫТЬ АРХИВ (${unreadArchive} НОВ.) ]</button>
          </div>
        </div>

        <div class="panel" style="margin:0">
          <div class="eyebrow">ДИАГНОСТИКА СТАНЦИИ</div>
          <h3>Сводка узлов и статус РЭС</h3>
          ${austerity ? `
            <div class="notice warning tiny" style="margin-bottom:8px">
              ЛИМИТНЫЙ РЕЖИМ РЭС: из-за пропусков смен внешнее питание нестабильно, утренняя дотация отключена. Сдавайте отчёты для восстановления рейтинга (&gt;35%).
            </div>
          ` : ''}
          ${faulted.length ? `
            <div class="notice warning tiny">ОБНАРУЖЕНЫ ПОЛОМКИ (${faulted.length}):</div>
            <ul class="tiny" style="padding-left:16px;margin:8px 0">
              ${faulted.map((e) => `<li><b>${e.name}</b> — ${e.faults.join(', ')}</li>`).join('')}
            </ul>
          ` : '<div class="notice good tiny">ВСЕ СИСТЕМЫ СТАНЦИИ ИСПРАВНЫ</div>'}
          <div class="line"></div>
          <div class="eyebrow">СВОДКА ДЕЖУРНОГО</div>
          <p class="tiny muted">Допуск: ${s.clearanceLevel} / 3 · Пройдено смен: ${s.dailyShift.totalShiftsCompleted} · Установлено апгрейдов: ${(s.dailyShift.upgrades || []).length} / ${STATION_UPGRADES.length}</p>
          <div class="actions">
            <button type="button" id="pcOpenEvidence">[ СВИДЕТЕЛЬСТВА ]</button>
            <button type="button" id="pcOpenEng">[ СХЕМА №0 ]</button>
          </div>
        </div>
      </div>
    ` : `
      <div class="split">
        <div class="panel" style="margin:0">
          <div class="eyebrow">ОТДЕЛ МАТЕРИАЛЬНО-ТЕХНИЧЕСКОГО СНАБЖЕНИЯ // БАЛАНС: ${s.dailyShift.credits || 0} КР.</div>
          <h3>Заказ ЗИП и расходников</h3>
          <p class="tiny muted">Заказанный ЗИП мгновенно поступает на Склад (термос кофе — сразу в рюкзак).</p>
          <div class="grid2" style="margin-top:8px">
            ${OMTS_SUPPLIES.map((sup) => {
              const item = ITEMS[sup.id];
              const canAfford = (s.dailyShift.credits || 0) >= sup.price;
              const stock = sup.target === 'inventory'
                ? (s.inventory.find((i) => i.id === sup.id)?.qty || 0)
                : (s.warehouse[sup.id] || 0);
              return `
                <div class="doc" style="margin:0">
                  <div class="row">
                    <strong>${item?.name || sup.id}</strong>
                    <span class="amber-val">${sup.price} КР.</span>
                  </div>
                  <p class="tiny">${sup.desc}</p>
                  <div class="row tiny" style="margin-top:6px">
                    <span class="muted">${sup.target === 'inventory' ? 'В РЮКЗАКЕ' : 'НА СКЛАДЕ'}: <b>${stock}</b></span>
                    <button type="button" class="omts-buy-sup" data-id="${sup.id}" ${canAfford ? '' : 'disabled'}>[ ЗАКАЗАТЬ ]</button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>

        <div class="panel" style="margin:0">
          <div class="eyebrow">ТЕХНИЧЕСКАЯ МОДЕРНИЗАЦИЯ СТАНЦИИ</div>
          <h3>Улучшения ОМТС</h3>
          <div style="display:grid;gap:8px;margin-top:8px">
            ${STATION_UPGRADES.map((u) => {
              const owned = hasUpgrade(u.id, s);
              const canAfford = (s.dailyShift.credits || 0) >= u.price;
              return `
                <div class="doc" style="margin:0">
                  <div class="row">
                    <strong>${u.name}</strong>
                    <span class="tiny ${owned ? 'good' : 'amber-val'}">${owned ? 'УСТАНОВЛЕНО' : `${u.price} КР.`}</span>
                  </div>
                  <div class="tiny good" style="margin-top:2px">${u.effectLabel}</div>
                  <p class="tiny">${u.desc}</p>
                  <div class="actions" style="margin-top:6px">
                    <button type="button" class="omts-buy-upg" data-id="${u.id}" ${owned || !canAfford ? 'disabled' : ''}>
                      ${owned ? '[ АКТИВНО ]' : `[ УСТАНОВИТЬ · ${u.price} КР. ]`}
                    </button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      </div>
    `}
  `;

  container.querySelector('#pcTabShift').onclick = () => {
    activePcTab = 'shift';
    renderPcTerminal(container, openTerminal);
  };
  container.querySelector('#pcTabOmts').onclick = () => {
    activePcTab = 'omts';
    renderPcTerminal(container, openTerminal);
  };

  if (activePcTab === 'shift') {
    container.querySelector('#pcSubmitShift').onclick = () => {
      submitDailyShiftReport();
      renderPcTerminal(container, openTerminal);
    };
    container.querySelector('#pcOpenArchive').onclick = () => openTerminal('archive');
    container.querySelector('#pcOpenEvidence').onclick = () => openTerminal('evidence');
    container.querySelector('#pcOpenEng').onclick = () => openTerminal('engineering');
  } else {
    container.querySelectorAll('.omts-buy-sup').forEach((btn) => {
      btn.onclick = () => {
        orderOmtsSupply(btn.dataset.id);
        renderPcTerminal(container, openTerminal);
      };
    });
    container.querySelectorAll('.omts-buy-upg').forEach((btn) => {
      btn.onclick = () => {
        purchaseStationUpgrade(btn.dataset.id);
        renderPcTerminal(container, openTerminal);
      };
    });
  }

  const onPcTick = () => {
    if (!container.isConnected) {
      bus.off('time:tick', onPcTick);
      container._onPcTick = null;
      return;
    }
    const cur = store.get();
    const curP = getStationPowerState();
    const curMaxKw = getMaxGridLoadKw(cur);
    const curRep = cur.dailyShift.reputation ?? 60;
    const hEl = container.querySelector('#pcShiftHeading');
    const mEl = container.querySelector('#pcShiftMetrics');
    const tEl = container.querySelector('#pcTaskList');
    const subBtn = container.querySelector('#pcSubmitShift');
    if (hEl) hEl.textContent = `Наряд-задание на смену (${formatTime(cur.timeMinutes)} · ${getDayPeriodLabel(cur.timeMinutes)})`;
    if (mEl) {
      mEl.textContent = `НАПРЯЖЕНИЕ ШИН: ${curP.voltage.toFixed(1)} V // ЧАСТОТА: ${curP.frequency.toFixed(2)} Гц\nНАГРУЗКА СЕТИ: ${curP.loadKw} / ${curMaxKw} кВт // СЕРВЕРНАЯ: ${Math.round(cur.equipment.server_rack.temp)}°C\nТАЛОНЫ ОМТС: ${cur.dailyShift.credits || 0} КР. // РЕЙТИНГ РЭС: ${curRep}% (СЕРИЯ: ${cur.dailyShift.streak || 0})`;
    }
    if (tEl) {
      tEl.innerHTML = cur.dailyShift.tasks.map((t) => `
        <div class="task-row ${t.done ? 'done' : ''}">
          <span>${t.done ? '[ ВЫПОЛНЕНО ]' : '[ ОЖИДАЕТ ]'}</span>
          <span>${t.title}</span>
        </div>
      `).join('');
    }
    if (subBtn) {
      const doneCount = cur.dailyShift.tasks.filter((t) => t.done).length;
      subBtn.disabled = cur.dailyShift.submitted || doneCount < cur.dailyShift.tasks.length;
    }
  };
  container._onPcTick = onPcTick;
  bus.on('time:tick', onPcTick);
}
