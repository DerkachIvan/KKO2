import { store } from '../core/state.js';
import { bus } from '../core/eventBus.js';
import { FAULT_CATALOG, TERRITORY_NODES } from '../data/worldData.js';
import { getAntennaInfo, tuneAntennaMasts } from '../systems/equipmentSystem.js';
import { openRepairModal } from './terminalModal.js';
import { inspectWorldProp } from '../systems/explorationSystem.js';
import {
  isNodeUnlocked,
  lootWorldNode,
  performFieldExpeditionStep,
  returnToStation,
  travelToWorldNode
} from '../systems/territorySystem.js';
import { isNight } from '../systems/timeSystem.js';
import { drawGrid } from './canvasUtils.js';

export function renderTerritoryView(container) {
  const s = store.get();
  const currentId = s.currentLocation.id || 'base';
  const currentNode = TERRITORY_NODES.find((n) => n.id === currentId) || TERRITORY_NODES[0];
  const unlockedNodes = TERRITORY_NODES.filter((n) => isNodeUnlocked(n));
  const night = isNight(s.timeMinutes);
  const eq = currentNode.equipId ? s.equipment[currentNode.equipId] : null;
  const antInfo = currentNode.id === 'antenna_field' ? getAntennaInfo(s) : null;
  const canLoot = currentNode.loot && !s.world.lootedNodes.includes(currentNode.id);
  const props = currentNode.inspectables || [];

  container.innerHTML = `
    <div class="panel">
      <div class="headrow">
        <div>
          <div class="eyebrow">ВНЕШНИЙ КОНТУР // КАРТА ТЕРРИТОРИИ</div>
          <h2>Просеки, объекты и окрестности станции</h2>
        </div>
        <div class="actions" style="margin-top:0">
          <button type="button" id="backToStationBtn">[ ← ВЕРНУТЬСЯ НА СТАНЦИЮ ]</button>
        </div>
      </div>

      ${night ? `
        <div class="notice warning tiny" style="margin-bottom:10px">
          НОЧНОЕ ВРЕМЯ: видимость снижена, переходы расходуют больше заряда. Для дальних точек требуется фонарь монтёра.
        </div>
      ` : ''}

      <div class="split">
        <div>
          <canvas id="territoryCanvas" width="520" height="445"></canvas>
          <p class="tiny muted">Выберите ориентир на схеме или в списке справа для пешего перехода.</p>
        </div>

        <div>
          <div class="eyebrow">УЗЛЫ И ОРИЕНТИРЫ (${unlockedNodes.length} / ${TERRITORY_NODES.length})</div>
          <div style="display:grid;gap:5px;margin-top:8px;max-height:430px;overflow-y:auto">
            ${unlockedNodes.map((n) => {
              const isHere = n.id === currentNode.id;
              const nodeEq = n.equipId ? s.equipment[n.equipId] : null;
              const hasFault = nodeEq && nodeEq.faults.length > 0;
              return `
                <button
                  type="button"
                  class="world-node-btn ${isHere ? 'active-node' : ''}"
                  data-node="${n.id}"
                  style="text-align:left;padding:7px 9px"
                >
                  <b>${n.name}</b>
                  <span class="tiny muted" style="display:block">
                    ${isHere ? 'ВЫ ЗДЕСЬ' : `Путь: ${n.travelMin} мин · АКБ −${n.batteryCost}%`}
                    ${hasFault ? ' · <span class="alarm">НЕИСПРАВНОСТЬ</span>' : ''}
                  </span>
                </button>
              `;
            }).join('')}
          </div>
        </div>
      </div>
    </div>

    <div class="panel">
      <div class="headrow">
        <div>
          <div class="eyebrow">ТЕКУЩАЯ ТОЧКА // ${currentNode.coords || 'ОКРЕСТНОСТИ РЭС'}</div>
          <h3>${currentNode.name}</h3>
        </div>
        <span class="tag">АКБ: ${Math.round(s.battery)}% · БОДРОСТЬ: ${Math.round(s.stamina)}%</span>
      </div>
      <p>${currentNode.desc}</p>

      ${props.length ? `
        <div class="line"></div>
        <div class="eyebrow">ОСМОТР ОБЪЕКТОВ НА МЕСТНОСТИ</div>
        <div class="grid2" style="margin-top:8px">
          ${props.map((prop) => {
            const inspected = s.world.inspectedProps.includes(prop.id);
            return `
              <div class="prop-card ${inspected ? 'inspected' : ''}">
                <div class="headrow">
                  <b>${prop.name}</b>
                  <span class="tiny ${inspected ? 'good' : 'muted'}">${inspected ? 'ОСМОТРЕНО' : 'НЕ ОСМОТРЕНО'}</span>
                </div>
                <div class="actions" style="margin-top:8px">
                  <button type="button" class="inspect-ext-prop" data-prop="${prop.id}">
                    ${inspected ? '[ ОСМОТРЕТЬ ПОВТОРНО ]' : '[ ОСМОТРЕТЬ ]'}
                  </button>
                </div>
              </div>
            `;
          }).join('')}
        </div>
        ${s.world.lastInspectionNote ? `
          <div class="mono-box tiny" style="margin-top:10px">${s.world.lastInspectionNote}</div>
        ` : ''}
      ` : ''}

      ${eq ? `
        <div class="line"></div>
        <div class="eyebrow">НАРУЖНОЕ ОБОРУДОВАНИЕ УЗЛА</div>
        <div class="mono-box tiny" style="margin-top:6px">
ОБЪЕКТ: ${eq.name}
СОСТОЯНИЕ: ${Math.round(eq.health)}%
НЕИСПРАВНОСТИ: ${eq.faults.length ? eq.faults.map((f) => FAULT_CATALOG[f]?.label || f).join(', ') : 'НЕТ (НОРМА)'}
        </div>
        ${eq.faults.length ? `
          <div class="actions">
            ${eq.faults.map((f) => `
              <button type="button" class="world-fix-btn" data-equip="${eq.id}" data-fault="${f}">
                [ ПОЧИНИТЬ: ${FAULT_CATALOG[f]?.label || f} ]
              </button>
            `).join('')}
          </div>
        ` : ''}
      ` : ''}

      ${currentNode.id === 'antenna_field' && antInfo ? `
        <div class="line"></div>
        <div class="headrow">
          <div>
            <div class="eyebrow">ЮСТИРОВКА АНТЕННЫХ МАЧТ А1–А3</div>
            <h3>Тонкое сведение фазового контура</h3>
          </div>
          <span id="antAlignBadge" class="tag">КОНТУР: ${antInfo.alignment}% · ±${antInfo.angularErrorDeg}°</span>
        </div>
        <p class="tiny muted">Точность юстировки мачт определяет уровень захвата сигналов (SNR) и сходимость лучей в Триангуляторе (требуется ≥80%). Выставляйте мачты по максимальному отклику контура.</p>
        ${eq && eq.faults.length ? `
          <div class="notice warning tiny" style="margin:8px 0">
            Сначала устраните аварию мачты выше, затем выполните тонкую юстировку.
          </div>
        ` : ''}
        <div class="grid3" style="margin-top:10px">
          ${['Мачта А1 (Северная)', 'Мачта А2 (Средняя)', 'Мачта А3 (Западная)'].map((label, idx) => {
            const val = antInfo.mastTuning[idx];
            const mastMatch = Math.max(0, Math.min(100, Math.round(100 - Math.abs(val - antInfo.mastTargets[idx]) * 2)));
            return `
              <label class="tiny">${label}
                <input class="mast-slider" data-idx="${idx}" type="range" min="0" max="100" step="1" value="${val}">
                <div class="row tiny muted">
                  <span>УГОЛ: <b class="mast-val" data-idx="${idx}">${val}</b></span>
                  <span>ОТКЛИК: <b class="mast-match" data-idx="${idx}">${mastMatch}%</b></span>
                </div>
              </label>
            `;
          }).join('')}
        </div>
        <div id="antTuneNotice" class="notice ${antInfo.alignment >= 80 ? 'good' : 'warning'} tiny" style="margin-top:10px">
          ${antInfo.alignment >= 80
            ? `КОНТУР СТАБИЛЕН (${antInfo.alignment}%) — ПРИЁМ И ТРИАНГУЛЯЦИЯ В ДОПУСКЕ (±${antInfo.angularErrorDeg}°)`
            : `РАССТРОЙКА КОНТУРА (${antInfo.alignment}%) — СНИЖЕН ЗАХВАТ СИГНАЛОВ И ЛУЧИ ТРИАНГУЛЯТОРА СМЕЩЕНЫ НА ±${antInfo.angularErrorDeg}°`}
        </div>
        <div class="actions">
          <button type="button" id="saveMastTuneBtn" ${eq && eq.faults.length ? 'disabled' : ''}>
            [ СОХРАНИТЬ ЮСТИРОВКУ МАЧТ ]
          </button>
        </div>
      ` : ''}

      ${currentNode.loot ? `
        <div class="actions">
          <button type="button" id="lootNodeBtn" ${canLoot ? '' : 'disabled'}>
            ${canLoot ? '[ ОСМОТРЕТЬ ЯЩИК ЗИП НА УЗЛЕ ]' : '[ ЯЩИК ЗИП УЖЕ ПУСТ ]'}
          </button>
        </div>
      ` : ''}

      ${currentNode.id === 'sector0_core' ? `
        <div class="line"></div>
        <div class="eyebrow">ПОДХОД К ЯДРУ // ПОЛЕВОЕ НАБЛЮДЕНИЕ</div>
        <p class="tiny muted">На подходе к резонатору резкие действия сбивают фазу поля и поднимают шум. Двигайтесь размеренно.</p>
        <div class="grid3" style="margin:8px 0">
          <div class="mono-box tiny">ШАГ: ${s.fieldStep} / 4</div>
          <div class="mono-box tiny">ШУМ: ${s.noise}% (предел 38%)</div>
          <div class="mono-box tiny">СВЕТ: ${s.lightTemp} K</div>
        </div>
        <div class="actions">
          <button type="button" id="fieldStepBtn" ${s.fieldDone ? 'disabled' : ''}>
            ${s.fieldDone ? '[ ЯДРО ДОСТИГНУТО · НУЛЕВАЯ ФАЗА ]' : '[ СДЕЛАТЬ ОСТОРОЖНЫЙ ШАГ К ЯДРУ ]'}
          </button>
        </div>
      ` : ''}
    </div>
  `;

  const canvas = container.querySelector('#territoryCanvas');
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = night ? '#040507' : '#08090b';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  drawGrid(ctx, canvas.width, canvas.height, 44);

  const base = TERRITORY_NODES[0];
  ctx.strokeStyle = 'rgba(255,183,77,0.22)';
  ctx.setLineDash([4, 4]);
  unlockedNodes.forEach((n) => {
    if (n.id === 'base') return;
    ctx.beginPath();
    ctx.moveTo(base.x, base.y);
    ctx.lineTo(n.x, n.y);
    ctx.stroke();
  });
  ctx.setLineDash([]);

  unlockedNodes.forEach((n) => {
    const here = n.id === currentNode.id;
    const nodeEq = n.equipId ? s.equipment[n.equipId] : null;
    const faulted = nodeEq && nodeEq.faults.length > 0;

    ctx.fillStyle = here ? '#ffb74d' : faulted ? '#f87171' : '#4ade80';
    ctx.beginPath();
    ctx.arc(n.x, n.y, here ? 8 : 5, 0, Math.PI * 2);
    ctx.fill();

    if (here) {
      ctx.strokeStyle = '#ffb74d';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(n.x, n.y, 14, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.fillStyle = here ? '#ffb74d' : '#c6a674';
    ctx.font = '10px monospace';
    ctx.fillText(n.id.toUpperCase(), n.x + 11, n.y + 4);
  });

  canvas.onclick = (e) => {
    const r = canvas.getBoundingClientRect();
    const x = (e.clientX - r.left) * (canvas.width / r.width);
    const y = (e.clientY - r.top) * (canvas.height / r.height);
    const hit = unlockedNodes.find((n) => Math.hypot(n.x - x, n.y - y) < 20);
    if (hit) travelToWorldNode(hit.id);
  };

  container.querySelector('#backToStationBtn').onclick = () => {
    s.world.lastInspectionNote = '';
    returnToStation('control_room');
  };
  container.querySelectorAll('.world-node-btn').forEach((btn) => {
    btn.onclick = () => travelToWorldNode(btn.dataset.node);
  });
  container.querySelectorAll('.world-fix-btn').forEach((btn) => {
    btn.onclick = () => openRepairModal(btn.dataset.equip, btn.dataset.fault);
  });
  container.querySelectorAll('.inspect-ext-prop').forEach((btn) => {
    btn.onclick = () => {
      const prop = props.find((p) => p.id === btn.dataset.prop);
      if (prop) inspectWorldProp(prop);
    };
  });

  const lootBtn = container.querySelector('#lootNodeBtn');
  if (lootBtn) lootBtn.onclick = () => lootWorldNode(currentNode.id);

  const stepBtn = container.querySelector('#fieldStepBtn');
  if (stepBtn) stepBtn.onclick = () => performFieldExpeditionStep();

  if (currentNode.id === 'antenna_field' && antInfo) {
    const sliders = Array.from(container.querySelectorAll('.mast-slider'));
    const badgeEl = container.querySelector('#antAlignBadge');
    const noticeEl = container.querySelector('#antTuneNotice');
    const saveTuneBtn = container.querySelector('#saveMastTuneBtn');

    const previewTuning = () => {
      const vals = sliders.map((sl) => Number(sl.value));
      let totalDiff = 0;
      vals.forEach((v, idx) => {
        const match = Math.max(0, Math.min(100, Math.round(100 - Math.abs(v - antInfo.mastTargets[idx]) * 2)));
        totalDiff += Math.abs(v - antInfo.mastTargets[idx]);
        const vEl = container.querySelector(`.mast-val[data-idx="${idx}"]`);
        const mEl = container.querySelector(`.mast-match[data-idx="${idx}"]`);
        if (vEl) vEl.textContent = String(v);
        if (mEl) mEl.textContent = `${match}%`;
      });
      const previewAlign = Math.max(0, Math.min(100, Math.round(100 - (totalDiff / 3) * 2)));
      const previewErr = previewAlign >= 80
        ? Number(((100 - previewAlign) * 0.025).toFixed(1))
        : Number(((100 - previewAlign) * 0.25).toFixed(1));
      if (badgeEl) badgeEl.textContent = `КОНТУР: ${previewAlign}% · ±${previewErr}°`;
      if (noticeEl) {
        noticeEl.className = `notice ${previewAlign >= 80 ? 'good' : 'warning'} tiny`;
        noticeEl.textContent = previewAlign >= 80
          ? `ПРЕДПРОСМОТР (${previewAlign}%) — ДОПУСК ВЫДЕРЖАН (±${previewErr}°), НАЖМИТЕ «СОХРАНИТЬ»`
          : `ПРЕДПРОСМОТР (${previewAlign}%) — МАЧТЫ РАССТРОЕНЫ, СМЕЩЕНИЕ ЛУЧЕЙ ±${previewErr}°`;
      }
    };

    sliders.forEach((sl) => sl.addEventListener('input', previewTuning));
    if (saveTuneBtn) {
      saveTuneBtn.onclick = () => {
        const vals = sliders.map((sl) => Number(sl.value));
        tuneAntennaMasts(vals);
      };
    }
  }

  bus.emit('territory:rendered');
}
