import { store } from '../../core/state.js';
import { audio } from '../../core/audio.js';
import { ITEMS } from '../../data/worldData.js';
import {
  coolServerRack,
  injectFault,
  isRoomPowered,
  refuelGenerator,
  setGeneratorState,
  triggerWorkHazard
} from '../../systems/equipmentSystem.js';
import {
  craftPartInWorkshop,
  hasItem,
  rechargeBatteryInWorkshop
} from '../../systems/inventorySystem.js';
import {
  drawBenchBackdrop,
  drawGaugeDial,
  drawToolIcon,
  getCanvasPoint,
  hitCircle,
  hitRect,
  spawnParticles,
  updateAndDrawParticles
} from './canvasWorkbench.js';

function createCanvasShell(container, eyebrow, title, onCancel, onDone) {
  if (container._cleanupMaint) {
    container._cleanupMaint();
    container._cleanupMaint = null;
  }

  const W = 720;
  const H = 385;

  container.innerHTML = `
    <div class="panel" style="margin:0">
      <div class="headrow">
        <div>
          <div class="eyebrow">${eyebrow}</div>
          <h3>${title}</h3>
        </div>
        <button type="button" id="mCancelBtn" class="tiny">[ ОТМЕНА ]</button>
      </div>
      <div id="mHintBox" class="mono-box tiny" style="margin-bottom:8px"></div>
      <div id="mHazardBox" class="notice warning tiny hidden" style="margin-bottom:8px"></div>
      <canvas id="maintCanvas" width="${W}" height="${H}" style="width:100%;height:auto;touch-action:none;cursor:grab"></canvas>
      <div class="actions" style="margin-top:8px">
        <button type="button" id="mDoneBtn" class="hidden">[ ЗАВЕРШИТЬ И ВЕРНУТЬСЯ ]</button>
      </div>
    </div>
  `;

  const canvas = container.querySelector('#maintCanvas');
  const ctx = canvas.getContext('2d');
  const hintBox = container.querySelector('#mHintBox');
  const hazardBox = container.querySelector('#mHazardBox');
  const doneBtn = container.querySelector('#mDoneBtn');

  let rafId = null;
  const cleanup = () => {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  };
  container._cleanupMaint = cleanup;

  container.querySelector('#mCancelBtn').onclick = () => {
    cleanup();
    onCancel?.();
  };
  doneBtn.onclick = () => {
    cleanup();
    onDone?.();
  };

  return {
    W,
    H,
    canvas,
    ctx,
    setHint: (txt) => {
      if (hintBox.textContent !== txt) hintBox.textContent = txt;
    },
    setHazard: (msg) => {
      if (msg) {
        hazardBox.textContent = msg;
        hazardBox.classList.remove('hidden');
      } else {
        hazardBox.classList.add('hidden');
      }
    },
    setDone: (done) => {
      doneBtn.classList.toggle('hidden', !done);
    },
    startLoop: (tickFn) => {
      let last = performance.now();
      const loop = (ts) => {
        if (!container.isConnected) {
          cleanup();
          return;
        }
        const dt = Math.min(0.05, (ts - last) / 1000);
        last = ts;
        tickFn(dt, ts);
        rafId = requestAnimationFrame(loop);
      };
      rafId = requestAnimationFrame(loop);
    }
  };
}

