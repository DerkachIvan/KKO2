import { store } from '../../core/state.js';
import { bus } from '../../core/eventBus.js';
import { FAULT_CATALOG, ITEMS } from '../../data/worldData.js';
import {
  returnToWarehouse,
  takeFromWarehouse
} from '../../systems/inventorySystem.js';
import { renderRepairBench } from '../interactive/repairBenchView.js';
import {
  renderBatteryChargeFlow,
  renderServerCoolingFlow,
  renderWorkshopCraftFlow
} from '../interactive/maintenanceViews.js';

export function renderServerTerminal(container) {
  if (container._onSrvTick) {
    bus.off('time:tick', container._onSrvTick);
    container._onSrvTick = null;
  }
  const s = store.get();
  const srv = s.equipment.server_rack;
  const powered = s.power.breakers.server_room;

  container.innerHTML = `
    <div class="eyebrow">СЕРВЕРНАЯ // СТОЙКА ОБРАБОТКИ ТЕЛЕМЕТРИИ</div>
    <h3>Охлаждение и состояние серверов</h3>
    <div id="srvMetricsBox" class="mono-box tiny" style="margin-bottom:10px">
ПИТАНИЕ ПОМЕЩЕНИЯ: ${powered ? 'ПОДАНО' : 'ОТКЛЮЧЕНО'}
ТЕМПЕРАТУРА СТОЙКИ: ${Math.round(srv.temp)}°C (КРИТИЧНО ≥ 85°C)
ЗДОРОВЬЕ УЗЛА: ${srv.health}%
АКТИВНАЯ ЗАГРУЗКА: ${s.signals.activeDownload ? `${s.signals.activeDownload.id} (${Math.round((s.signals.activeDownload.progress / s.signals.activeDownload.total) * 100)}%)` : 'НЕТ'}
    </div>
    <div class="actions">
      <button type="button" id="btnCoolSrv">[ ОБСЛУЖИТЬ ОХЛАЖДЕНИЕ СТОЙКИ ]</button>
    </div>
    ${srv.faults.length ? `
      <div class="line"></div>
      <div class="notice warning tiny">НЕИСПРАВНОСТИ СЕРВЕРНОЙ:</div>
      <div class="actions">
        ${srv.faults.map((f) => {
          const fd = FAULT_CATALOG[f];
          return `<button type="button" class="srv-rep" data-fault="${f}">[ ПОЧИНИТЬ: ${fd.label} ]</button>`;
        }).join('')}
      </div>
    ` : ''}
  `;

  container.querySelector('#btnCoolSrv').onclick = () => {
    renderServerCoolingFlow(container, {
      onDone: () => renderServerTerminal(container),
      onCancel: () => renderServerTerminal(container)
    });
  };
  container.querySelectorAll('.srv-rep').forEach((btn) => {
    btn.onclick = () => {
      renderRepairBench(container, {
        equipId: 'server_rack',
        faultId: btn.dataset.fault,
        onDone: () => renderServerTerminal(container),
        onCancel: () => renderServerTerminal(container)
      });
    };
  });

  const onSrvTick = () => {
    if (!container.isConnected) {
      bus.off('time:tick', onSrvTick);
      container._onSrvTick = null;
      return;
    }
    const cur = store.get();
    const curSrv = cur.equipment.server_rack;
    const mEl = container.querySelector('#srvMetricsBox');
    if (mEl) {
      const dl = cur.signals.activeDownload;
      mEl.textContent = `ПИТАНИЕ ПОМЕЩЕНИЯ: ${cur.power.breakers.server_room ? 'ПОДАНО' : 'ОТКЛЮЧЕНО'}\nТЕМПЕРАТУРА СТОЙКИ: ${Math.round(curSrv.temp)}°C (КРИТИЧНО ≥ 85°C)\nЗДОРОВЬЕ УЗЛА: ${curSrv.health}%\nАКТИВНАЯ ЗАГРУЗКА: ${dl ? `${dl.id} (${Math.round((dl.progress / dl.total) * 100)}%)` : 'НЕТ'}`;
    }
  };
  container._onSrvTick = onSrvTick;
  bus.on('time:tick', onSrvTick);
}

