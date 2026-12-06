import { store } from '../../core/state.js';
import { FAULT_CATALOG, ITEMS, STATION_ROOMS } from '../../data/worldData.js';
import {
  getMaxGridLoadKw,
  getStationPowerState,
  toggleBreaker,
  toggleGenerator
} from '../../systems/equipmentSystem.js';
import { renderRepairBench } from '../interactive/repairBenchView.js';
import { renderGeneratorRefuelFlow, renderGeneratorStartFlow } from '../interactive/maintenanceViews.js';

export function renderPowerTerminal(container) {
  const s = store.get();
  const p = getStationPowerState();
  const gen = s.equipment.generator_unit;
  const sw = s.equipment.switchboard;

  const breakerRooms = STATION_ROOMS.filter((r) => r.hasBreaker);

  container.innerHTML = `
    <div class="split">
      <div class="panel">
        <div class="eyebrow">ЭЛЕКТРОЩИТОВАЯ // ГЛАВНЫЙ ЩИТ ГРЩ</div>
        <h3>Автоматы помещений и нагрузка шин</h3>
        <div class="mono-box tiny" style="margin-bottom:10px">
ВНЕШНЯЯ ЛИНИЯ РЭС: ${p.gridOnline ? 'АКТИВНА (220.0 В)' : 'ОТКЛЮЧЕНА (БЛЭКАУТ)'}
НУЛЕВАЯ ФАЗА КОНТУРА: ${s.zeroPhase ? 'АКТИВНА (НЕСУЩАЯ 50.00 Гц УДЕРЖИВАЕТСЯ)' : 'НЕТ'}
ТЕКУЩАЯ НАГРУЗКА: ${p.loadKw} / ${getMaxGridLoadKw(s)} кВт
        </div>
        <div class="grid2">
          ${breakerRooms.map((r) => {
            const on = s.power.breakers[r.id] !== false;
            return `
              <div class="doc" style="margin:0">
                <div class="row">
                  <strong>${r.name}</strong>
                  <span class="tiny ${on ? 'good' : 'alarm'}">${on ? 'ВКЛ' : 'ВЫКЛ'}</span>
                </div>
                <button type="button" class="brk-btn" data-room="${r.id}" style="margin-top:8px;width:100%">
                  ${on ? '[ ОТКЛЮЧИТЬ АВТОМАТ ]' : '[ ВКЛЮЧИТЬ АВТОМАТ ]'}
                </button>
              </div>
            `;
          }).join('')}
        </div>
        ${sw.faults.length ? `
          <div class="line"></div>
          <div class="notice warning tiny">НЕИСПРАВНОСТЬ ГРЩ: ${sw.faults.map((f) => FAULT_CATALOG[f]?.label).join(', ')}</div>
          <div class="actions">
            ${sw.faults.map((f) => {
              const fd = FAULT_CATALOG[f];
              return `<button type="button" class="rep-btn" data-eq="switchboard" data-fault="${f}">[ ПОЧИНИТЬ: ${fd.label} (${ITEMS[fd.part]?.name || 'Инструмент'}) ]</button>`;
            }).join('')}
          </div>
        ` : ''}
      </div>

      <div class="panel">
        <div class="eyebrow">ГЕНЕРАТОРНАЯ // ДИЗЕЛЬ-ГЕНЕРАТОР ДГ-12</div>
        <h3>Резервное питание станции</h3>
        <div class="mono-box tiny" style="margin-bottom:10px">
СОСТОЯНИЕ: ${p.genActive ? 'РАБОТАЕТ' : 'ОСТАНОВЛЕН'}
ТОПЛИВО В БАКЕ: ${Math.round(s.power.generatorFuel)}%
ТЕМПЕРАТУРА: ${Math.round(gen.temp)}°C // ИЗНОС: ${100 - gen.health}%
        </div>
        <div class="actions">
          <button type="button" id="btnGenToggle">${s.power.generatorRunning ? '[ ОСТАНОВИТЬ ДГ-12 ]' : '[ ЗАПУСТИТЬ ДГ-12 ]'}</button>
          <button type="button" id="btnGenFuel">[ ЗАПРАВИТЬ КАНИСТРУ ]</button>
        </div>
        ${gen.faults.length ? `
          <div class="line"></div>
          <div class="notice warning tiny">ПОЛОМКИ ДГ-12:</div>
          <div class="actions">
            ${gen.faults.map((f) => {
              const fd = FAULT_CATALOG[f];
              return `<button type="button" class="rep-btn" data-eq="generator_unit" data-fault="${f}">[ УСТРАНИТЬ: ${fd.label} ]</button>`;
            }).join('')}
          </div>
        ` : '<p class="tiny good" style="margin-top:10px">ГЕНЕРАТОР ТЕХНИЧЕСКИ ИСПРАВЕН</p>'}
      </div>
    </div>
  `;

  container.querySelectorAll('.brk-btn').forEach((btn) => {
    btn.onclick = () => {
      toggleBreaker(btn.dataset.room);
      renderPowerTerminal(container);
    };
  });

  container.querySelector('#btnGenToggle').onclick = () => {
    if (s.power.generatorRunning) {
      toggleGenerator();
      renderPowerTerminal(container);
    } else {
      renderGeneratorStartFlow(container, {
        onDone: () => renderPowerTerminal(container),
        onCancel: () => renderPowerTerminal(container)
      });
    }
  };
  container.querySelector('#btnGenFuel').onclick = () => {
    renderGeneratorRefuelFlow(container, {
      onDone: () => renderPowerTerminal(container),
      onCancel: () => renderPowerTerminal(container)
    });
  };
  container.querySelectorAll('.rep-btn').forEach((btn) => {
    btn.onclick = () => {
      renderRepairBench(container, {
        equipId: btn.dataset.eq,
        faultId: btn.dataset.fault,
        onDone: () => renderPowerTerminal(container),
        onCancel: () => renderPowerTerminal(container)
      });
    };
  });
}
