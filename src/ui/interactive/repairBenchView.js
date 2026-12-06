import { store } from '../../core/state.js';
import { audio } from '../../core/audio.js';
import { bus } from '../../core/eventBus.js';
import { ITEMS } from '../../data/worldData.js';
import {
  checkRepairRequirements,
  getStationPowerState,
  isRoomPowered,
  repairEquipment,
  triggerWorkHazard
} from '../../systems/equipmentSystem.js';
import {
  dist,
  drawBenchBackdrop,
  drawGaugeDial,
  drawKnifeSwitch,
  drawToolIcon,
  getCanvasPoint,
  hitCircle,
  hitRect,
  spawnParticles,
  updateAndDrawParticles
} from './canvasWorkbench.js';

const TOOL_IDS = ['breaker_key', 'wrench', 'soldering_iron', 'multimeter', 'flashlight'];

const SHORT_TOOL_NAMES = {
  breaker_key: 'КЛЮЧ ГРЩ',
  wrench: 'КЛЮЧ ГАЕЧН.',
  soldering_iron: 'ПАЯЛЬНИК',
  multimeter: 'МУЛЬТИМЕТР',
  flashlight: 'ФОНАРЬ'
};

export function renderRepairBench(container, { equipId, faultId, onDone, onCancel }) {
  if (container._cleanupRepair) {
    container._cleanupRepair();
    container._cleanupRepair = null;
  }

  const s = store.get();
  const check = checkRepairRequirements(equipId, faultId);

  if (!check.ok) {
    container.innerHTML = `
      <div class="panel" style="margin:0">
        <div class="eyebrow">ВЕРСТАК РЕМОНТА // ПРОВЕРКА ДОПУСКА</div>
        <h3>${s.equipment[equipId]?.name || equipId}</h3>
        <div class="notice warning" style="margin:12px 0">${check.reason}</div>
        <p class="tiny muted">Возьмите недостающий инструмент или деталь со Склада (или соберите деталь в Мастерской), затем вернитесь к ремонту.</p>
        <div class="actions">
          <button type="button" id="repBackBtn">[ НАЗАД ]</button>
        </div>
      </div>
    `;
    container.querySelector('#repBackBtn').onclick = () => onCancel?.();
    return;
  }

  const { eq, fault } = check;
  const needsIsolation = ['blown_fuse', 'cable_cut', 'desync', 'relay_wear'].includes(faultId);
  const isolatedRoom =
    eq.roomId && !eq.roomId.startsWith('territory:') && eq.roomId !== 'electrical_room' && eq.roomId !== 'generator_room'
      ? eq.roomId
      : null;

  const W = 720;
  const H = 410;

  const bench = {
    step: 1,
    selectedTool: '',
    powerIsolatedByBench: false,
    hazardMsg: '',
    hintText: '',
    completed: false,
    particles: [],
    // Drag state
    drag: null, // { type, payload, x, y, prevAngle, startY }
    pointer: { x: 360, y: 205, down: false },
    // Stage 1 visuals
    matTool: null,
    latchProgress: 0,
    leverYOverride: null,
    // blown_fuse
    bolts: [0, 0],
    boltAngles: [0, 0],
    wrenchPos: { x: 115, y: 295 },
    fusePos: { x: 360, y: 215 },
    fuseExtracted: false,
    newFusePos: { x: 115, y: 225 },
    newFuseInserted: false,
    torque: 0,
    torqueDragging: false,
    torqueDone: false,
    // cable_cut
    brokenWireIdx: Math.floor(Math.random() * 3),
    probedWires: [false, false, false],
    probePos: { x: 560, y: 245 },
    stripperPos: { x: 115, y: 290 },
    stripProgress: 0,
    wireLinks: {},
    activeWireSrc: null,
    // overheat
    latchesOpen: [false, false, false, false],
    dustLevels: [100, 100, 100, 100],
    nozzlePos: { x: 105, y: 215 },
    pasteDots: [false, false, false, false],
    syringePos: { x: 105, y: 175 },
    screwOrder: [],
    driverPos: { x: 105, y: 295 },
    // desync
    ironTemp: 300,
    desolderPads: [0, 0, 0],
    ironPos: { x: 120, y: 270 },
    oscTarget: 40 + Math.floor(Math.random() * 28),
    oscVal: 12,
    oscLockHold: 0,
    // relay_wear
    vibPos: 20,
    vibDir: 1,
    armaturePos: { x: 360, y: 215 },
    armatureRemoved: false,
    relayGaps: [20, 78, 22],
    gapHoldTime: 0,
    // mast_misaligned
    locknuts: [18, 80, 16],
    mastLevels: [-26, 30, -22],
    mastHoldTime: 0,
    // Stage 4
    testLeverDown: false,
    testProgress: 0,
    transitionTimer: 0
  };

  let rafId = null;
  let lastTs = performance.now();

  const cleanup = () => {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  };
  container._cleanupRepair = cleanup;

  const isPowerLiveOnTarget = () => {
    const p = getStationPowerState();
    if (!p.hasSupply) return false;
    if (isolatedRoom) return isRoomPowered(isolatedRoom);
    if (equipId === 'switchboard') return s.power.generatorRunning || p.gridOnline;
    return false;
  };

  const stepLabels = [
    '1. ДОПУСК И ИЗОЛЯЦИЯ',
    '2. РАЗБОРКА УЗЛА',
    '3. ВИЗУАЛЬНАЯ ПОЧИНКА',
    '4. ТЕСТ ПОД НАГРУЗКОЙ'
  ];

  container.innerHTML = `
    <div class="panel" style="margin:0">
      <div class="headrow">
        <div>
          <div class="eyebrow">ИНТЕРАКТИВНЫЙ ВЕРСТАК // ${eq.name}</div>
          <h3>${fault.label}</h3>
        </div>
        <button type="button" id="repAbortBtn" class="tiny">[ ПРЕРВАТЬ РЕМОНТ ]</button>
      </div>

      <div class="repair-steps" id="repStepsBar">
        ${stepLabels.map((lbl, idx) => `<div class="repair-step ${idx === 0 ? 'active' : ''}" data-step="${idx + 1}">${lbl}</div>`).join('')}
      </div>

      <div id="repHintBox" class="mono-box tiny" style="margin-bottom:8px"></div>
      <div id="repHazardBox" class="notice warning tiny hidden" style="margin-bottom:8px"></div>

      <canvas id="repairBenchCanvas" width="${W}" height="${H}" style="width:100%;height:auto;touch-action:none;cursor:grab"></canvas>

      <div class="actions" style="margin-top:8px">
        <button type="button" id="repDoneBtn" class="hidden">[ ЗАВЕРШИТЬ И ВЕРНУТЬСЯ ]</button>
      </div>
    </div>
  `;

  const canvas = container.querySelector('#repairBenchCanvas');
  const ctx = canvas.getContext('2d');
  const hintBox = container.querySelector('#repHintBox');
  const hazardBox = container.querySelector('#repHazardBox');
  const doneBtn = container.querySelector('#repDoneBtn');

  const syncHeaderUi = () => {
    container.querySelectorAll('#repStepsBar .repair-step').forEach((el) => {
      const n = Number(el.dataset.step);
      el.className = 'repair-step ' + (bench.completed || bench.step > n ? 'done' : bench.step === n ? 'active' : '');
    });
    if (hazardBox) {
      if (bench.hazardMsg) {
        hazardBox.textContent = bench.hazardMsg;
        hazardBox.classList.remove('hidden');
      } else {
        hazardBox.classList.add('hidden');
      }
    }
    if (doneBtn) {
      doneBtn.classList.toggle('hidden', !bench.completed);
    }
  };

  const raiseHazard = (severity, reason, fx = 360, fy = 205) => {
    const res = triggerWorkHazard({
      equipId,
      roomId: isolatedRoom || eq.roomId,
      severity,
      reason
    });
    bench.hazardMsg = res.msg;
    spawnParticles(bench.particles, fx, fy, severity === 'major' ? '#ff4d4d' : '#ffb74d', 20, 4);
    syncHeaderUi();
  };

  const advanceStep = (nextStep) => {
    bench.step = nextStep;
    bench.hazardMsg = '';
    bench.drag = null;
    bench.transitionTimer = 0;
    audio.tone(640, 0.12, 'sine', 0.035);
    syncHeaderUi();
  };

  container.querySelector('#repAbortBtn').onclick = () => {
    cleanup();
    if (bench.powerIsolatedByBench && isolatedRoom && !s.power.breakers[isolatedRoom]) {
      s.power.breakers[isolatedRoom] = true;
      store.save();
      bus.emit('ui:refresh');
    }
    onCancel?.();
  };

  doneBtn.onclick = () => {
    cleanup();
    onDone?.();
  };

  // Helper layout coords for Stage 1
  const carriedTools = s.inventory.filter((item) => TOOL_IDS.includes(item.id));
  const getToolSlotPos = (idx) => ({ x: 42 + (idx % 2) * 86, y: 92 + Math.floor(idx / 2) * 86 });
  const matCenter = { x: 340, y: 175, r: 58 };
  const latchTrack = { x: 250, y: 290, w: 180, h: 42 };
  const switchRect = { x: 565, y: 115, w: 90, h: 155 };

  // Helper layout coords for faults
  const boltCenters = [{ x: 250, y: 185 }, { x: 470, y: 185 }];
  const scrapTrayRect = { x: 540, y: 260, w: 145, h: 110 };
  const fuseClipRect = { x: 270, y: 180, w: 180, h: 70 };

  const wireXs = [230, 340, 450];
  const srcNodes = [
    { id: 'L1', x: 215, y: 110 },
    { id: 'L2', x: 215, y: 185 },
    { id: 'N', x: 215, y: 260 },
    { id: 'PE', x: 215, y: 335 }
  ];
  const dstNodes = [
    { id: 'PE', x: 515, y: 110 },
    { id: 'L1', x: 515, y: 185 },
    { id: 'N', x: 515, y: 260 },
    { id: 'L2', x: 515, y: 335 }
  ];

  const latchCorners = [
    { x: 225, y: 105 },
    { x: 495, y: 105 },
    { x: 225, y: 325 },
    { x: 495, y: 325 }
  ];
  const dustZones = [
    { x: 285, y: 155 },
    { x: 435, y: 155 },
    { x: 285, y: 275 },
    { x: 435, y: 275 }
  ];
  const screwCorners = [
    { id: 'A', x: 265, y: 120 },
    { id: 'B', x: 475, y: 120 },
    { id: 'C', x: 265, y: 310 },
    { id: 'D', x: 475, y: 310 }
  ];
  const pasteSpots = [
    { x: 335, y: 185 },
    { x: 405, y: 185 },
    { x: 335, y: 245 },
    { x: 405, y: 245 }
  ];

  const solderPads = [
    { x: 310, y: 155 },
    { x: 455, y: 215 },
    { x: 345, y: 290 }
  ];
  const tempKnob = { x: 115, y: 135, r: 44 };
  const trimKnob = { x: 145, y: 215, r: 54 };

  const gapTargets = [
    { min: 45, max: 65, x: 210, label: 'А' },
    { min: 35, max: 55, x: 380, label: 'Б' },
    { min: 50, max: 70, x: 550, label: 'В' }
  ];

  const setHint = (txt) => {
    if (bench.hintText !== txt) {
      bench.hintText = txt;
      hintBox.textContent = txt;
    }
  };

  // Pointer handlers
  const onPointerDown = (e) => {
    const pt = getCanvasPoint(canvas, e);
    bench.pointer = { ...pt, down: true };
    canvas.setPointerCapture(e.pointerId);
    canvas.style.cursor = 'grabbing';

    if (bench.step === 1) {
      // Check knife switch
      if (needsIsolation && hitRect(pt, switchRect.x - 10, switchRect.y - 10, switchRect.w + 20, switchRect.h + 20)) {
        bench.drag = { type: 'switch_lever', x: pt.x, y: pt.y };
        return;
      }
      // Check tool tray
      for (let i = 0; i < carriedTools.length; i++) {
        const sp = getToolSlotPos(i);
        if (hitCircle(pt, sp.x + 36, sp.y + 34, 38)) {
          bench.drag = { type: 'pick_tool', toolId: carriedTools[i].id, x: pt.x, y: pt.y };
          return;
        }
      }
      // Check cover latch
      if (hitRect(pt, latchTrack.x, latchTrack.y, latchTrack.w, latchTrack.h)) {
        if (bench.matTool !== fault.tool) {
          raiseHazard('minor', `Сначала перетащите на рабочий коврик «${ITEMS[fault.tool]?.name || fault.tool}»`, pt.x, pt.y);
          return;
        }
        if (needsIsolation && isPowerLiveOnTarget()) {
          raiseHazard('major', 'Попытка вскрыть узел под напряжением 220В! Дуговой разряд', pt.x, pt.y);
          return;
        }
        bench.drag = { type: 'open_latch', x: pt.x, y: pt.y };
        return;
      }
      return;
    }

    if (bench.step === 2) {
      if (faultId === 'blown_fuse') {
        const bothOut = bench.bolts[0] >= 100 && bench.bolts[1] >= 100;
        if (hitCircle(pt, bench.wrenchPos.x, bench.wrenchPos.y, 44)) {
          bench.drag = { type: 'wrench', lastX: pt.x, lastY: pt.y };
          return;
        }
        if (hitCircle(pt, bench.fusePos.x, bench.fusePos.y, 52) && !bench.fuseExtracted) {
          if (!bothOut) {
            raiseHazard('minor', 'Крышка ещё прикручена болтами! Сначала выкрутите оба болта ключом', pt.x, pt.y);
            return;
          }
          bench.drag = { type: 'extract_fuse' };
          return;
        }
      } else if (faultId === 'cable_cut') {
        if (hitCircle(pt, bench.probePos.x, bench.probePos.y, 38)) {
          bench.drag = { type: 'probe' };
          return;
        }
        if (hitCircle(pt, bench.stripperPos.x, bench.stripperPos.y, 42)) {
          bench.drag = { type: 'stripper', lastX: pt.x, lastY: pt.y };
          return;
        }
      } else if (faultId === 'overheat') {
        for (let i = 0; i < 4; i++) {
          if (!bench.latchesOpen[i] && hitCircle(pt, latchCorners[i].x, latchCorners[i].y, 28)) {
            bench.drag = { type: 'clip', idx: i, ox: latchCorners[i].x, oy: latchCorners[i].y };
            return;
          }
        }
        if (hitCircle(pt, bench.nozzlePos.x, bench.nozzlePos.y, 44)) {
          bench.drag = { type: 'nozzle', lastX: pt.x, lastY: pt.y };
          return;
        }
      } else if (faultId === 'desync') {
        if (hitCircle(pt, tempKnob.x, tempKnob.y, tempKnob.r + 10)) {
          bench.drag = { type: 'temp_knob', startY: pt.y, startVal: bench.ironTemp };
          return;
        }
        if (hitCircle(pt, bench.ironPos.x, bench.ironPos.y, 44)) {
          bench.drag = { type: 'iron' };
          return;
        }
      } else if (faultId === 'relay_wear') {
        if (!bench.armatureRemoved && hitCircle(pt, bench.armaturePos.x, bench.armaturePos.y, 55)) {
          if (bench.vibPos < 35 || bench.vibPos > 65) {
            raiseHazard('minor', 'Якорь сорвался вне мёртвой точки вибрации! Ловите зелёный сектор', pt.x, pt.y);
            return;
          }
          bench.drag = { type: 'armature' };
          return;
        }
      } else if (faultId === 'mast_misaligned') {
        for (let i = 0; i < 3; i++) {
          const y = 125 + i * 95;
          const kx = 190 + (bench.locknuts[i] / 100) * 340;
          if (hitCircle(pt, kx, y, 28)) {
            bench.drag = { type: 'locknut', idx: i };
            return;
          }
        }
      }
      return;
    }

    if (bench.step === 3) {
      if (faultId === 'blown_fuse') {
        if (!bench.newFuseInserted && hitCircle(pt, bench.newFusePos.x, bench.newFusePos.y, 45)) {
          bench.drag = { type: 'new_fuse' };
          return;
        }
        if (bench.newFuseInserted && !bench.torqueDone && hitRect(pt, 220, 210, 280, 160)) {
          bench.torqueDragging = true;
          bench.torque = 0;
          bench.drag = { type: 'torque_hold' };
          return;
        }
      } else if (faultId === 'cable_cut') {
        for (const node of srcNodes) {
          if (bench.wireLinks[node.id] !== node.id && hitCircle(pt, node.x, node.y, 26)) {
            bench.activeWireSrc = node.id;
            bench.drag = { type: 'wire_link', src: node.id };
            audio.relayClick();
            return;
          }
        }
      } else if (faultId === 'overheat') {
        if (!bench.pasteDots.every(Boolean) && hitCircle(pt, bench.syringePos.x, bench.syringePos.y, 42)) {
          bench.drag = { type: 'syringe' };
          return;
        }
        if (hitCircle(pt, bench.driverPos.x, bench.driverPos.y, 42)) {
          bench.drag = { type: 'driver', lastX: pt.x, lastY: pt.y };
          return;
        }
      } else if (faultId === 'desync') {
        if (hitCircle(pt, trimKnob.x, trimKnob.y, trimKnob.r + 14)) {
          bench.drag = { type: 'trim_knob', startY: pt.y, startVal: bench.oscVal };
          return;
        }
      } else if (faultId === 'relay_wear') {
        for (let i = 0; i < 3; i++) {
          const tx = gapTargets[i].x;
          const ty = 310 - (bench.relayGaps[i] / 100) * 180;
          if (hitCircle(pt, tx, ty, 32)) {
            bench.drag = { type: 'relay_gap', idx: i };
            return;
          }
        }
      } else if (faultId === 'mast_misaligned') {
        for (let i = 0; i < 3; i++) {
          const cx = 170 + i * 190;
          const hx = cx + (bench.mastLevels[i] / 40) * 60;
          if (hitCircle(pt, hx, 295, 30)) {
            bench.drag = { type: 'mast_tilt', idx: i };
            return;
          }
        }
      }
      return;
    }

    if (bench.step === 4 && !bench.completed) {
      if (hitRect(pt, 120, 110, 175, 210)) {
        bench.testLeverDown = true;
        bench.drag = { type: 'test_hold' };
      }
    }
  };

  const onPointerMove = (e) => {
    const pt = getCanvasPoint(canvas, e);
    bench.pointer.x = pt.x;
    bench.pointer.y = pt.y;
    const d = bench.drag;
    if (!d) return;

    if (d.type === 'switch_lever') {
      const live = isPowerLiveOnTarget();
      bench.leverYOverride = pt.y;
      if (live && pt.y > switchRect.y + switchRect.h * 0.65) {
        if (isolatedRoom) s.power.breakers[isolatedRoom] = false;
        else {
          if (s.power.generatorRunning) s.power.generatorRunning = false;
          if (s.power.gridOnline && equipId === 'switchboard') s.power.gridOnline = false;
        }
        bench.powerIsolatedByBench = true;
        bench.hazardMsg = '';
        bench.leverYOverride = null;
        bench.drag = null;
        audio.relayClick();
        store.addLog(`ТБ // ПИТАНИЕ «${eq.name}» ОТКЛЮЧЕНО РУБИЛЬНИКОМ`);
        store.save();
        bus.emit('ui:refresh');
        syncHeaderUi();
      }
      return;
    }

    if (d.type === 'pick_tool') {
      d.x = pt.x;
      d.y = pt.y;
      return;
    }

    if (d.type === 'open_latch') {
      bench.latchProgress = Math.max(0, Math.min(100, ((pt.x - latchTrack.x) / latchTrack.w) * 100));
      if (bench.latchProgress >= 92) {
        bench.latchProgress = 100;
        advanceStep(2);
      }
      return;
    }

    if (bench.step === 2) {
      if (d.type === 'wrench') {
        bench.wrenchPos.x = pt.x;
        bench.wrenchPos.y = pt.y;
        const motion = Math.hypot(pt.x - d.lastX, pt.y - d.lastY);
        d.lastX = pt.x;
        d.lastY = pt.y;
        boltCenters.forEach((b, idx) => {
          if (bench.bolts[idx] < 100 && hitCircle(pt, b.x, b.y, 48) && motion > 1.5) {
            bench.bolts[idx] = Math.min(100, bench.bolts[idx] + motion * 0.36);
            bench.boltAngles[idx] += motion * 0.08;
            if (Math.random() < 0.16) audio.relayClick();
            if (bench.bolts[idx] >= 100) {
              spawnParticles(bench.particles, b.x, b.y, '#4ade80', 10, 2);
              audio.tone(680, 0.09, 'sine', 0.03);
            }
          }
        });
      } else if (d.type === 'extract_fuse') {
        bench.fusePos.x = pt.x;
        bench.fusePos.y = pt.y;
        if (hitRect(pt, scrapTrayRect.x, scrapTrayRect.y, scrapTrayRect.w, scrapTrayRect.h)) {
          bench.fuseExtracted = true;
          bench.drag = null;
          spawnParticles(bench.particles, pt.x, pt.y, '#ffb74d', 12, 2.5);
          advanceStep(3);
        }
      } else if (d.type === 'probe') {
        bench.probePos.x = pt.x;
        bench.probePos.y = pt.y;
        wireXs.forEach((wx, idx) => {
          if (!bench.probedWires[idx] && hitCircle(pt, wx, 185, 26)) {
            bench.probedWires[idx] = true;
            const isBroken = idx === bench.brokenWireIdx;
            audio.tone(isBroken ? 200 : 880, 0.14, 'sine', 0.035);
            spawnParticles(bench.particles, wx, 185, isBroken ? '#ff6b35' : '#4ade80', 12, 2.2);
          }
        });
      } else if (d.type === 'stripper') {
        bench.stripperPos.x = pt.x;
        bench.stripperPos.y = pt.y;
        const motion = Math.hypot(pt.x - d.lastX, pt.y - d.lastY);
        d.lastX = pt.x;
        d.lastY = pt.y;
        const bx = wireXs[bench.brokenWireIdx];
        if (!bench.probedWires[bench.brokenWireIdx]) {
          for (let idx = 0; idx < 3; idx++) {
            if (hitCircle(pt, wireXs[idx], 185, 28) && motion > 4) {
              bench.drag = null;
              raiseHazard('minor', 'Сначала прозвоните жилы щупом мультиметра, чтобы найти обрыв!', pt.x, pt.y);
              return;
            }
          }
        } else if (hitCircle(pt, bx, 185, 42) && motion > 1.5) {
          bench.stripProgress = Math.min(100, bench.stripProgress + motion * 0.45);
          if (Math.random() < 0.2) spawnParticles(bench.particles, bx, 185, '#d97706', 3, 1.5);
          if (bench.stripProgress >= 100) {
            advanceStep(3);
          }
        }
      } else if (d.type === 'clip') {
        const cx = 360;
        const cy = 215;
        const dStart = dist(d.ox, d.oy, cx, cy);
        const dCur = dist(pt.x, pt.y, cx, cy);
        if (dCur - dStart > 28) {
          bench.latchesOpen[d.idx] = true;
          bench.drag = null;
          audio.relayClick();
          spawnParticles(bench.particles, pt.x, pt.y, '#4ade80', 8, 2);
        }
      } else if (d.type === 'nozzle') {
        bench.nozzlePos.x = pt.x;
        bench.nozzlePos.y = pt.y;
        const motion = Math.hypot(pt.x - d.lastX, pt.y - d.lastY);
        d.lastX = pt.x;
        d.lastY = pt.y;
        if (!bench.latchesOpen.every(Boolean)) {
          if (hitRect(pt, 230, 110, 260, 210) && motion > 4) {
            bench.drag = null;
            raiseHazard('minor', 'Отщёлкните все 4 фиксатора решётки перед продувкой радиатора!', pt.x, pt.y);
          }
          return;
        }
        if (motion > 1.5) {
          dustZones.forEach((z, idx) => {
            if (bench.dustLevels[idx] > 0 && hitCircle(pt, z.x, z.y, 56)) {
              bench.dustLevels[idx] = Math.max(0, bench.dustLevels[idx] - motion * 0.55);
              if (Math.random() < 0.35) spawnParticles(bench.particles, z.x, z.y, '#9ca3af', 3, 2.8);
            }
          });
          if (bench.dustLevels.every((v) => v <= 0)) {
            advanceStep(3);
          }
        }
      } else if (d.type === 'temp_knob') {
        const delta = (d.startY - pt.y) * 1.4;
        bench.ironTemp = Math.max(200, Math.min(420, Math.round((d.startVal + delta) / 5) * 5));
      } else if (d.type === 'iron') {
        bench.ironPos.x = pt.x;
        bench.ironPos.y = pt.y;
      } else if (d.type === 'armature') {
        bench.armaturePos.x = Math.max(300, Math.min(420, pt.x));
        bench.armaturePos.y = pt.y;
        if (pt.y < 110) {
          bench.armatureRemoved = true;
          bench.drag = null;
          spawnParticles(bench.particles, 360, 140, '#4ade80', 12, 2.2);
          advanceStep(3);
        }
      } else if (d.type === 'locknut') {
        const val = Math.max(0, Math.min(100, Math.round(((pt.x - 190) / 340) * 100)));
        bench.locknuts[d.idx] = val;
        if (val > 85) {
          bench.locknuts[d.idx] = 15;
          bench.drag = null;
          raiseHazard('minor', 'Трос сорвался со шпильки при чрезмерном ослаблении (>85%)!', pt.x, pt.y);
        } else if (bench.locknuts.every((v) => v >= 40 && v <= 70)) {
          advanceStep(3);
        }
      }
      return;
    }

    if (bench.step === 3) {
      if (d.type === 'new_fuse') {
        bench.newFusePos.x = pt.x;
        bench.newFusePos.y = pt.y;
        if (hitRect(pt, fuseClipRect.x, fuseClipRect.y, fuseClipRect.w, fuseClipRect.h)) {
          bench.newFuseInserted = true;
          bench.drag = null;
          audio.relayClick();
          spawnParticles(bench.particles, 360, 215, '#4ade80', 12, 2);
        }
      } else if (d.type === 'syringe') {
        bench.syringePos.x = pt.x;
        bench.syringePos.y = pt.y;
        pasteSpots.forEach((sp, idx) => {
          if (!bench.pasteDots[idx] && hitCircle(pt, sp.x, sp.y, 26)) {
            bench.pasteDots[idx] = true;
            audio.relayClick();
            spawnParticles(bench.particles, sp.x, sp.y, '#cbd5e1', 6, 1.4);
          }
        });
      } else if (d.type === 'driver') {
        bench.driverPos.x = pt.x;
        bench.driverPos.y = pt.y;
        const motion = Math.hypot(pt.x - d.lastX, pt.y - d.lastY);
        d.lastX = pt.x;
        d.lastY = pt.y;
        if (motion > 2.5) {
          const expectedSeq = ['A', 'D', 'B', 'C'];
          for (const sc of screwCorners) {
            if (!bench.screwOrder.includes(sc.id) && hitCircle(pt, sc.x, sc.y, 26)) {
              if (!bench.pasteDots.every(Boolean)) {
                bench.drag = null;
                raiseHazard('minor', 'Сначала нанесите термопасту шприцем на все 4 зоны кристалла!', sc.x, sc.y);
                return;
              }
              const nextExp = expectedSeq[bench.screwOrder.length];
              if (sc.id === nextExp) {
                bench.screwOrder.push(sc.id);
                audio.tone(680, 0.09, 'sine', 0.03);
                spawnParticles(bench.particles, sc.x, sc.y, '#4ade80', 8, 2);
                if (bench.screwOrder.length === 4) {
                  advanceStep(4);
                }
              } else {
                bench.screwOrder = [];
                bench.drag = null;
                raiseHazard('minor', 'Перекос радиатора! Тяните винты крест-накрест: A → D → B → C', sc.x, sc.y);
              }
              return;
            }
          }
        }
      } else if (d.type === 'trim_knob') {
        const delta = (d.startY - pt.y) * 0.45;
        bench.oscVal = Math.max(0, Math.min(100, Math.round(d.startVal + delta)));
      } else if (d.type === 'relay_gap') {
        const pct = Math.max(0, Math.min(100, Math.round(((310 - pt.y) / 180) * 100)));
        bench.relayGaps[d.idx] = pct;
      } else if (d.type === 'mast_tilt') {
        const cx = 170 + d.idx * 190;
        const deg = Math.max(-40, Math.min(40, Math.round(((pt.x - cx) / 60) * 40)));
        bench.mastLevels[d.idx] = deg;
      }
    }
  };

  const onPointerUp = (e) => {
    const pt = getCanvasPoint(canvas, e);
    bench.pointer.down = false;
    canvas.style.cursor = 'grab';
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    const d = bench.drag;
    bench.drag = null;
    bench.leverYOverride = null;

    if (!d) return;

    if (bench.step === 1 && d.type === 'pick_tool') {
      if (hitCircle(pt, matCenter.x, matCenter.y, matCenter.r + 20)) {
        if (d.toolId !== fault.tool) {
          raiseHazard('minor', `Инструмент «${ITEMS[d.toolId]?.name || d.toolId}» не подходит для «${fault.label}»`, matCenter.x, matCenter.y);
        } else {
          bench.matTool = d.toolId;
          bench.selectedTool = d.toolId;
          bench.hazardMsg = '';
          audio.relayClick();
          spawnParticles(bench.particles, matCenter.x, matCenter.y, '#4ade80', 12, 2);
        }
      }
    } else if (bench.step === 3 && d.type === 'torque_hold') {
      bench.torqueDragging = false;
      if (bench.torque >= 65 && bench.torque <= 88) {
        bench.torqueDone = true;
        spawnParticles(bench.particles, 360, 215, '#4ade80', 15, 2.5);
        advanceStep(4);
      } else if (bench.torque > 88) {
        bench.torque = 0;
        raiseHazard('major', 'Перетяг зажима — треснул керамический корпус вставки!', 360, 215);
      } else {
        bench.torque = 0;
        raiseHazard('minor', 'Слабая затяжка — отпустите ключ в зелёном секторе 65–88%', 360, 215);
      }
    } else if (bench.step === 3 && d.type === 'wire_link') {
      const src = d.src;
      bench.activeWireSrc = null;
      for (const dst of dstNodes) {
        const alreadyUsed = Object.values(bench.wireLinks).includes(dst.id);
        if (!alreadyUsed && hitCircle(pt, dst.x, dst.y, 32)) {
          if (src === dst.id) {
            bench.wireLinks[src] = dst.id;
            bench.hazardMsg = '';
            audio.tone(760, 0.1, 'sine', 0.03);
            spawnParticles(bench.particles, dst.x, dst.y, '#4ade80', 10, 2);
            if (['L1', 'L2', 'N', 'PE'].every((w) => bench.wireLinks[w] === w)) {
              advanceStep(4);
            }
          } else if ((src === 'L1' || src === 'L2') && dst.id === 'PE') {
            raiseHazard('major', `Фаза ${src} замкнута на защитную землю PE!`, dst.x, dst.y);
          } else {
            raiseHazard('minor', `Неверная клемма: жила ${src} не соответствует ${dst.id}`, dst.x, dst.y);
          }
          break;
        }
      }
    } else if (bench.step === 4 && d.type === 'test_hold') {
      bench.testLeverDown = false;
    }
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);

  // Main render & physics tick
  const frame = (ts) => {
    if (!container.isConnected) {
      cleanup();
      return;
    }
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;

    // Physics / hold progress updates
    if (bench.step === 2) {
      if (faultId === 'desync' && bench.drag?.type === 'iron') {
        solderPads.forEach((pad, idx) => {
          if (bench.desolderPads[idx] < 100 && hitCircle(bench.ironPos, pad.x, pad.y, 26)) {
            if (bench.ironTemp > 380) {
              bench.desolderPads[idx] = 0;
              bench.drag = null;
              raiseHazard('major', `Перегрев жала (${bench.ironTemp} °C > 380 °C)! Отслоение дорожки платы`, pad.x, pad.y);
            } else if (bench.ironTemp < 280) {
              bench.drag = null;
              raiseHazard('minor', `Припой холодный (${bench.ironTemp} °C < 280 °C) — выведите терморегулятор в 280–340 °C`, pad.x, pad.y);
            } else {
              bench.desolderPads[idx] = Math.min(100, bench.desolderPads[idx] + dt * 65);
              if (Math.random() < 0.28) spawnParticles(bench.particles, pad.x, pad.y - 6, '#94a3b8', 2, 1.4);
              if (bench.desolderPads[idx] >= 100) {
                audio.tone(720, 0.1, 'sine', 0.03);
                spawnParticles(bench.particles, pad.x, pad.y, '#4ade80', 10, 2);
                if (bench.desolderPads.every((v) => v >= 100)) {
                  advanceStep(3);
                }
              }
            }
          }
        });
      } else if (faultId === 'relay_wear' && !bench.armatureRemoved) {
        bench.vibPos += bench.vibDir * dt * 68;
        if (bench.vibPos >= 98) { bench.vibPos = 98; bench.vibDir = -1; }
        if (bench.vibPos <= 2) { bench.vibPos = 2; bench.vibDir = 1; }
      }
    } else if (bench.step === 3) {
      if (faultId === 'blown_fuse' && bench.torqueDragging) {
        bench.torque = Math.min(100, bench.torque + dt * 52);
        if (bench.torque >= 100) {
          bench.torqueDragging = false;
          bench.drag = null;
          bench.torque = 0;
          raiseHazard('major', 'Перетяг зажима — треснул керамический корпус вставки!', 360, 215);
        }
      } else if (faultId === 'desync') {
        if (Math.abs(bench.oscVal - bench.oscTarget) <= 3) {
          bench.oscLockHold = Math.min(1, bench.oscLockHold + dt * 1.4);
          if (bench.oscLockHold >= 1) {
            spawnParticles(bench.particles, 440, 215, '#4ade80', 16, 2.6);
            advanceStep(4);
          }
        } else {
          bench.oscLockHold = Math.max(0, bench.oscLockHold - dt * 2);
        }
      } else if (faultId === 'relay_wear') {
        const ok = gapTargets.every((t, i) => bench.relayGaps[i] >= t.min && bench.relayGaps[i] <= t.max);
        if (ok) {
          bench.gapHoldTime = Math.min(1, bench.gapHoldTime + dt * 1.8);
          if (bench.gapHoldTime >= 1) {
            spawnParticles(bench.particles, 380, 200, '#4ade80', 14, 2.2);
            advanceStep(4);
          }
        } else {
          bench.gapHoldTime = 0;
        }
      } else if (faultId === 'mast_misaligned') {
        const ok = Math.max(...bench.mastLevels.map((v) => Math.abs(v))) <= 10;
        if (ok) {
          bench.mastHoldTime = Math.min(1, bench.mastHoldTime + dt * 1.8);
          if (bench.mastHoldTime >= 1) {
            spawnParticles(bench.particles, 360, 180, '#4ade80', 14, 2.2);
            advanceStep(4);
          }
        } else {
          bench.mastHoldTime = 0;
        }
      }
    } else if (bench.step === 4 && !bench.completed) {
      if (bench.testLeverDown) {
        bench.testProgress = Math.min(100, bench.testProgress + dt * 44);
        if (bench.testProgress >= 100) {
          bench.testLeverDown = false;
          bench.drag = null;
          if (bench.powerIsolatedByBench) {
            if (isolatedRoom) s.power.breakers[isolatedRoom] = true;
            if (equipId === 'switchboard' && !s.power.gridOnline) s.power.gridOnline = true;
          }
          const ok = repairEquipment(equipId, faultId);
          if (ok) {
            bench.completed = true;
            spawnParticles(bench.particles, 440, 210, '#4ade80', 26, 3.5);
            syncHeaderUi();
          } else {
            bench.hazardMsg = 'Ошибка фиксации ремонта — проверьте наличие инструмента/ЗИП.';
            syncHeaderUi();
          }
        }
      } else if (bench.testProgress > 0 && bench.testProgress < 100) {
        bench.testProgress = Math.max(0, bench.testProgress - dt * 16);
      }
    }

    // Draw scene
    drawBenchBackdrop(ctx, W, H, `ВЕРСТАК // ${eq.name.toUpperCase()} — ${fault.label.toUpperCase()}`);

    if (bench.step === 1) {
      const live = needsIsolation && isPowerLiveOnTarget();
      setHint(
        live
          ? '1) Переведите рубильник справа вниз (отключите 220В). 2) Перетащите нужный инструмент на магнитный коврик. 3) Сдвиньте задвижку кожуха вправо.'
          : '1) Перетащите подходящий инструмент из лотка слева на коврик. 2) Сдвиньте задвижку кожуха вправо для разборки.'
      );

      // Tool tray left
      ctx.fillStyle = '#0c0f12';
      ctx.strokeStyle = '#3c3020';
      ctx.fillRect(24, 52, 195, 330);
      ctx.strokeRect(24, 52, 195, 330);
      ctx.fillStyle = '#c5a676';
      ctx.font = '10px monospace';
      ctx.textAlign = 'left';
      ctx.fillText('ИНСТРУМЕНТЫ В РЮКЗАКЕ:', 34, 70);

      carriedTools.forEach((entry, idx) => {
        const sp = getToolSlotPos(idx);
        const picked = bench.matTool === entry.id;
        ctx.fillStyle = picked ? '#132418' : '#13161b';
        ctx.strokeStyle = picked ? '#4ade80' : '#4a3a26';
        ctx.fillRect(sp.x, sp.y, 76, 72);
        ctx.strokeRect(sp.x, sp.y, 76, 72);
        drawToolIcon(ctx, entry.id, sp.x + 38, sp.y + 30, 0.9, -0.3);
        ctx.fillStyle = picked ? '#4ade80' : '#c5a676';
        ctx.font = '9px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(SHORT_TOOL_NAMES[entry.id] || entry.id, sp.x + 38, sp.y + 62);
      });

      // Magnetic work mat
      ctx.fillStyle = '#0f1318';
      ctx.strokeStyle = bench.matTool === fault.tool ? '#4ade80' : '#ffb74d';
      ctx.lineWidth = 2;
      ctx.setLineDash(bench.matTool ? [] : [5, 5]);
      ctx.beginPath();
      ctx.arc(matCenter.x, matCenter.y, matCenter.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#8a765d';
      ctx.font = '10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(bench.matTool ? `В РАБОТЕ: ${SHORT_TOOL_NAMES[bench.matTool]}` : 'ПЕРЕТАЩИТЕ ИНСТРУМЕНТ СЮДА', matCenter.x, matCenter.y + matCenter.r + 18);
      if (bench.matTool) {
        drawToolIcon(ctx, bench.matTool, matCenter.x, matCenter.y, 1.35, -0.2);
      }

      // Cover latch slider
      ctx.fillStyle = '#121519';
      ctx.strokeStyle = bench.matTool === fault.tool && !live ? '#4ade80' : '#4a3a26';
      ctx.fillRect(latchTrack.x, latchTrack.y, latchTrack.w, latchTrack.h);
      ctx.strokeRect(latchTrack.x, latchTrack.y, latchTrack.w, latchTrack.h);
      const handleX = latchTrack.x + 6 + (bench.latchProgress / 100) * (latchTrack.w - 48);
      ctx.fillStyle = bench.matTool === fault.tool && !live ? '#ffb74d' : '#3a2f22';
      ctx.fillRect(handleX, latchTrack.y + 5, 36, latchTrack.h - 10);
      ctx.fillStyle = '#c5a676';
      ctx.font = '10px monospace';
      ctx.fillText('СДВИНЬТЕ ЗАДВИЖКУ ВПРАВО →', latchTrack.x + latchTrack.w / 2, latchTrack.y - 8);

      // Required ZP badge
      ctx.fillStyle = '#8a765d';
      ctx.fillText(`ЗИП: ${fault.part ? (ITEMS[fault.part]?.name || fault.part) : 'НЕ ТРЕБУЕТСЯ'}`, matCenter.x, 78);

      // Knife switch right
      if (needsIsolation) {
        drawKnifeSwitch(ctx, switchRect.x, switchRect.y, switchRect.w, switchRect.h, live, bench.drag?.type === 'switch_lever');
      } else {
        ctx.fillStyle = '#101814';
        ctx.strokeStyle = '#4ade80';
        ctx.strokeRect(535, 130, 150, 100);
        ctx.fillStyle = '#4ade80';
        ctx.font = 'bold 11px monospace';
        ctx.fillText('ЦЕПЬ БЕЗ 220В', 610, 175);
        ctx.font = '10px monospace';
        ctx.fillText('ДОПУСК ОТКРЫТ', 610, 195);
      }

      if (bench.drag?.type === 'pick_tool') {
        drawToolIcon(ctx, bench.drag.toolId, bench.drag.x, bench.drag.y, 1.35, -0.2);
      }
    } else if (bench.step === 2) {
      if (faultId === 'blown_fuse') {
        const bothOut = bench.bolts[0] >= 100 && bench.bolts[1] >= 100;
        setHint(
          bothOut
            ? 'Крышка снята! Схватите сгоревшую вставку ПН-2 и перетащите её в лоток «СБРОС» справа.'
            : 'Возьмите гаечный ключ слева и поводите им кругами поверх обоих болтов А и Б, чтобы их выкрутить.'
        );

        // Scrap tray
        ctx.fillStyle = '#120d0b';
        ctx.strokeStyle = '#ff6b35';
        ctx.setLineDash([4, 4]);
        ctx.fillRect(scrapTrayRect.x, scrapTrayRect.y, scrapTrayRect.w, scrapTrayRect.h);
        ctx.strokeRect(scrapTrayRect.x, scrapTrayRect.y, scrapTrayRect.w, scrapTrayRect.h);
        ctx.setLineDash([]);
        ctx.fillStyle = '#ff8b73';
        ctx.font = '10px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('СБРОС СГОРЕВШЕЙ', scrapTrayRect.x + scrapTrayRect.w / 2, scrapTrayRect.y + 52);
        ctx.fillText('ВСТАВКИ ПН-2', scrapTrayRect.x + scrapTrayRect.w / 2, scrapTrayRect.y + 66);

        // Fuse holder underneath
        ctx.fillStyle = '#161310';
        ctx.strokeStyle = '#6b5335';
        ctx.fillRect(fuseClipRect.x, fuseClipRect.y, fuseClipRect.w, fuseClipRect.h);
        ctx.strokeRect(fuseClipRect.x, fuseClipRect.y, fuseClipRect.w, fuseClipRect.h);
        // Copper clips
        ctx.fillStyle = '#d97706';
        ctx.fillRect(280, 192, 18, 46);
        ctx.fillRect(422, 192, 18, 46);

        // Burnt fuse
        if (!bench.fuseExtracted) {
          ctx.save();
          ctx.translate(bench.fusePos.x, bench.fusePos.y);
          ctx.fillStyle = '#29221d';
          ctx.strokeStyle = '#ff6b35';
          ctx.lineWidth = 2;
          ctx.fillRect(-58, -14, 116, 28);
          ctx.strokeRect(-58, -14, 116, 28);
          // Burn scorch mark
          ctx.fillStyle = 'rgba(0,0,0,0.65)';
          ctx.beginPath();
          ctx.arc(0, 0, 14, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ffb74d';
          ctx.font = '10px monospace';
          ctx.textAlign = 'center';
          ctx.fillText('ПН-2 (СГОРЕЛ)', 0, 4);
          ctx.restore();
        }

        // Translucent cover if bolts remain
        if (!bothOut) {
          ctx.fillStyle = 'rgba(26, 30, 36, 0.90)';
          ctx.strokeStyle = '#ffb74d';
          ctx.lineWidth = 2;
          ctx.fillRect(200, 120, 320, 140);
          ctx.strokeRect(200, 120, 320, 140);
          ctx.fillStyle = '#c5a676';
          ctx.font = '11px monospace';
          ctx.textAlign = 'center';
          ctx.fillText('ЗАЩИТНАЯ КРЫШКА ГРЩ', 360, 145);
        }

        // Bolts
        boltCenters.forEach((b, idx) => {
          const pct = Math.round(bench.bolts[idx]);
          ctx.save();
          ctx.translate(b.x, b.y);
          ctx.rotate(bench.boltAngles[idx]);
          ctx.fillStyle = pct >= 100 ? '#1f2d24' : '#6b7280';
          ctx.strokeStyle = pct >= 100 ? '#4ade80' : '#e5e7eb';
          ctx.lineWidth = 2;
          ctx.beginPath();
          for (let k = 0; k < 6; k++) {
            const a = (k / 6) * Math.PI * 2;
            const px = Math.cos(a) * 18;
            const py = Math.sin(a) * 18;
            if (k === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
          ctx.fillStyle = pct >= 100 ? '#4ade80' : '#ffb74d';
          ctx.font = '10px monospace';
          ctx.textAlign = 'center';
          ctx.fillText(`${idx === 0 ? 'БОЛТ А' : 'БОЛТ Б'}: ${pct}%`, b.x, b.y + 34);
        });

        drawToolIcon(ctx, 'wrench', bench.wrenchPos.x, bench.wrenchPos.y, 1.3, -0.35);
      } else if (faultId === 'cable_cut') {
        const found = bench.probedWires[bench.brokenWireIdx];
        setHint(
          found
            ? `Обрыв найден на жиле ${['L1', 'L2', 'N'][bench.brokenWireIdx]}! Поводите ножом-стриппером (слева) по повреждённой жиле для зачистки.`
            : 'Возьмите красный щуп мультиметра (справа) и коснитесь контактных площадок всех трёх жил для поиска обрыва.'
        );

        // Junction box
        ctx.fillStyle = '#0f1318';
        ctx.strokeStyle = '#594329';
        ctx.fillRect(160, 65, 360, 265);
        ctx.strokeRect(160, 65, 360, 265);

        const labels = ['ЖИЛА L1', 'ЖИЛА L2', 'ЖИЛА N'];
        const colors = ['#b45309', '#991b1b', '#2563eb'];
        wireXs.forEach((wx, idx) => {
          const isBroken = idx === bench.brokenWireIdx;
          const probed = bench.probedWires[idx];
          ctx.strokeStyle = colors[idx];
          ctx.lineWidth = 10;
          ctx.beginPath();
          ctx.moveTo(wx, 85);
          if (isBroken && probed) {
            ctx.lineTo(wx, 175);
            ctx.moveTo(wx, 200);
          }
          ctx.lineTo(wx, 305);
          ctx.stroke();

          // Stripped copper reveal
          if (isBroken && bench.stripProgress > 0) {
            ctx.strokeStyle = '#f59e0b';
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.moveTo(wx, 170);
            ctx.lineTo(wx, 170 + (bench.stripProgress / 100) * 35);
            ctx.stroke();
          }

          // Brass test pad
          ctx.fillStyle = probed ? (isBroken ? '#ef4444' : '#4ade80') : '#fbbf24';
          ctx.beginPath();
          ctx.arc(wx, 185, 11, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#c5a676';
          ctx.font = '10px monospace';
          ctx.textAlign = 'center';
          ctx.fillText(labels[idx], wx, 323);
        });

        // Ohmmeter dial
        const probedBroken = bench.probedWires[bench.brokenWireIdx] && hitCircle(bench.probePos, wireXs[bench.brokenWireIdx], 185, 30);
        const probedOk = wireXs.some((wx, i) => i !== bench.brokenWireIdx && bench.probedWires[i] && hitCircle(bench.probePos, wx, 185, 30));
        drawGaugeDial(ctx, 615, 130, 52, probedBroken ? 0.96 : probedOk ? 0.08 : 0.5, 'ОММЕТР', probedBroken ? '∞ Ом' : probedOk ? '0.4 Ом' : '---', [
          { from: 0, to: 0.25, color: '#4ade80' },
          { from: 0.78, to: 1, color: '#ff4d4d' }
        ]);

        // Flexible probe wire & red probe
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(615, 185);
        ctx.quadraticCurveTo(650, 320, bench.probePos.x, bench.probePos.y + 18);
        ctx.stroke();
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(bench.probePos.x - 5, bench.probePos.y - 4, 10, 26);
        ctx.fillStyle = '#e5e7eb';
        ctx.beginPath();
        ctx.moveTo(bench.probePos.x - 2, bench.probePos.y - 4);
        ctx.lineTo(bench.probePos.x, bench.probePos.y - 18);
        ctx.lineTo(bench.probePos.x + 2, bench.probePos.y - 4);
        ctx.fill();

        // Stripper tool
        drawToolIcon(ctx, 'wrench', bench.stripperPos.x, bench.stripperPos.y, 1.15, 0.25);
        ctx.fillStyle = '#c5a676';
        ctx.font = '9px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`СТРИППЕР (${Math.round(bench.stripProgress)}%)`, bench.stripperPos.x, bench.stripperPos.y + 32);
      } else if (faultId === 'overheat') {
        const allOpen = bench.latchesOpen.every(Boolean);
        setHint(
          allOpen
            ? 'Крышка снята! Возьмите сопло обдува слева и водите им по 4 пыльным секциям радиатора до полной очистки.'
            : 'Отщёлкните 4 угловых фиксатора наружу (потяните от центра к краям), чтобы снять решётку радиатора.'
        );

        // Radiator fins
        ctx.fillStyle = '#181c20';
        ctx.strokeStyle = '#475569';
        ctx.fillRect(230, 105, 260, 220);
        ctx.strokeRect(230, 105, 260, 220);
        for (let fy = 115; fy < 320; fy += 11) {
          ctx.strokeStyle = '#4b5563';
          ctx.beginPath();
          ctx.moveTo(238, fy);
          ctx.lineTo(482, fy);
          ctx.stroke();
        }

        // Dust clouds
        dustZones.forEach((z, idx) => {
          const dLvl = bench.dustLevels[idx];
          if (dLvl > 0) {
            ctx.save();
            ctx.globalAlpha = (dLvl / 100) * 0.85;
            ctx.fillStyle = '#78716c';
            ctx.beginPath();
            ctx.arc(z.x, z.y, 44, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
            ctx.fillStyle = '#e7e5e4';
            ctx.font = '10px monospace';
            ctx.textAlign = 'center';
            ctx.fillText(`ПЫЛЬ ${Math.round(dLvl)}%`, z.x, z.y + 4);
          } else {
            ctx.fillStyle = '#4ade80';
            ctx.font = '10px monospace';
            ctx.textAlign = 'center';
            ctx.fillText('ЧИСТО', z.x, z.y + 4);
          }
        });

        // Translucent grille if not open
        if (!allOpen) {
          ctx.fillStyle = 'rgba(20, 24, 28, 0.72)';
          ctx.fillRect(230, 105, 260, 220);
          ctx.strokeStyle = '#ffb74d';
          ctx.strokeRect(230, 105, 260, 220);
        }

        // 4 corner latches
        latchCorners.forEach((lc, idx) => {
          const open = bench.latchesOpen[idx];
          ctx.fillStyle = open ? '#4ade80' : '#ffb74d';
          ctx.beginPath();
          ctx.arc(lc.x + (open ? (lc.x < 360 ? -18 : 18) : 0), lc.y, 12, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#07090b';
          ctx.font = 'bold 10px monospace';
          ctx.textAlign = 'center';
          ctx.fillText(String(idx + 1), lc.x + (open ? (lc.x < 360 ? -18 : 18) : 0), lc.y + 4);
        });

        // Air nozzle
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(bench.nozzlePos.x - 16, bench.nozzlePos.y - 7, 26, 14);
        ctx.fillStyle = '#e2e8f0';
        ctx.beginPath();
        ctx.moveTo(bench.nozzlePos.x + 10, bench.nozzlePos.y - 4);
        ctx.lineTo(bench.nozzlePos.x + 28, bench.nozzlePos.y);
        ctx.lineTo(bench.nozzlePos.x + 10, bench.nozzlePos.y + 4);
        ctx.fill();
        ctx.fillStyle = '#7dd3fc';
        ctx.font = '9px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('ОБДУВ', bench.nozzlePos.x, bench.nozzlePos.y + 24);
      } else if (faultId === 'desync') {
        setHint('1) Крутите ручку температуры (280–340 °C, >380 °C — пробой!). 2) Перетащите горячее жало паяльника на 3 площадки платы.');

        // Temp knob left
        drawGaugeDial(ctx, tempKnob.x, tempKnob.y, tempKnob.r, (bench.ironTemp - 200) / 220, 'ПАЯЛЬНИК °C', `${bench.ironTemp}°C`, [
          { from: 0.36, to: 0.64, color: '#4ade80' },
          { from: 0.82, to: 1, color: '#ff4d4d' }
        ]);
        ctx.fillStyle = '#8a765d';
        ctx.font = '9px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('ТЯНИТЕ ВВЕРХ/ВНИЗ', tempKnob.x, tempKnob.y + tempKnob.r + 28);

        // PCB board
        ctx.fillStyle = '#0c2419';
        ctx.strokeStyle = '#2f855a';
        ctx.lineWidth = 2;
        ctx.fillRect(235, 85, 340, 265);
        ctx.strokeRect(235, 85, 340, 265);

        solderPads.forEach((pad, idx) => {
          const pct = Math.round(bench.desolderPads[idx]);
          ctx.fillStyle = pct >= 100 ? '#111827' : '#d1d5db';
          ctx.strokeStyle = pct >= 100 ? '#4ade80' : '#ffb74d';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(pad.x, pad.y, 18, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = pct >= 100 ? '#4ade80' : '#ffb74d';
          ctx.font = '10px monospace';
          ctx.textAlign = 'center';
          ctx.fillText(`П${idx + 1}: ${pct}%`, pad.x, pad.y + 32);
        });

        // Soldering iron
        drawToolIcon(ctx, 'soldering_iron', bench.ironPos.x - 22, bench.ironPos.y, 1.35, 0);
      } else if (faultId === 'relay_wear') {
        setHint('Поймайте момент, когда индикатор вибрации входит в ЗЕЛЁНУЮ зону (35–65%), и резко потяните якорь реле вверх!');

        // Vibration phase bar
        ctx.fillStyle = '#0d1014';
        ctx.strokeStyle = '#594329';
        ctx.fillRect(160, 62, 400, 28);
        ctx.strokeRect(160, 62, 400, 28);
        ctx.fillStyle = 'rgba(74, 222, 128, 0.28)';
        ctx.fillRect(160 + 400 * 0.35, 62, 400 * 0.3, 28);
        const vx = 160 + (bench.vibPos / 100) * 400;
        ctx.fillStyle = bench.vibPos >= 35 && bench.vibPos <= 65 ? '#4ade80' : '#ff6b35';
        ctx.fillRect(vx - 3, 60, 6, 32);

        // Relay coil body
        ctx.fillStyle = '#1f160e';
        ctx.strokeStyle = '#b45309';
        ctx.fillRect(280, 240, 160, 110);
        ctx.strokeRect(280, 240, 160, 110);
        ctx.fillStyle = '#c5a676';
        ctx.font = '10px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('КАТУШКА РЕЛЕ', 360, 300);

        // Vibrating armature
        const jitter = Math.sin(ts * 0.045) * (bench.vibPos >= 35 && bench.vibPos <= 65 ? 1.5 : 8);
        const ax = bench.armaturePos.x + jitter;
        const ay = bench.armaturePos.y;
        ctx.fillStyle = '#6b7280';
        ctx.strokeStyle = bench.vibPos >= 35 && bench.vibPos <= 65 ? '#4ade80' : '#ffb74d';
        ctx.lineWidth = 2;
        ctx.fillRect(ax - 44, ay - 18, 88, 36);
        ctx.strokeRect(ax - 44, ay - 18, 88, 36);
        ctx.fillStyle = '#f8fafc';
        ctx.fillText('ЯКОРЬ ↑ ТЯНИТЕ ВВЕРХ', ax, ay + 4);
      } else if (faultId === 'mast_misaligned') {
        setHint('Перетащите ползунки трёх контрогаек растяжек в зелёный коридор 40–70% (выше 85% срывает трос).');
        const names = ['РАСТЯЖКА С', 'РАСТЯЖКА ЮВ', 'РАСТЯЖКА З'];
        for (let i = 0; i < 3; i++) {
          const y = 125 + i * 95;
          const val = bench.locknuts[i];
          const ok = val >= 40 && val <= 70;
          ctx.fillStyle = '#111519';
          ctx.strokeStyle = '#4a3a26';
          ctx.fillRect(190, y - 10, 340, 20);
          ctx.strokeRect(190, y - 10, 340, 20);
          ctx.fillStyle = 'rgba(74, 222, 128, 0.25)';
          ctx.fillRect(190 + 340 * 0.4, y - 10, 340 * 0.3, 20);
          ctx.fillStyle = 'rgba(255, 77, 77, 0.22)';
          ctx.fillRect(190 + 340 * 0.85, y - 10, 340 * 0.15, 20);

          const kx = 190 + (val / 100) * 340;
          ctx.fillStyle = ok ? '#4ade80' : '#ffb74d';
          ctx.strokeStyle = '#07090b';
          ctx.fillRect(kx - 14, y - 18, 28, 36);
          ctx.strokeRect(kx - 14, y - 18, 28, 36);

          ctx.fillStyle = ok ? '#4ade80' : '#c5a676';
          ctx.font = '10px monospace';
          ctx.textAlign = 'left';
          ctx.fillText(`${names[i]}: ${val}%`, 65, y + 4);
        }
      }
    } else if (bench.step === 3) {
      if (faultId === 'blown_fuse') {
        setHint(
          bench.newFuseInserted
            ? 'Удерживайте зажатой кнопку мыши/палец на динамометрическом ключе и отпустите точно в зелёном секторе 65–88%!'
            : 'Перетащите новую керамическую вставку ПН-2 слева в медные губки по центру.'
        );
        // Copper clips
        ctx.fillStyle = '#161310';
        ctx.strokeStyle = '#6b5335';
        ctx.fillRect(fuseClipRect.x, fuseClipRect.y, fuseClipRect.w, fuseClipRect.h);
        ctx.strokeRect(fuseClipRect.x, fuseClipRect.y, fuseClipRect.w, fuseClipRect.h);
        ctx.fillStyle = '#d97706';
        ctx.fillRect(280, 192, 18, 46);
        ctx.fillRect(422, 192, 18, 46);

        if (!bench.newFuseInserted) {
          ctx.fillStyle = '#e2e8f0';
          ctx.strokeStyle = '#4ade80';
          ctx.lineWidth = 2;
          ctx.fillRect(bench.newFusePos.x - 52, bench.newFusePos.y - 14, 104, 28);
          ctx.strokeRect(bench.newFusePos.x - 52, bench.newFusePos.y - 14, 104, 28);
          ctx.fillStyle = '#0f172a';
          ctx.font = 'bold 10px monospace';
          ctx.textAlign = 'center';
          ctx.fillText('НОВАЯ ПН-2', bench.newFusePos.x, bench.newFusePos.y + 4);
        } else {
          ctx.fillStyle = '#e2e8f0';
          ctx.strokeStyle = '#4ade80';
          ctx.fillRect(302, 201, 116, 28);
          ctx.strokeRect(302, 201, 116, 28);
          ctx.fillStyle = '#0f172a';
          ctx.font = 'bold 10px monospace';
          ctx.textAlign = 'center';
          ctx.fillText('ПН-2 В ГУБКАХ', 360, 219);

          drawGaugeDial(ctx, 575, 195, 64, bench.torque / 100, 'ДИНАМОМЕТР', `${Math.round(bench.torque)}%`, [
            { from: 0.65, to: 0.88, color: '#4ade80' },
            { from: 0.89, to: 1, color: '#ff4d4d' }
          ]);

          ctx.fillStyle = bench.torqueDragging ? '#ffb74d' : '#1b2228';
          ctx.strokeStyle = '#ffb74d';
          ctx.fillRect(225, 290, 270, 56);
          ctx.strokeRect(225, 290, 270, 56);
          ctx.fillStyle = bench.torqueDragging ? '#07090b' : '#ffb74d';
          ctx.font = 'bold 11px monospace';
          ctx.fillText('УДЕРЖИВАЙТЕ КЛЮЧ ДО 65–88%', 360, 322);
        }
      } else if (faultId === 'cable_cut') {
        setHint('Протяните каждый провод слева к одноимённой клемме справа. Осторожно: фаза L1/L2 на PE вызывает КЗ!');
        const wireCols = { L1: '#f59e0b', L2: '#ef4444', N: '#38bdf8', PE: '#4ade80' };

        // Connected cables
        Object.entries(bench.wireLinks).forEach(([srcId, dstId]) => {
          const sN = srcNodes.find((n) => n.id === srcId);
          const dN = dstNodes.find((n) => n.id === dstId);
          if (sN && dN) {
            ctx.strokeStyle = wireCols[srcId] || '#ffb74d';
            ctx.lineWidth = 5;
            ctx.beginPath();
            ctx.moveTo(sN.x, sN.y);
            ctx.bezierCurveTo(sN.x + 110, sN.y, dN.x - 110, dN.y, dN.x, dN.y);
            ctx.stroke();
          }
        });

        // Live drag cable
        if (bench.activeWireSrc) {
          const sN = srcNodes.find((n) => n.id === bench.activeWireSrc);
          if (sN) {
            ctx.strokeStyle = wireCols[bench.activeWireSrc] || '#ffb74d';
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.moveTo(sN.x, sN.y);
            ctx.lineTo(bench.pointer.x, bench.pointer.y);
            ctx.stroke();
          }
        }

        srcNodes.forEach((n) => {
          const linked = bench.wireLinks[n.id] === n.id;
          ctx.fillStyle = linked ? '#16291e' : '#1b1f24';
          ctx.strokeStyle = wireCols[n.id];
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(n.x, n.y, 18, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = wireCols[n.id];
          ctx.font = 'bold 11px monospace';
          ctx.textAlign = 'center';
          ctx.fillText(n.id, n.x, n.y + 4);
        });
        dstNodes.forEach((n) => {
          const used = Object.values(bench.wireLinks).includes(n.id);
          ctx.fillStyle = used ? '#16291e' : '#1b1f24';
          ctx.strokeStyle = used ? '#4ade80' : '#c5a676';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(n.x, n.y, 18, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = used ? '#4ade80' : '#e8c996';
          ctx.font = 'bold 11px monospace';
          ctx.textAlign = 'center';
          ctx.fillText(n.id, n.x, n.y + 4);
        });
      } else if (faultId === 'overheat') {
        const pasteDone = bench.pasteDots.every(Boolean);
        setHint(
          pasteDone
            ? 'Возьмите отвёртку слева снизу и проведите по винтам строго по диагонали: A → D → B → C!'
            : 'Возьмите шприц с термопастой слева сверху и проведите им по всем 4 точкам на кристалле.'
        );

        // Plate + CPU die
        ctx.fillStyle = '#15191e';
        ctx.strokeStyle = '#594329';
        ctx.fillRect(240, 95, 260, 240);
        ctx.strokeRect(240, 95, 260, 240);
        ctx.fillStyle = '#252c35';
        ctx.fillRect(310, 155, 120, 120);

        pasteSpots.forEach((sp, idx) => {
          ctx.fillStyle = bench.pasteDots[idx] ? '#cbd5e1' : 'rgba(255,183,77,0.22)';
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, bench.pasteDots[idx] ? 13 : 9, 0, Math.PI * 2);
          ctx.fill();
        });

        screwCorners.forEach((sc) => {
          const done = bench.screwOrder.includes(sc.id);
          ctx.fillStyle = done ? '#163020' : '#334155';
          ctx.strokeStyle = done ? '#4ade80' : '#ffb74d';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(sc.x, sc.y, 17, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = done ? '#4ade80' : '#ffb74d';
          ctx.font = 'bold 11px monospace';
          ctx.textAlign = 'center';
          ctx.fillText(sc.id, sc.x, sc.y + 4);
        });

        // Syringe & driver
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(bench.syringePos.x - 14, bench.syringePos.y - 6, 28, 12);
        ctx.fillStyle = '#e2e8f0';
        ctx.font = '9px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('ТЕРМОПАСТА', bench.syringePos.x, bench.syringePos.y + 22);

        drawToolIcon(ctx, 'breaker_key', bench.driverPos.x, bench.driverPos.y, 1.15, -0.2);
        ctx.fillStyle = '#c5a676';
        ctx.fillText('ОТВЁРТКА', bench.driverPos.x, bench.driverPos.y + 26);
      } else if (faultId === 'desync') {
        setHint('Крутите подстроечный резистор слева вверх/вниз, чтобы совместить жёлтую волну с зелёной (рассогласование ≤ 3%).');
        drawGaugeDial(ctx, trimKnob.x, trimKnob.y, trimKnob.r, bench.oscVal / 100, 'ПОДСТРОЕЧНИК', `${bench.oscVal}%`, [
          { from: Math.max(0, (bench.oscTarget - 3) / 100), to: Math.min(1, (bench.oscTarget + 3) / 100), color: '#4ade80' }
        ]);

        // Live CRT scope
        const sx = 245, sy = 75, sw = 435, sh = 245;
        ctx.fillStyle = '#050b08';
        ctx.strokeStyle = '#3c5241';
        ctx.fillRect(sx, sy, sw, sh);
        ctx.strokeRect(sx, sy, sw, sh);

        const diff = Math.abs(bench.oscVal - bench.oscTarget);
        const synced = diff <= 3;

        ctx.strokeStyle = '#4ade80';
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let x = 0; x <= sw; x += 3) {
          const y = sy + sh / 2 - Math.sin((x / sw) * Math.PI * 6) * (sh * 0.34);
          if (x === 0) ctx.moveTo(sx + x, y);
          else ctx.lineTo(sx + x, y);
        }
        ctx.stroke();

        const shift = ((bench.oscVal - bench.oscTarget) / 100) * Math.PI * 3.5;
        ctx.strokeStyle = synced ? '#4ade80' : '#ffb74d';
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let x = 0; x <= sw; x += 3) {
          const y = sy + sh / 2 - Math.sin((x / sw) * Math.PI * 6 + shift) * (sh * 0.34);
          if (x === 0) ctx.moveTo(sx + x, y);
          else ctx.lineTo(sx + x, y);
        }
        ctx.stroke();

        ctx.fillStyle = synced ? '#4ade80' : '#ffb74d';
        ctx.font = '11px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(
          synced ? `СИНХРОННО (${diff}%) — ЗАХВАТ ${Math.round(bench.oscLockHold * 100)}%` : `РАССОГЛАСОВАНИЕ: ${diff}% (НУЖНО ≤ 3%)`,
          sx + sw / 2,
          sy + sh + 22
        );
      } else if (faultId === 'relay_wear') {
        setHint('Перетащите 3 верхние контактные пластины вверх/вниз в зелёные допуски зазора одновременно.');
        gapTargets.forEach((t, i) => {
          const val = bench.relayGaps[i];
          const ok = val >= t.min && val <= t.max;
          // Track
          ctx.fillStyle = '#0f1318';
          ctx.strokeStyle = '#4a3a26';
          ctx.fillRect(t.x - 24, 130, 48, 180);
          ctx.strokeRect(t.x - 24, 130, 48, 180);
          // Green target zone
          const yTop = 310 - (t.max / 100) * 180;
          const yBot = 310 - (t.min / 100) * 180;
          ctx.fillStyle = 'rgba(74, 222, 128, 0.25)';
          ctx.fillRect(t.x - 24, yTop, 48, yBot - yTop);
          // Leaf spring handle
          const ky = 310 - (val / 100) * 180;
          ctx.fillStyle = ok ? '#4ade80' : '#ffb74d';
          ctx.fillRect(t.x - 32, ky - 8, 64, 16);
          ctx.fillStyle = '#c5a676';
          ctx.font = '10px monospace';
          ctx.textAlign = 'center';
          ctx.fillText(`ГРУППА ${t.label}: ${val}%`, t.x, 336);
        });
      } else if (faultId === 'mast_misaligned') {
        setHint('Перетягивайте нижние натяжители трёх секций мачты влево/вправо, пока все пузырьки уровня не попадут в зелёный центр (≤ 10°).');
        for (let i = 0; i < 3; i++) {
          const cx = 170 + i * 190;
          const deg = bench.mastLevels[i];
          const ok = Math.abs(deg) <= 10;

          // Mast silhouette
          ctx.save();
          ctx.translate(cx, 220);
          ctx.rotate((deg * Math.PI) / 180);
          ctx.strokeStyle = ok ? '#4ade80' : '#ffb74d';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(0, -110);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(-22, -85);
          ctx.lineTo(22, -85);
          ctx.stroke();
          ctx.restore();

          // Bubble level track
          ctx.fillStyle = '#0f1318';
          ctx.strokeStyle = '#594329';
          ctx.fillRect(cx - 65, 282, 130, 26);
          ctx.strokeRect(cx - 65, 282, 130, 26);
          ctx.fillStyle = 'rgba(74, 222, 128, 0.25)';
          ctx.fillRect(cx - 16, 282, 32, 26);

          const hx = cx + (deg / 40) * 60;
          ctx.fillStyle = ok ? '#4ade80' : '#ffb74d';
          ctx.beginPath();
          ctx.arc(hx, 295, 11, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = ok ? '#4ade80' : '#c5a676';
          ctx.font = '10px monospace';
          ctx.textAlign = 'center';
          ctx.fillText(`А${i + 1}: ${deg}°`, cx, 330);
        }
      }
    } else if (bench.step === 4) {
      setHint(
        bench.completed
          ? 'Узел успешно прошёл испытания под нагрузкой! Нажмите кнопку завершения ниже.'
          : 'Зажмите и удерживайте силовой рубильник испытания слева, пока шкала прогона не дойдёт до 100%.'
      );

      // Interactive hold switch
      ctx.fillStyle = '#111519';
      ctx.strokeStyle = bench.completed ? '#4ade80' : bench.testLeverDown ? '#ffb74d' : '#594329';
      ctx.lineWidth = 2;
      ctx.fillRect(120, 110, 175, 210);
      ctx.strokeRect(120, 110, 175, 210);

      const ly = bench.completed || bench.testLeverDown ? 265 : 155;
      ctx.strokeStyle = '#9ca3af';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(207, 215);
      ctx.lineTo(207, ly);
      ctx.stroke();
      ctx.fillStyle = bench.completed ? '#4ade80' : bench.testLeverDown ? '#ffb74d' : '#ff6b35';
      ctx.fillRect(160, ly - 14, 94, 28);
      ctx.fillStyle = '#07090b';
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(bench.completed ? 'ИСПЫТАН' : 'УДЕРЖИВАТЬ', 207, ly + 4);

      drawGaugeDial(ctx, 455, 165, 62, bench.testLeverDown || bench.completed ? 0.42 : 0.04, 'ТОК УТЕЧКИ', bench.testLeverDown || bench.completed ? '0.02 мА' : '0.00 мА', [
        { from: 0, to: 0.65, color: '#4ade80' },
        { from: 0.78, to: 1, color: '#ff4d4d' }
      ]);

      // Progress bar
      ctx.fillStyle = '#0a0d10';
      ctx.strokeStyle = '#594329';
      ctx.fillRect(340, 275, 270, 28);
      ctx.strokeRect(340, 275, 270, 28);
      ctx.fillStyle = bench.completed ? '#4ade80' : '#ffb74d';
      ctx.fillRect(342, 277, (266 * bench.testProgress) / 100, 24);
      ctx.fillStyle = '#c5a676';
      ctx.font = '11px monospace';
      ctx.fillText(`ПРОГОН ПОД НАГРУЗКОЙ: ${Math.round(bench.testProgress)}%`, 475, 324);
    }

    updateAndDrawParticles(ctx, bench.particles);
    rafId = requestAnimationFrame(frame);
  };

  syncHeaderUi();
  rafId = requestAnimationFrame(frame);
}