export function renderWorkshopTerminal(container) {
  const s = store.get();
  const craftable = ['fuse', 'cable_coil', 'filter_board', 'relay_block'];
  const damaged = Object.values(s.equipment).filter((e) => e.faults.length > 0 && !e.roomId.startsWith('territory:'));

  container.innerHTML = `
    <div class="split">
      <div class="panel">
        <div class="eyebrow">МАСТЕРСКАЯ // ВЕРСТАК И ЗАРЯДКА</div>
        <h3>Сборка деталей и обслуживание</h3>
        <p class="tiny muted">На верстаке (при наличии паяльника и питания) можно изготовить запасные части и зарядить аккумулятор до 100% через ЗУ-12.</p>
        <div class="mono-box tiny" style="margin:8px 0">ЗАРЯД ПОЛЕВОГО АККУМУЛЯТОРА: ${Math.round(s.battery)}%</div>
        <div class="actions">
          <button type="button" id="btnChargeBat">[ ПОДКЛЮЧИТЬ К ЗУ-12 (ЗАРЯДКА АКБ) ]</button>
        </div>
        <div class="line"></div>
        <div class="eyebrow">ИЗГОТОВЛЕНИЕ ЗАПЧАСТЕЙ НА ВЕРСТАКЕ</div>
        <div class="actions">
          ${craftable.map((id) => `<button type="button" class="craft-btn" data-id="${id}">[ СОБРАТЬ: ${ITEMS[id].name} ]</button>`).join('')}
        </div>
      </div>

      <div class="panel">
        <div class="eyebrow">ДИАГНОСТИКА ВНУТРЕННИХ УЗЛОВ</div>
        <h3>Ремонт модулей станции</h3>
        ${damaged.length ? damaged.map((eq) => `
          <div class="doc">
            <strong>${eq.name}</strong>
            <div class="actions">
              ${eq.faults.map((f) => `<button type="button" class="ws-rep" data-eq="${eq.id}" data-fault="${f}">[ ПОЧИНИТЬ: ${FAULT_CATALOG[f]?.label} ]</button>`).join('')}
            </div>
          </div>
        `).join('') : '<div class="notice good tiny">ВНУТРИ БАЗЫ НЕТ ПОВРЕЖДЁННЫХ МОДУЛЕЙ</div>'}
      </div>
    </div>
  `;

  container.querySelector('#btnChargeBat').onclick = () => {
    renderBatteryChargeFlow(container, {
      onDone: () => renderWorkshopTerminal(container),
      onCancel: () => renderWorkshopTerminal(container)
    });
  };
  container.querySelectorAll('.craft-btn').forEach((btn) => {
    btn.onclick = () => {
      renderWorkshopCraftFlow(container, {
        partId: btn.dataset.id,
        onDone: () => renderWorkshopTerminal(container),
        onCancel: () => renderWorkshopTerminal(container)
      });
    };
  });
  container.querySelectorAll('.ws-rep').forEach((btn) => {
    btn.onclick = () => {
      renderRepairBench(container, {
        equipId: btn.dataset.eq,
        faultId: btn.dataset.fault,
        onDone: () => renderWorkshopTerminal(container),
        onCancel: () => renderWorkshopTerminal(container)
      });
    };
  });
}

export function renderWarehouseTerminal(container) {
  const s = store.get();

  container.innerHTML = `
    <div class="eyebrow">СКЛАД ЗАПЧАСТЕЙ // СТЕЛЛАЖ ИНСТРУМЕНТА И ЗИП</div>
    <h3>Выдача оборудования монтёру</h3>
    <p class="tiny muted">Возьмите необходимые инструменты и расходники в рюкзак перед ремонтом или вылазкой.</p>
    <div class="grid2" style="margin-top:10px">
      ${Object.values(ITEMS).map((item) => {
        const stock = s.warehouse[item.id] || 0;
        const inBag = s.inventory.find((i) => i.id === item.id)?.qty || 0;
        return `
          <div class="doc" style="margin:0">
            <div class="row">
              <strong>${item.name}</strong>
              <span class="tiny muted">${item.kind === 'tool' ? 'ИНСТРУМЕНТ' : 'РАСХОДНИК'}</span>
            </div>
            <p class="tiny">${item.desc}</p>
            <div class="row tiny" style="margin-top:6px">
              <span>НА СКЛАДЕ: <b>${stock}</b> · В РЮКЗАКЕ: <b class="good">${inBag}</b></span>
              <div class="actions" style="margin:0">
                <button type="button" class="wh-take" data-id="${item.id}" ${stock <= 0 ? 'disabled' : ''}>[ ВЗЯТЬ ]</button>
                <button type="button" class="wh-put" data-id="${item.id}" ${inBag <= 0 ? 'disabled' : ''}>[ СДАТЬ ]</button>
              </div>
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;

  container.querySelectorAll('.wh-take').forEach((btn) => {
    btn.onclick = () => {
      takeFromWarehouse(btn.dataset.id);
      renderWarehouseTerminal(container);
    };
  });
  container.querySelectorAll('.wh-put').forEach((btn) => {
    btn.onclick = () => {
      returnToWarehouse(btn.dataset.id);
      renderWarehouseTerminal(container);
    };
  });
}