export function renderGeneratorStartFlow(container, { onDone, onCancel }) {
  const s = store.get();
  const gen = s.equipment.generator_unit;

  if (s.power.generatorFuel <= 0 || gen.faults.length > 0) {
    container.innerHTML = `
      <div class="panel" style="margin:0">
        <div class="eyebrow">ДГ-12 // ПРЕДПУСКОВАЯ ПРОВЕРКА</div>
        <h3>Запуск невозможен</h3>
        <div class="notice warning" style="margin:10px 0">
          ${s.power.generatorFuel <= 0 ? 'Топливный бак пуст — сначала выполните заправку дизеля.' : `Обнаружена неисправность ДГ-12 (${gen.faults.join(', ')}).`}
        </div>
        <div class="actions"><button type="button" id="mBackBtn">[ НАЗАД ]</button></div>
      </div>
    `;
    container.querySelector('#mBackBtn').onclick = () => onCancel?.();
    return;
  }

  const shell = createCanvasShell(
    container,
    'ГЕНЕРАТОРНАЯ // ПУСК ДИЗЕЛЬ-ГЕНЕРАТОРА ДГ-12',
    'Подкачка плунжером, прогрев свечей и ключ стартера',
    onCancel,
    onDone
  );

  const st = {
    fuelPressure: 12,
    plungerY: 165,
    lastPlungerY: 165,
    plungerTravel: 0,
    glow: 0,
    glowHold: false,
    rpm: 0,
    keyTurned: false,
    started: false,
    particles: [],
    drag: null
  };

  shell.canvas.addEventListener('pointerdown', (e) => {
    if (st.started) return;
    const pt = getCanvasPoint(shell.canvas, e);
    shell.canvas.setPointerCapture(e.pointerId);

    if (hitRect(pt, 65, 130, 140, 190)) {
      st.drag = { type: 'plunger' };
      return;
    }
    if (hitCircle(pt, 360, 250, 52)) {
      st.glowHold = true;
      st.drag = { type: 'glow' };
      return;
    }
    if (hitCircle(pt, 585, 250, 52)) {
      const primeOk = st.fuelPressure >= 55 && st.fuelPressure <= 90;
      const glowOk = st.glow >= 80;
      if (!primeOk || !glowOk) {
        injectFault('generator_unit', 'relay_wear');
        const hz = triggerWorkHazard({
          equipId: 'generator_unit',
          severity: 'minor',
          reason: 'Холодный пуск ДГ-12 без прокачки и свечей — подгорело реле запуска'
        });
        shell.setHazard(hz.msg);
        spawnParticles(st.particles, 585, 250, '#ff4d4d', 18, 3.5);
        return;
      }
      st.keyTurned = true;
      st.drag = { type: 'starter' };
    }
  });

  shell.canvas.addEventListener('pointermove', (e) => {
    const pt = getCanvasPoint(shell.canvas, e);
    if (st.drag?.type === 'plunger') {
      const ny = Math.max(150, Math.min(255, pt.y));
      const dy = Math.abs(ny - st.lastPlungerY);
      st.lastPlungerY = ny;
      st.plungerY = ny;
      st.plungerTravel += dy;
      if (st.plungerTravel >= 32) {
        st.plungerTravel = 0;
        st.fuelPressure = Math.min(100, st.fuelPressure + 9);
        audio.relayClick();
        if (st.fuelPressure > 95) {
          st.fuelPressure = 25;
          const hz = triggerWorkHazard({
            equipId: 'generator_unit',
            severity: 'minor',
            reason: 'Перекачка топливной рампы ДГ-12 — сброс через перепускной клапан'
          });
          shell.setHazard(hz.msg);
          spawnParticles(st.particles, 135, 115, '#ffb74d', 14, 2.5);
        } else {
          shell.setHazard('');
        }
      }
    }
  });

  const endPtr = (e) => {
    if (shell.canvas.hasPointerCapture(e.pointerId)) shell.canvas.releasePointerCapture(e.pointerId);
    st.drag = null;
    st.glowHold = false;
    st.keyTurned = false;
  };
  shell.canvas.addEventListener('pointerup', endPtr);
  shell.canvas.addEventListener('pointercancel', endPtr);

  shell.startLoop((dt) => {
    const { ctx, W, H } = shell;
    if (!st.started) {
      if (st.glowHold) {
        st.glow = Math.min(100, st.glow + dt * 48);
      }
      if (st.keyTurned) {
        st.rpm = Math.min(1500, st.rpm + dt * 620);
        if (st.rpm >= 1500) {
          st.started = setGeneratorState(true);
          st.keyTurned = false;
          st.drag = null;
          spawnParticles(st.particles, 585, 145, '#4ade80', 22, 3.5);
          shell.setDone(true);
        }
      } else if (st.rpm > 0) {
        st.rpm = Math.max(0, st.rpm - dt * 500);
      }
    }

    const primeOk = st.fuelPressure >= 55 && st.fuelPressure <= 90;
    const glowOk = st.glow >= 80;
    shell.setHint(
      st.started
        ? 'ДГ-12 вышел на номинальные 1500 об/мин! Нажмите кнопку завершения.'
        : '1) Двигайте Т-ручку насоса вверх-вниз (давление 55–90%). 2) Зажмите кнопку свечей до ≥80%. 3) Удерживайте ключ стартера до 1500 об/мин.'
    );

    drawBenchBackdrop(ctx, W, H, 'ПУЛЬТ ПУСКА ДГ-12');

    // 1. Primer pump
    drawGaugeDial(ctx, 135, 102, 48, st.fuelPressure / 100, 'ТОПЛИВО', `${Math.round(st.fuelPressure)}%`, [
      { from: 0.55, to: 0.9, color: '#4ade80' },
      { from: 0.94, to: 1, color: '#ff4d4d' }
    ]);
    ctx.fillStyle = '#181c22';
    ctx.strokeStyle = '#594329';
    ctx.fillRect(115, 225, 40, 95);
    ctx.strokeRect(115, 225, 40, 95);
    ctx.strokeStyle = '#9ca3af';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(135, 250);
    ctx.lineTo(135, st.plungerY);
    ctx.stroke();
    ctx.fillStyle = primeOk ? '#4ade80' : '#ffb74d';
    ctx.fillRect(92, st.plungerY - 8, 86, 16);
    ctx.fillStyle = '#07090b';
    ctx.font = 'bold 9px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('КАЧАТЬ ↑↓', 135, st.plungerY + 3);

    // 2. Glow plug coil
    ctx.fillStyle = '#0f1318';
    ctx.strokeStyle = glowOk ? '#4ade80' : '#594329';
    ctx.lineWidth = 2;
    ctx.fillRect(285, 58, 150, 95);
    ctx.strokeRect(285, 58, 150, 95);
    const heat = st.glow / 100;
    ctx.strokeStyle = `rgb(${Math.round(80 + heat * 175)}, ${Math.round(60 + heat * 80)}, 40)`;
    ctx.lineWidth = 5;
    ctx.beginPath();
    for (let x = 310; x <= 410; x += 10) {
      const y = 105 + (((x / 10) % 2 === 0) ? -14 : 14);
      if (x === 310) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.fillStyle = glowOk ? '#4ade80' : '#ffb74d';
    ctx.font = '10px monospace';
    ctx.fillText(`СВЕЧИ НАКАЛА: ${Math.round(st.glow)}%`, 360, 144);

    // Glow hold dial
    ctx.fillStyle = st.glowHold ? '#b45309' : '#181c22';
    ctx.strokeStyle = glowOk ? '#4ade80' : '#ffb74d';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(360, 250, 44, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#e8c996';
    ctx.font = 'bold 10px monospace';
    ctx.fillText('НАКАЛ', 360, 248);
    ctx.fillText('(ЗАЖАТЬ)', 360, 262);

    // 3. Tachometer & starter key
    drawGaugeDial(ctx, 585, 110, 52, st.rpm / 1600, 'ОБОРОТЫ', `${Math.round(st.rpm)}`, [
      { from: 0.85, to: 1, color: '#4ade80' }
    ]);
    ctx.fillStyle = st.started ? '#143322' : '#181c22';
    ctx.strokeStyle = st.started ? '#4ade80' : st.keyTurned ? '#ffb74d' : '#594329';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(585, 250, 44, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.save();
    ctx.translate(585, 250);
    ctx.rotate(st.started || st.keyTurned ? 0.7 : -0.3);
    ctx.fillStyle = '#d1d5db';
    ctx.fillRect(-6, -28, 12, 56);
    ctx.restore();
    ctx.fillStyle = '#c5a676';
    ctx.font = '10px monospace';
    ctx.fillText(st.started ? 'РАБОТАЕТ' : 'КЛЮЧ СТАРТЕРА', 585, 315);

    updateAndDrawParticles(ctx, st.particles);
  });
}

export function renderGeneratorRefuelFlow(container, { onDone, onCancel }) {
  if (!hasItem('fuel_can', 1)) {
    container.innerHTML = `
      <div class="panel" style="margin:0">
        <div class="eyebrow">ДГ-12 // ЗАПРАВКА ТОПЛИВОМ</div>
        <h3>Нет канистры дизеля</h3>
        <div class="notice warning" style="margin:10px 0">Возьмите канистру дизельного топлива на Складе или закажите через ОМТС.</div>
        <div class="actions"><button type="button" id="mBackBtn">[ НАЗАД ]</button></div>
      </div>
    `;
    container.querySelector('#mBackBtn').onclick = () => onCancel?.();
    return;
  }

  const shell = createCanvasShell(
    container,
    'ДГ-12 // ДОЗИРОВАННАЯ ЗАПРАВКА БАКА',
    'Крышка горловины, шланг канистры и мерная трубка',
    onCancel,
    onDone
  );

  const st = {
    capOpen: false,
    capPos: { x: 430, y: 128 },
    hoseSeated: false,
    nozzlePos: { x: 185, y: 165 },
    pouring: false,
    pourPct: 0,
    done: false,
    spilled: false,
    particles: [],
    drag: null
  };

  const finishPour = () => {
    st.pouring = false;
    if (st.done) return;
    if (st.pourPct < 25) {
      shell.setHazard(`Залито слишком мало (${Math.round(st.pourPct)}%) — удерживайте ручку пистолета до зелёной зоны 75–94%.`);
      return;
    }
    const spilled = st.pourPct > 94;
    const inZone = st.pourPct >= 75 && st.pourPct <= 94;
    const gain = inZone ? 45 : spilled ? 35 : Math.round((st.pourPct / 85) * 45);
    st.spilled = spilled;
    if (spilled) {
      const hz = triggerWorkHazard({ equipId: 'generator_unit', severity: 'minor', reason: 'Перелив дизельного топлива на кожух ДГ-12' });
      shell.setHazard(hz.msg);
      spawnParticles(st.particles, 430, 145, '#f59e0b', 22, 3.5);
    }
    refuelGenerator(gain, spilled);
    st.done = true;
    shell.setDone(true);
  };

  shell.canvas.addEventListener('pointerdown', (e) => {
    if (st.done) return;
    const pt = getCanvasPoint(shell.canvas, e);
    shell.canvas.setPointerCapture(e.pointerId);

    if (!st.capOpen && hitCircle(pt, st.capPos.x, st.capPos.y, 34)) {
      st.drag = { type: 'cap' };
      return;
    }
    if (!st.hoseSeated && hitCircle(pt, st.nozzlePos.x, st.nozzlePos.y, 40)) {
      if (!st.capOpen) {
        shell.setHazard('Сначала снимите крышку горловины бака!');
        return;
      }
      st.drag = { type: 'nozzle' };
      return;
    }
    if (st.hoseSeated && hitCircle(pt, 430, 125, 55)) {
      st.pouring = true;
      st.drag = { type: 'pour' };
    }
  });

  shell.canvas.addEventListener('pointermove', (e) => {
    const pt = getCanvasPoint(shell.canvas, e);
    if (st.drag?.type === 'cap') {
      st.capPos.x = pt.x;
      st.capPos.y = pt.y;
      if (Math.hypot(pt.x - 430, pt.y - 128) > 75) {
        st.capOpen = true;
        st.drag = null;
        audio.relayClick();
      }
    } else if (st.drag?.type === 'nozzle') {
      st.nozzlePos.x = pt.x;
      st.nozzlePos.y = pt.y;
      if (hitCircle(pt, 430, 128, 38)) {
        st.hoseSeated = true;
        st.nozzlePos = { x: 430, y: 120 };
        st.drag = null;
        audio.relayClick();
      }
    }
  });

  const endPtr = (e) => {
    if (shell.canvas.hasPointerCapture(e.pointerId)) shell.canvas.releasePointerCapture(e.pointerId);
    if (st.drag?.type === 'pour') finishPour();
    st.drag = null;
    st.pouring = false;
  };
  shell.canvas.addEventListener('pointerup', endPtr);
  shell.canvas.addEventListener('pointercancel', endPtr);

  shell.startLoop((dt) => {
    const { ctx, W, H } = shell;
    if (st.pouring && !st.done) {
      st.pourPct = Math.min(100, st.pourPct + dt * 42);
      if (Math.random() < 0.35) spawnParticles(st.particles, 430, 155, '#fbbf24', 2, 1.5);
      if (st.pourPct >= 100) finishPour();
    }

    shell.setHint(
      st.done
        ? (st.spilled ? 'Пролив топлива! Заправка завершена с потерями.' : 'Топливо залито чисто! Нажмите кнопку завершения.')
        : !st.capOpen
          ? '1) Схватите и отведите крышку горловины бака в сторону.'
          : !st.hoseSeated
            ? '2) Перетащите заправочный пистолет от канистры в открытую горловину бака.'
            : '3) Зажмите ручку пистолета в горловине и отпустите в зелёной зоне 75–94%!'
    );

    drawBenchBackdrop(ctx, W, H, 'ТОПЛИВНЫЙ БАК ДГ-12');

    // Jerrycan left
    ctx.fillStyle = '#3f2e18';
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 2;
    ctx.fillRect(65, 195, 110, 135);
    ctx.strokeRect(65, 195, 110, 135);
    ctx.fillStyle = '#ffb74d';
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('ДИЗЕЛЬ', 120, 265);

    // Tank body right
    ctx.fillStyle = '#151a20';
    ctx.strokeStyle = '#594329';
    ctx.fillRect(340, 150, 180, 180);
    ctx.strokeRect(340, 150, 180, 180);
    // Neck
    ctx.fillStyle = '#252b33';
    ctx.fillRect(405, 118, 50, 32);
    ctx.strokeRect(405, 118, 50, 32);

    // Hose line
    ctx.strokeStyle = '#4b5563';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(145, 195);
    ctx.quadraticCurveTo(255, 80, st.nozzlePos.x, st.nozzlePos.y);
    ctx.stroke();

    // Nozzle
    ctx.fillStyle = st.pouring ? '#4ade80' : '#ffb74d';
    ctx.fillRect(st.nozzlePos.x - 16, st.nozzlePos.y - 10, 32, 20);
    ctx.fillStyle = '#07090b';
    ctx.font = 'bold 9px monospace';
    ctx.fillText(st.hoseSeated ? (st.pouring ? 'ЛЬЁТСЯ' : 'ЗАЖАТЬ') : 'ШЛАНГ', st.nozzlePos.x, st.nozzlePos.y + 3);

    // Cap
    if (!st.capOpen) {
      ctx.fillStyle = '#b45309';
      ctx.strokeStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(st.capPos.x, st.capPos.y, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = '9px monospace';
      ctx.fillText('КРЫШКА', st.capPos.x, st.capPos.y + 3);
    }

    // Sight glass meter
    ctx.fillStyle = '#0a0d10';
    ctx.strokeStyle = '#594329';
    ctx.fillRect(585, 85, 44, 245);
    ctx.strokeRect(585, 85, 44, 245);
    // Optimal 75-94% band
    ctx.fillStyle = 'rgba(74, 222, 128, 0.25)';
    ctx.fillRect(585, 85 + 245 * 0.06, 44, 245 * 0.19);
    // Fluid column
    const fh = (241 * st.pourPct) / 100;
    ctx.fillStyle = st.pourPct > 94 ? '#ff4d4d' : st.pourPct >= 75 ? '#4ade80' : '#f59e0b';
    ctx.fillRect(587, 328 - fh, 40, fh);
    ctx.fillStyle = '#c5a676';
    ctx.font = '10px monospace';
    ctx.fillText(`${Math.round(st.pourPct)}%`, 607, 350);

    updateAndDrawParticles(ctx, st.particles);
  });
}

export function renderServerCoolingFlow(container, { onDone, onCancel }) {
  const hasCoolant = hasItem('coolant', 1);
  const shell = createCanvasShell(
    container,
    'СЕРВЕРНАЯ // ОБСЛУЖИВАНИЕ ОХЛАЖДЕНИЯ',
    hasCoolant ? 'Замена картриджа термоблока' : 'Экстренная продувка радиаторов стойки',
    onCancel,
    onDone
  );

  const st = {
    shutterSlide: 0,
    shutterOpen: false,
    railL: 16,
    railR: 84,
    cartridgeSeated: false,
    fanSpeed: 40,
    cells: [100, 100, 100, 100],
    nozzlePos: { x: 115, y: 215 },
    lastX: 115,
    lastY: 215,
    done: false,
    particles: [],
    drag: null
  };

  const cellCenters = [
    { x: 315, y: 150 },
    { x: 435, y: 150 },
    { x: 315, y: 255 },
    { x: 435, y: 255 }
  ];

  shell.canvas.addEventListener('pointerdown', (e) => {
    if (st.done) return;
    const pt = getCanvasPoint(shell.canvas, e);
    shell.canvas.setPointerCapture(e.pointerId);

    if (!st.shutterOpen && hitRect(pt, 220, 80, 310, 250)) {
      st.drag = { type: 'shutter', startX: pt.x, startSlide: st.shutterSlide };
      return;
    }
    if (!st.shutterOpen) return;

    if (hasCoolant) {
      const ly = 290 - (st.railL / 100) * 180;
      const ry = 290 - (st.railR / 100) * 180;
      if (hitCircle(pt, 290, ly, 30)) { st.drag = { type: 'railL' }; return; }
      if (hitCircle(pt, 460, ry, 30)) { st.drag = { type: 'railR' }; return; }
      const railsOk = Math.abs(st.railL - 50) <= 8 && Math.abs(st.railR - 50) <= 8;
      if (railsOk && hitRect(pt, 330, 165, 90, 70)) {
        coolServerRack('coolant', 1);
        st.done = true;
        spawnParticles(st.particles, 375, 200, '#4ade80', 22, 3);
        shell.setDone(true);
      }
    } else {
      if (hitCircle(pt, 595, 165, 58)) {
        st.drag = { type: 'fan_knob', startY: pt.y, startVal: st.fanSpeed };
        return;
      }
      if (hitCircle(pt, st.nozzlePos.x, st.nozzlePos.y, 42)) {
        st.drag = { type: 'air_nozzle' };
        st.lastX = pt.x;
        st.lastY = pt.y;
      }
    }
  });

  shell.canvas.addEventListener('pointermove', (e) => {
    const pt = getCanvasPoint(shell.canvas, e);
    if (!st.drag || st.done) return;

    if (st.drag.type === 'shutter') {
      st.shutterSlide = Math.max(0, Math.min(100, st.drag.startSlide + ((pt.x - st.drag.startX) / 220) * 100));
      if (st.shutterSlide >= 90) {
        st.shutterSlide = 100;
        st.shutterOpen = true;
        st.drag = null;
        audio.relayClick();
      }
    } else if (st.drag.type === 'railL') {
      st.railL = Math.max(0, Math.min(100, Math.round(((290 - pt.y) / 180) * 100)));
    } else if (st.drag.type === 'railR') {
      st.railR = Math.max(0, Math.min(100, Math.round(((290 - pt.y) / 180) * 100)));
    } else if (st.drag.type === 'fan_knob') {
      st.fanSpeed = Math.max(0, Math.min(100, Math.round(st.drag.startVal + (st.drag.startY - pt.y) * 0.55)));
      if (st.fanSpeed > 94) {
        st.fanSpeed = 40;
        st.drag = null;
        const hz = triggerWorkHazard({ equipId: 'server_rack', roomId: 'server_room', severity: 'minor', reason: 'Разнос крыльчатки вытяжки серверной (>94%)' });
        shell.setHazard(hz.msg);
        spawnParticles(st.particles, 595, 165, '#ff4d4d', 16, 3);
      }
    } else if (st.drag.type === 'air_nozzle') {
      st.nozzlePos = { x: pt.x, y: pt.y };
      const motion = Math.hypot(pt.x - st.lastX, pt.y - st.lastY);
      st.lastX = pt.x;
      st.lastY = pt.y;
      if (st.fanSpeed < 70 || st.fanSpeed > 90) {
        if (hitRect(pt, 255, 100, 240, 210) && motion > 5) {
          shell.setHazard('Выведите регулятор вытяжки справа в зелёный сектор 70–90%!');
        }
        return;
      }
      if (motion > 1.5) {
        shell.setHazard('');
        cellCenters.forEach((cc, i) => {
          if (st.cells[i] > 0 && hitCircle(pt, cc.x, cc.y, 48)) {
            st.cells[i] = Math.max(0, st.cells[i] - motion * 0.55);
            if (Math.random() < 0.35) spawnParticles(st.particles, cc.x, cc.y, '#94a3b8', 3, 2.5);
          }
        });
        if (st.cells.every((v) => v <= 0)) {
          coolServerRack('purge', 1);
          st.done = true;
          st.drag = null;
          spawnParticles(st.particles, 375, 200, '#4ade80', 22, 3);
          shell.setDone(true);
        }
      }
    }
  });

  const endPtr = (e) => {
    if (shell.canvas.hasPointerCapture(e.pointerId)) shell.canvas.releasePointerCapture(e.pointerId);
    st.drag = null;
  };
  shell.canvas.addEventListener('pointerup', endPtr);
  shell.canvas.addEventListener('pointercancel', endPtr);

  shell.startLoop(() => {
    const { ctx, W, H } = shell;
    shell.setHint(
      st.done
        ? 'Охлаждение серверной стойки восстановлено! Нажмите кнопку завершения.'
        : !st.shutterOpen
          ? '1) Потяните сервисную створку отсека вправо до полного открытия.'
          : hasCoolant
            ? '2) Выровняйте левую и правую направляющие картриджа в зелёный коридор (42–58%), затем нажмите на картридж для фиксации.'
            : '2) Выведите обороты вытяжки справа в 70–90% и поводите соплом обдува по 4 пыльным секциям стойки.'
    );

    drawBenchBackdrop(ctx, W, H, 'ОТСЕК ОХЛАЖДЕНИЯ СЕРВЕРНОЙ');

    // Rack interior bay
    ctx.fillStyle = '#0e1318';
    ctx.strokeStyle = '#4a3a26';
    ctx.fillRect(230, 85, 290, 230);
    ctx.strokeRect(230, 85, 290, 230);

    if (hasCoolant) {
      const railsOk = Math.abs(st.railL - 50) <= 8 && Math.abs(st.railR - 50) <= 8;
      [290, 460].forEach((rx, idx) => {
        const val = idx === 0 ? st.railL : st.railR;
        const ok = Math.abs(val - 50) <= 8;
        ctx.fillStyle = '#15191f';
        ctx.fillRect(rx - 14, 110, 28, 180);
        ctx.fillStyle = 'rgba(74, 222, 128, 0.25)';
        ctx.fillRect(rx - 14, 290 - 180 * 0.58, 28, 180 * 0.16);
        const py = 290 - (val / 100) * 180;
        ctx.fillStyle = ok ? '#4ade80' : '#ffb74d';
        ctx.fillRect(rx - 18, py - 8, 36, 16);
      });
      ctx.fillStyle = st.done ? '#153021' : railsOk ? '#1e2c22' : '#1b2026';
      ctx.strokeStyle = st.done || railsOk ? '#4ade80' : '#ffb74d';
      ctx.lineWidth = 2;
      ctx.fillRect(330, 165, 90, 70);
      ctx.strokeRect(330, 165, 90, 70);
      ctx.fillStyle = st.done || railsOk ? '#4ade80' : '#c5a676';
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(st.done ? 'УСТАНОВЛЕН' : railsOk ? 'ЗАЩЁЛКНУТЬ' : 'КАРТРИДЖ', 375, 204);
    } else {
      cellCenters.forEach((cc, i) => {
        ctx.fillStyle = '#181e24';
        ctx.strokeStyle = st.cells[i] <= 0 ? '#4ade80' : '#4b5563';
        ctx.fillRect(cc.x - 45, cc.y - 36, 90, 72);
        ctx.strokeRect(cc.x - 45, cc.y - 36, 90, 72);
        if (st.cells[i] > 0) {
          ctx.save();
          ctx.globalAlpha = (st.cells[i] / 100) * 0.85;
          ctx.fillStyle = '#78716c';
          ctx.beginPath();
          ctx.arc(cc.x, cc.y, 32, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          ctx.fillStyle = '#fff';
          ctx.font = '10px monospace';
          ctx.textAlign = 'center';
          ctx.fillText(`${Math.round(st.cells[i])}%`, cc.x, cc.y + 4);
        } else {
          ctx.fillStyle = '#4ade80';
          ctx.font = '10px monospace';
          ctx.textAlign = 'center';
          ctx.fillText('ЧИСТО', cc.x, cc.y + 4);
        }
      });

      drawGaugeDial(ctx, 595, 165, 50, st.fanSpeed / 100, 'ВЫТЯЖКА', `${st.fanSpeed}%`, [
        { from: 0.7, to: 0.9, color: '#4ade80' },
        { from: 0.94, to: 1, color: '#ff4d4d' }
      ]);

      // Air nozzle
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(st.nozzlePos.x - 16, st.nozzlePos.y - 7, 26, 14);
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.moveTo(st.nozzlePos.x + 10, st.nozzlePos.y - 4);
      ctx.lineTo(st.nozzlePos.x + 26, st.nozzlePos.y);
      ctx.lineTo(st.nozzlePos.x + 10, st.nozzlePos.y + 4);
      ctx.fill();
      ctx.fillStyle = '#7dd3fc';
      ctx.font = '9px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('ОБДУВ', st.nozzlePos.x, st.nozzlePos.y + 22);
    }

    // Shutter door overlay
    if (!st.shutterOpen) {
      const ox = 230 + (st.shutterSlide / 100) * 260;
      ctx.fillStyle = '#1d2228';
      ctx.strokeStyle = '#ffb74d';
      ctx.lineWidth = 2;
      ctx.fillRect(ox, 85, 290 - (ox - 230), 230);
      ctx.strokeRect(ox, 85, 290 - (ox - 230), 230);
      ctx.fillStyle = '#ffb74d';
      ctx.font = 'bold 11px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('СТВОРКА ОТСЕКА · ТЯНИТЕ ВПРАВО →', ox + (290 - (ox - 230)) / 2, 200);
    }

    updateAndDrawParticles(ctx, st.particles);
  });
}

export function renderWorkshopCraftFlow(container, { partId, onDone, onCancel }) {
  const item = ITEMS[partId];
  if (!isRoomPowered('workshop') || !hasItem('soldering_iron', 1)) {
    container.innerHTML = `
      <div class="panel" style="margin:0">
        <div class="eyebrow">МАСТЕРСКАЯ // СБОРКА ДЕТАЛИ</div>
        <h3>${item?.name || partId}</h3>
        <div class="notice warning" style="margin:10px 0">
          ${!isRoomPowered('workshop') ? 'Мастерская обесточена — проверьте автомат в ГРЩ.' : 'Нужен паяльник 220В в рюкзаке (возьмите на Складе).'}
        </div>
        <div class="actions"><button type="button" id="mBackBtn">[ НАЗАД ]</button></div>
      </div>
    `;
    container.querySelector('#mBackBtn').onclick = () => onCancel?.();
    return;
  }

  const shell = createCanvasShell(
    container,
    'МАСТЕРСКАЯ // ВИЗУАЛЬНАЯ СБОРКА ЗИП',
    `Изготовление: ${item?.name || partId}`,
    onCancel,
    onDone
  );

  const partLabels = ['КОРПУС', 'КОНТАКТЫ', 'ИЗОЛЯТОР'];
  const traySlots = [
    { x: 90, y: 110 },
    { x: 90, y: 195 },
    { x: 90, y: 280 }
  ];
  const jigSlots = [
    { x: 345, y: 145 },
    { x: 435, y: 145 },
    { x: 390, y: 235 }
  ];
  const solderJoints = [
    { x: 345, y: 195 },
    { x: 435, y: 195 },
    { x: 390, y: 278 }
  ];

  const st = {
    placed: [false, false, false],
    ironTemp: 300,
    ironPos: { x: 610, y: 255 },
    solderPct: [0, 0, 0],
    probed: false,
    probePos: { x: 610, y: 335 },
    done: false,
    particles: [],
    drag: null
  };

  shell.canvas.addEventListener('pointerdown', (e) => {
    if (st.done) return;
    const pt = getCanvasPoint(shell.canvas, e);
    shell.canvas.setPointerCapture(e.pointerId);

    for (let i = 0; i < 3; i++) {
      if (!st.placed[i] && hitCircle(pt, traySlots[i].x, traySlots[i].y, 38)) {
        st.drag = { type: 'part', idx: i, x: pt.x, y: pt.y };
        return;
      }
    }
    if (hitCircle(pt, 610, 120, 48)) {
      st.drag = { type: 'temp_knob', startY: pt.y, startVal: st.ironTemp };
      return;
    }
    if (hitCircle(pt, st.ironPos.x, st.ironPos.y, 40)) {
      if (!st.placed.every(Boolean)) {
        shell.setHazard('Сначала установите все 3 компонента на кондуктор!');
        return;
      }
      st.drag = { type: 'iron' };
      return;
    }
    if (st.solderPct.every((v) => v >= 100) && hitCircle(pt, st.probePos.x, st.probePos.y, 36)) {
      st.drag = { type: 'probe' };
    }
  });

  shell.canvas.addEventListener('pointermove', (e) => {
    const pt = getCanvasPoint(shell.canvas, e);
    if (!st.drag || st.done) return;
    if (st.drag.type === 'part') {
      st.drag.x = pt.x;
      st.drag.y = pt.y;
      const target = jigSlots[st.drag.idx];
      if (hitCircle(pt, target.x, target.y, 36)) {
        st.placed[st.drag.idx] = true;
        st.drag = null;
        audio.relayClick();
        spawnParticles(st.particles, target.x, target.y, '#4ade80', 10, 2);
      }
    } else if (st.drag.type === 'temp_knob') {
      st.ironTemp = Math.max(200, Math.min(420, Math.round((st.drag.startVal + (st.drag.startY - pt.y) * 1.4) / 5) * 5));
    } else if (st.drag.type === 'iron') {
      st.ironPos = { x: pt.x, y: pt.y };
    } else if (st.drag.type === 'probe') {
      st.probePos = { x: pt.x, y: pt.y };
      if (hitCircle(pt, 390, 318, 36)) {
        if (craftPartInWorkshop(partId, 1)) {
          st.probed = true;
          st.done = true;
          st.drag = null;
          spawnParticles(st.particles, 390, 318, '#4ade80', 22, 3);
          shell.setDone(true);
        }
      }
    }
  });

  const endPtr = (e) => {
    if (shell.canvas.hasPointerCapture(e.pointerId)) shell.canvas.releasePointerCapture(e.pointerId);
    st.drag = null;
  };
  shell.canvas.addEventListener('pointerup', endPtr);
  shell.canvas.addEventListener('pointercancel', endPtr);

  shell.startLoop((dt) => {
    const { ctx, W, H } = shell;
    const allPlaced = st.placed.every(Boolean);
    const allSoldered = st.solderPct.every((v) => v >= 100);

    if (st.drag?.type === 'iron' && allPlaced && !allSoldered) {
      solderJoints.forEach((j, idx) => {
        if (st.solderPct[idx] < 100 && hitCircle(st.ironPos, j.x, j.y, 26)) {
          if (st.ironTemp > 380) {
            st.solderPct[idx] = 0;
            st.drag = null;
            const hz = triggerWorkHazard({ roomId: 'workshop', severity: 'major', reason: `Перегрев паяльника (${st.ironTemp} °C) на верстаке — КЗ питающей линии` });
            shell.setHazard(hz.msg);
            spawnParticles(st.particles, j.x, j.y, '#ff4d4d', 18, 3.5);
          } else if (st.ironTemp < 280) {
            shell.setHazard('Припой холодный (< 280 °C). Поднимите температуру ручкой справа в 280–340 °C.');
          } else {
            shell.setHazard('');
            st.solderPct[idx] = Math.min(100, st.solderPct[idx] + dt * 65);
            if (Math.random() < 0.28) spawnParticles(st.particles, j.x, j.y - 5, '#94a3b8', 2, 1.3);
            if (st.solderPct[idx] >= 100) {
              audio.tone(720, 0.1, 'sine', 0.03);
              spawnParticles(st.particles, j.x, j.y, '#4ade80', 10, 2);
            }
          }
        }
      });
    }

    shell.setHint(
      st.done
        ? `Деталь «${item?.name || partId}» собрана и проверена! Заберите её в рюкзак.`
        : !allPlaced
          ? '1) Перетащите все 3 элемента из лотка слева в пазы кондуктора по центру.'
          : !allSoldered
            ? '2) Выставьте температуру (280–340 °C) и удерживайте жало паяльника на точках П1–П3.'
            : '3) Перетащите щуп контроля цепи на площадку «ТЕСТ ЦЕПИ» снизу кондуктора.'
    );

    drawBenchBackdrop(ctx, W, H, `МОНТАЖНЫЙ СТОЛ // ${item?.name || partId}`);

    // Left tray
    traySlots.forEach((sl, i) => {
      ctx.fillStyle = st.placed[i] ? '#122218' : '#181c22';
      ctx.strokeStyle = st.placed[i] ? '#4ade80' : '#ffb74d';
      ctx.fillRect(sl.x - 52, sl.y - 24, 104, 48);
      ctx.strokeRect(sl.x - 52, sl.y - 24, 104, 48);
      ctx.fillStyle = st.placed[i] ? '#4ade80' : '#e8c996';
      ctx.font = '10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(st.placed[i] ? 'УЛОЖЕНО' : partLabels[i], sl.x, sl.y + 4);
    });

    // Assembly fixture jig
    ctx.fillStyle = '#0f1614';
    ctx.strokeStyle = '#4a3a26';
    ctx.fillRect(260, 75, 260, 275);
    ctx.strokeRect(260, 75, 260, 275);
    jigSlots.forEach((jg, i) => {
      ctx.fillStyle = st.placed[i] ? '#1a3324' : '#14191e';
      ctx.strokeStyle = st.placed[i] ? '#4ade80' : '#6b5335';
      ctx.setLineDash(st.placed[i] ? [] : [4, 4]);
      ctx.fillRect(jg.x - 36, jg.y - 22, 72, 44);
      ctx.strokeRect(jg.x - 36, jg.y - 22, 72, 44);
      ctx.setLineDash([]);
      ctx.fillStyle = st.placed[i] ? '#4ade80' : '#8a765d';
      ctx.font = '9px monospace';
      ctx.fillText(partLabels[i], jg.x, jg.y + 3);
    });

    // Solder joints
    solderJoints.forEach((j, idx) => {
      const pct = Math.round(st.solderPct[idx]);
      ctx.fillStyle = pct >= 100 ? '#4ade80' : '#d1d5db';
      ctx.strokeStyle = pct >= 100 ? '#4ade80' : '#ffb74d';
      ctx.beginPath();
      ctx.arc(j.x, j.y, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = pct >= 100 ? '#4ade80' : '#ffb74d';
      ctx.font = '9px monospace';
      ctx.fillText(`П${idx + 1}:${pct}%`, j.x, j.y + 24);
    });

    // Continuity pad
    ctx.fillStyle = st.done ? '#163020' : allSoldered ? '#242014' : '#13171b';
    ctx.strokeStyle = st.done || allSoldered ? '#4ade80' : '#4a3a26';
    ctx.fillRect(320, 302, 140, 32);
    ctx.strokeRect(320, 302, 140, 32);
    ctx.fillStyle = st.done || allSoldered ? '#4ade80' : '#8a765d';
    ctx.font = '10px monospace';
    ctx.fillText(st.done ? 'ЦЕПЬ В НОРМЕ' : 'ТЕСТ ЦЕПИ', 390, 322);

    // Temp dial & tools right
    drawGaugeDial(ctx, 610, 120, 44, (st.ironTemp - 200) / 220, 'ПАЯЛЬНИК', `${st.ironTemp}°C`, [
      { from: 0.36, to: 0.64, color: '#4ade80' },
      { from: 0.82, to: 1, color: '#ff4d4d' }
    ]);
    drawToolIcon(ctx, 'soldering_iron', st.ironPos.x - 16, st.ironPos.y, 1.25, 0);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(st.probePos.x - 18, st.probePos.y - 10, 36, 20);
    ctx.fillStyle = '#07090b';
    ctx.font = 'bold 9px monospace';
    ctx.fillText('ЩУП', st.probePos.x, st.probePos.y + 3);

    if (st.drag?.type === 'part') {
      ctx.fillStyle = '#ffb74d';
      ctx.fillRect(st.drag.x - 36, st.drag.y - 16, 72, 32);
      ctx.fillStyle = '#07090b';
      ctx.fillText(partLabels[st.drag.idx], st.drag.x, st.drag.y + 4);
    }

    updateAndDrawParticles(ctx, st.particles);
  });
}

export function renderBatteryChargeFlow(container, { onDone, onCancel }) {
  if (!isRoomPowered('workshop')) {
    container.innerHTML = `
      <div class="panel" style="margin:0">
        <div class="eyebrow">МАСТЕРСКАЯ // ЗАРЯДНОЕ УСТРОЙСТВО ЗУ-12</div>
        <h3>Мастерская обесточена</h3>
        <div class="notice warning" style="margin:10px 0">Включите автомат Мастерской в ГРЩ для работы зарядного устройства.</div>
        <div class="actions"><button type="button" id="mBackBtn">[ НАЗАД ]</button></div>
      </div>
    `;
    container.querySelector('#mBackBtn').onclick = () => onCancel?.();
    return;
  }

  const shell = createCanvasShell(
    container,
    'МАСТЕРСКАЯ // ЗАРЯДНОЕ УСТРОЙСТВО ЗУ-12',
    'Подключение клемм АКБ и регулировка зарядного тока',
    onCancel,
    onDone
  );

  const s = store.get();
  const st = {
    posOk: false,
    negOk: false,
    posClamp: { x: 265, y: 150 },
    negClamp: { x: 265, y: 245 },
    amps: 3.0,
    chargePct: Math.round(s.battery),
    charging: false,
    done: s.battery >= 100,
    particles: [],
    drag: null
  };

  if (st.done) shell.setDone(true);

  const posPost = { x: 475, y: 145 };
  const negPost = { x: 585, y: 145 };

  shell.canvas.addEventListener('pointerdown', (e) => {
    if (st.done) return;
    const pt = getCanvasPoint(shell.canvas, e);
    shell.canvas.setPointerCapture(e.pointerId);

    if (!st.posOk && hitCircle(pt, st.posClamp.x, st.posClamp.y, 32)) {
      st.drag = { type: 'clamp', pol: '+' };
      return;
    }
    if (!st.negOk && hitCircle(pt, st.negClamp.x, st.negClamp.y, 32)) {
      st.drag = { type: 'clamp', pol: '-' };
      return;
    }
    if (hitCircle(pt, 125, 145, 50)) {
      st.drag = { type: 'amp_knob', startY: pt.y, startVal: st.amps };
      return;
    }
    if (st.posOk && st.negOk && hitRect(pt, 65, 240, 120, 80)) {
      st.charging = true;
      st.drag = { type: 'charge_hold' };
    }
  });

  shell.canvas.addEventListener('pointermove', (e) => {
    const pt = getCanvasPoint(shell.canvas, e);
    if (!st.drag || st.done) return;
    if (st.drag.type === 'clamp') {
      if (st.drag.pol === '+') st.posClamp = { x: pt.x, y: pt.y };
      else st.negClamp = { x: pt.x, y: pt.y };
    } else if (st.drag.type === 'amp_knob') {
      const next = st.drag.startVal + (st.drag.startY - pt.y) * 0.035;
      st.amps = Math.max(0.5, Math.min(6.0, Number(next.toFixed(1))));
    }
  });

  const endPtr = (e) => {
    if (shell.canvas.hasPointerCapture(e.pointerId)) shell.canvas.releasePointerCapture(e.pointerId);
    const pt = getCanvasPoint(shell.canvas, e);
    if (st.drag?.type === 'clamp') {
      const pol = st.drag.pol;
      const hitPos = hitCircle(pt, posPost.x, posPost.y, 32);
      const hitNeg = hitCircle(pt, negPost.x, negPost.y, 32);
      if (pol === '+' && hitPos) {
        st.posOk = true;
        st.posClamp = { ...posPost };
        audio.tone(720, 0.1, 'sine', 0.03);
        shell.setHazard('');
      } else if (pol === '-' && hitNeg) {
        st.negOk = true;
        st.negClamp = { ...negPost };
        audio.tone(720, 0.1, 'sine', 0.03);
        shell.setHazard('');
      } else if ((pol === '+' && hitNeg) || (pol === '-' && hitPos)) {
        if (pol === '+') st.posClamp = { x: 265, y: 150 };
        else st.negClamp = { x: 265, y: 245 };
        const hz = triggerWorkHazard({ roomId: 'workshop', severity: 'major', reason: 'Переполюсовка клемм ЗУ-12! Короткое замыкание' });
        shell.setHazard(hz.msg);
        spawnParticles(st.particles, pt.x, pt.y, '#ff4d4d', 22, 4);
      }
    }
    st.charging = false;
    st.drag = null;
  };
  shell.canvas.addEventListener('pointerup', endPtr);
  shell.canvas.addEventListener('pointercancel', endPtr);

  shell.startLoop((dt) => {
    const { ctx, W, H } = shell;
    if (st.charging && !st.done) {
      if (!isRoomPowered('workshop')) {
        st.charging = false;
        shell.setHazard('Питание Мастерской отключено!');
      } else if (st.amps > 4.8) {
        st.charging = false;
        const hz = triggerWorkHazard({ roomId: 'workshop', severity: 'major', reason: `Перегрузка током зарядки (${st.amps.toFixed(1)} А) — закипание банки` });
        shell.setHazard(hz.msg);
        spawnParticles(st.particles, 530, 195, '#ff4d4d', 20, 3.5);
      } else if (st.amps < 2.0) {
        st.charging = false;
        shell.setHazard('Ток слишком мал (< 2.0 А) — выведите ручку тока в зелёную зону 2.0–4.0 А.');
      } else {
        shell.setHazard('');
        st.chargePct = Math.min(100, st.chargePct + dt * 36);
        if (Math.random() < 0.25) spawnParticles(st.particles, 530, 215, '#4ade80', 2, 1.2);
        if (st.chargePct >= 100) {
          st.charging = false;
          rechargeBatteryInWorkshop(100);
          st.done = true;
          spawnParticles(st.particles, 530, 200, '#4ade80', 24, 3.5);
          shell.setDone(true);
        }
      }
    }

    shell.setHint(
      st.done
        ? 'Полевой аккумулятор заряжен до 100%! Нажмите кнопку завершения.'
        : !(st.posOk && st.negOk)
          ? '1) Перетащите красный (+) и чёрный (−) крокодилы на одноимённые клеммы АКБ.'
          : '2) Выставьте ручкой ток в 2.0–4.0 А (>4.8 А — КЗ) и зажмите рубильник «ЗАРЯД» слева снизу.'
    );

    drawBenchBackdrop(ctx, W, H, 'ЗУ-12 // ЗАРЯД ПОЛЕВОГО АККУМУЛЯТОРА');

    // ZU-12 left cabinet
    ctx.fillStyle = '#12161b';
    ctx.strokeStyle = '#594329';
    ctx.fillRect(45, 70, 160, 265);
    ctx.strokeRect(45, 70, 160, 265);
    drawGaugeDial(ctx, 125, 145, 45, (st.amps - 0.5) / 5.5, 'ТОК (А)', `${st.amps.toFixed(1)}А`, [
      { from: 1.5 / 5.5, to: 3.5 / 5.5, color: '#4ade80' },
      { from: 4.3 / 5.5, to: 1, color: '#ff4d4d' }
    ]);

    // Charge hold switch
    ctx.fillStyle = st.done ? '#163020' : st.charging ? '#b45309' : '#1b2228';
    ctx.strokeStyle = st.posOk && st.negOk ? '#4ade80' : '#4a3a26';
    ctx.fillRect(65, 245, 120, 68);
    ctx.strokeRect(65, 245, 120, 68);
    ctx.fillStyle = '#e8c996';
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(st.done ? 'ЗАРЯЖЕН' : st.charging ? 'ИДЁТ ЗАРЯД' : 'ЗАЖАТЬ: ЗАРЯД', 125, 283);

    // Battery body right
    ctx.fillStyle = '#171c22';
    ctx.strokeStyle = '#6b5335';
    ctx.fillRect(425, 155, 210, 175);
    ctx.strokeRect(425, 155, 210, 175);

    // Posts
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(posPost.x - 14, posPost.y - 16, 28, 26);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 14px monospace';
    ctx.fillText('+', posPost.x, posPost.y + 3);

    ctx.fillStyle = '#374151';
    ctx.fillRect(negPost.x - 14, negPost.y - 16, 28, 26);
    ctx.fillStyle = '#fff';
    ctx.fillText('−', negPost.x, negPost.y + 3);

    // 6 electrolyte charge bars inside battery
    for (let c = 0; c < 6; c++) {
      const fill = Math.max(0, Math.min(1, (st.chargePct - c * 16.6) / 16.6));
      ctx.fillStyle = '#0c0f12';
      ctx.fillRect(442 + c * 30, 185, 22, 110);
      ctx.fillStyle = st.done ? '#4ade80' : '#ffb74d';
      ctx.fillRect(442 + c * 30, 295 - fill * 110, 22, fill * 110);
    }
    ctx.fillStyle = '#c5a676';
    ctx.font = '11px monospace';
    ctx.fillText(`ЗАРЯД АКБ: ${Math.round(st.chargePct)}%`, 530, 318);

    // Cables & clamps
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(205, 150);
    ctx.quadraticCurveTo(235, 190, st.posClamp.x, st.posClamp.y);
    ctx.stroke();
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(st.posClamp.x - 16, st.posClamp.y - 10, 32, 20);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 10px monospace';
    ctx.fillText('+', st.posClamp.x, st.posClamp.y + 4);

    ctx.strokeStyle = '#6b7280';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(205, 245);
    ctx.quadraticCurveTo(235, 290, st.negClamp.x, st.negClamp.y);
    ctx.stroke();
    ctx.fillStyle = '#374151';
    ctx.strokeStyle = '#9ca3af';
    ctx.fillRect(st.negClamp.x - 16, st.negClamp.y - 10, 32, 20);
    ctx.strokeRect(st.negClamp.x - 16, st.negClamp.y - 10, 32, 20);
    ctx.fillStyle = '#fff';
    ctx.fillText('−', st.negClamp.x, st.negClamp.y + 4);

    updateAndDrawParticles(ctx, st.particles);
  });
}
