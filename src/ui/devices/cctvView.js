import { store } from '../../core/state.js';
import { bus } from '../../core/eventBus.js';
import { audio } from '../../core/audio.js';
import { evaluateDailyTasks, formatTime, isNight } from '../../systems/timeSystem.js';
import { drawGrid } from '../canvasUtils.js';

const CAM_LIST = [
  { id: 'cam_gate', label: 'КАМ-01 // ВОРОТА И ОПОРА ЛЭП-110' },
  { id: 'cam_masts', label: 'КАМ-02 // АНТЕННОЕ ПОЛЕ (МАЧТЫ)' },
  { id: 'cam_bridge', label: 'КАМ-03 // НАПРАВЛЕНИЕ СТАРОГО МОСТА' },
  { id: 'cam_corridor', label: 'КАМ-04 // ВНУТРЕННИЙ КОРИДОР БАЗЫ' },
  { id: 'cam_server', label: 'КАМ-05 // СЕРВЕРНЫЙ ОТСЕК' }
];

export function renderCctvTerminal(container) {
  const s = store.get();
  s.dailyShift.checkedCamerasToday = true;
  evaluateDailyTasks();

  container.innerHTML = `
    <div class="split">
      <div class="panel">
        <div class="eyebrow">ПОСТ ВИДЕОНАБЛЮДЕНИЯ // ПЕРИМЕТР</div>
        <h3 id="cctvTitle">${CAM_LIST.find((c) => c.id === s.cameras.selectedCam)?.label || CAM_LIST[0].label}</h3>
        <canvas id="cctvFeed" width="720" height="360"></canvas>
        <div class="actions">
          <button type="button" id="cctvIrBtn">[ ИК-ПОДСВЕТКА: ${s.cameras.nightVision ? 'ВКЛ' : 'ВЫКЛ'} ]</button>
          <button type="button" id="cctvSnapBtn">[ ЗАФИКСИРОВАТЬ КАДР В ЖУРНАЛ ]</button>
        </div>
      </div>

      <div class="panel">
        <div class="eyebrow">ПЕРЕКЛЮЧЕНИЕ КАНАЛОВ</div>
        <h3>Камеры наблюдения</h3>
        <div style="display:grid;gap:6px">
          ${CAM_LIST.map((cam) => `
            <button type="button" class="cam-sel ${s.cameras.selectedCam === cam.id ? 'active-cam' : ''}" data-cam="${cam.id}" style="text-align:left">
              ${cam.label}
            </button>
          `).join('')}
        </div>
        <div class="line"></div>
        <div class="eyebrow">ЖУРНАЛ КАДРОВ И АНОМАЛИЙ</div>
        <div id="cctvSightings" class="mono-box tiny" style="margin-top:6px">
          ${s.cameras.sightings.length ? s.cameras.sightings.map((sg) => `Д${sg.day} · ${sg.camId.toUpperCase()}: ${sg.label}`).join('\n') : 'Посторонних силуэтов не зафиксировано.'}
        </div>
      </div>
    </div>
  `;

  const feedCanvas = container.querySelector('#cctvFeed');
  const titleEl = container.querySelector('#cctvTitle');

  const drawFeed = () => {
    const c = feedCanvas.getContext('2d');
    const w = feedCanvas.width;
    const h = feedCanvas.height;
    const camId = s.cameras.selectedCam;
    const night = isNight(s.timeMinutes);
    const ir = s.cameras.nightVision;

    c.fillStyle = night ? (ir ? '#041008' : '#020203') : '#0b0c0d';
    c.fillRect(0, 0, w, h);
    drawGrid(c, w, h, 48);

    const strokeCol = ir && night ? '#4ade80' : '#c6a674';
    c.strokeStyle = strokeCol;
    c.lineWidth = 1.6;

    if (camId === 'cam_gate') {
      // Fence & cut LЭП pole
      c.beginPath();
      c.moveTo(40, 270); c.lineTo(680, 270);
      c.moveTo(180, 270); c.lineTo(180, 120); c.lineTo(260, 120); c.lineTo(260, 270);
      c.moveTo(520, 270); c.lineTo(520, 60); c.moveTo(480, 100); c.lineTo(560, 100);
      c.stroke();
      // Cut hanging wire
      c.strokeStyle = '#ff6b2b';
      c.beginPath();
      c.moveTo(560, 100);
      c.quadraticCurveTo(585, 165, 575, 210);
      c.stroke();

      // Night anomaly 2700K glow
      if (night || s.cameras.sightings?.length || s.clearanceLevel >= 1) {
        c.fillStyle = 'rgba(255,183,77,0.35)';
        c.beginPath();
        c.arc(520, 238, 22, 0, Math.PI * 2);
        c.fill();
      }
    } else if (camId === 'cam_masts') {
      const broken = s.equipment.antenna_array.faults.length > 0;
      [170, 360, 550].forEach((mx, i) => {
        const tilt = broken && i === 1 ? 18 : 0;
        c.beginPath();
        c.moveTo(mx, 290);
        c.lineTo(mx + tilt, 75);
        c.moveTo(mx - 24 + tilt, 105);
        c.lineTo(mx + 24 + tilt, 105);
        c.stroke();
      });
      if (broken) {
        c.fillStyle = '#f87171';
        c.font = '12px monospace';
        c.fillText('ВНИМАНИЕ: МАЧТА А2 СМЕЩЕНА', 235, 325);
      }
    } else if (camId === 'cam_bridge') {
      c.beginPath();
      c.moveTo(40, 250);
      c.lineTo(680, 220);
      c.moveTo(220, 240); c.lineTo(220, 310);
      c.moveTo(460, 230); c.lineTo(460, 310);
      c.stroke();
      if (night && s.clearanceLevel >= 1) {
        c.fillStyle = '#ffb74d';
        c.beginPath();
        c.arc(340, 215, 5, 0, Math.PI * 2);
        c.fill();
      }
    } else if (camId === 'cam_corridor') {
      c.strokeRect(120, 60, 480, 240);
      c.beginPath();
      c.moveTo(120, 60); c.lineTo(240, 110);
      c.moveTo(600, 60); c.lineTo(480, 110);
      c.moveTo(120, 300); c.lineTo(240, 250);
      c.moveTo(600, 300); c.lineTo(480, 250);
      c.stroke();
      c.strokeRect(240, 110, 240, 140);
      if (s.anomalies.phantomLightRoom === 'workshop') {
        c.fillStyle = 'rgba(255,183,77,.28)';
        c.fillRect(245, 115, 70, 130);
      }
    } else if (camId === 'cam_server') {
      const hot = s.equipment.server_rack.temp >= 75;
      c.strokeRect(180, 70, 140, 220);
      c.strokeRect(380, 70, 140, 220);
      for (let y = 90; y < 270; y += 26) {
        c.fillStyle = hot ? '#f87171' : '#4ade80';
        c.fillRect(195, y, 10, 6);
        c.fillRect(395, y, 10, 6);
      }
    }

    // Noise specks
    c.fillStyle = 'rgba(255,255,255,0.08)';
    for (let i = 0; i < 65; i++) {
      c.fillRect(Math.random() * w, Math.random() * h, 2, 1);
    }

    // Timestamp HUD
    c.fillStyle = strokeCol;
    c.font = '12px monospace';
    c.fillText(`${camId.toUpperCase()} // ДЕНЬ ${s.day} ${formatTime(s.timeMinutes)} // ${night ? 'НОЧЬ' : 'ДЕНЬ'}`, 16, 26);
  };

  container.querySelectorAll('.cam-sel').forEach((btn) => {
    btn.onclick = () => {
      s.cameras.selectedCam = btn.dataset.cam;
      titleEl.textContent = CAM_LIST.find((c) => c.id === s.cameras.selectedCam)?.label || '';
      audio.relayClick();
      store.save();
      renderCctvTerminal(container);
    };
  });

  container.querySelector('#cctvIrBtn').onclick = () => {
    s.cameras.nightVision = !s.cameras.nightVision;
    audio.relayClick();
    renderCctvTerminal(container);
  };

  container.querySelector('#cctvSnapBtn').onclick = () => {
    const camId = s.cameras.selectedCam;
    const night = isNight(s.timeMinutes);
    const label = night
      ? 'Ночной кадр сохранён (обнаружен слабый тёплый отсвет 2700 K)'
      : 'Штатный дневной кадр периметра зафиксирован';
    s.cameras.sightings.unshift({ camId, day: s.day, label });
    if (s.cameras.sightings.length > 8) s.cameras.sightings.length = 8;
    s.dailyShift.snappedCctvToday = true;
    store.addLog(`ВИДЕОНАБЛЮДЕНИЕ // СНИМОК С ${camId.toUpperCase()} (+25 КР. ПРЕМИИ К СМЕНЕ)`);
    audio.tone(760, 0.1);
    store.save();
    bus.emit('ui:refresh');
    renderCctvTerminal(container);
  };

  drawFeed();
}
