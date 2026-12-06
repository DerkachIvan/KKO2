import { store } from '../../core/state.js';
import { bus } from '../../core/eventBus.js';
import { audio } from '../../core/audio.js';
import { TRIANGULATION_TARGETS } from '../../data/loreData.js';
import {
  activeRadarConnection,
  calculateTriangulation,
  stationIsAvailable,
  TRIANGULATION_CENTER,
  triangulationOrigins
} from '../../systems/kkoLogic.js';
import { drawGrid } from '../canvasUtils.js';

function rayEnd(origin, angle, width, height) {
  const rad = (angle * Math.PI) / 180;
  const dx = Math.sin(rad);
  const dy = -Math.cos(rad);
  const distances = [];
  if (dx > 0) distances.push((width - 8 - origin.x) / dx);
  else if (dx < 0) distances.push((8 - origin.x) / dx);
  if (dy > 0) distances.push((height - 8 - origin.y) / dy);
  else if (dy < 0) distances.push((8 - origin.y) / dy);
  const d = Math.min(...distances.filter((v) => v >= 0));
  return { x: origin.x + dx * d, y: origin.y + dy * d };
}

export function renderTriangulatorTerminal(container) {
  const s = store.get();
  const conn = activeRadarConnection(s);

  if (!conn) {
    container.innerHTML = `<div class="notice warning">НЕТ ПОДКЛЮЧЁННОЙ ПОДСТАНЦИИ // УСТАНОВИТЕ СВЯЗЬ В КОНТРОЛЬНОЙ СХЕМЕ.</div>`;
    return;
  }

  const station = conn.station;
  const canUse = stationIsAvailable(s, station) && !!s.stationDecoded[station.id];

  container.innerHTML = `
    <div class="sync-layout">
      <div class="panel">
        <div class="eyebrow">КАРТА ЛУЧЕЙ // СЕВЕР 000°</div>
        <canvas id="termTriangCanvas" width="760" height="420"></canvas>
        <div id="termTriangCoord" class="notice tiny" style="margin-top:10px">КООРДИНАТЫ НЕ ОПРЕДЕЛЕНЫ</div>
      </div>
      <div class="panel">
        <div class="eyebrow">РУЧНОЙ ПЕРЕНОС УГЛОВ // ${station.name}</div>
        <h3>Азимуты трёх маяков</h3>
        <div id="termTriangControls"></div>
        <div class="actions">
          <button type="button" id="termTriangSolve" disabled>[ СВЕСТИ ЛУЧИ ]</button>
        </div>
        <div id="termTriangStatus" class="notice tiny" style="margin-top:10px"></div>
      </div>
    </div>
  `;

  const canvas = container.querySelector('#termTriangCanvas');
  const controlsHost = container.querySelector('#termTriangControls');
  const solveBtn = container.querySelector('#termTriangSolve');
  const statusEl = container.querySelector('#termTriangStatus');
  const coordEl = container.querySelector('#termTriangCoord');

  const draw = () => {
    const c = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    drawGrid(c, w, h, 40);
    const sol = calculateTriangulation(s, station);
    const origins = sol.origins || triangulationOrigins(station);
    const angles = sol.angles;
    const drawAngles = sol.effectiveAngles || angles;
    const col = sol.converged ? '#4ade80' : '#ff6b2b';

    c.fillStyle = '#8a765d';
    c.font = '11px monospace';
    c.fillText(`СХЕМА // ${station.name}`, 14, 20);
    c.fillStyle = sol.antennaOk ? '#4ade80' : '#ffb74d';
    c.fillText(`КОНТУР МАЧТ: ${sol.antennaAlignment}% (ДРЕЙФ ±${sol.angularError}°)`, 14, 36);

    origins.forEach((origin, idx) => {
      const ang = drawAngles[idx];
      if (Number.isFinite(ang)) {
        const end = rayEnd(origin, ang, w, h);
        c.strokeStyle = col;
        c.lineWidth = 1.5;
        c.beginPath();
        c.moveTo(origin.x, origin.y);
        c.lineTo(end.x, end.y);
        c.stroke();
      }
    });

    if (sol.intersections) {
      sol.intersections.forEach((pt) => {
        c.fillStyle = sol.converged ? '#4ade80' : '#f87171';
        c.beginPath();
        c.arc(pt.x, pt.y, 3, 0, Math.PI * 2);
        c.fill();
      });
    }

    origins.forEach((origin, idx) => {
      c.fillStyle = '#ffb74d';
      c.beginPath();
      c.arc(origin.x, origin.y, 7, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#e9c88f';
      c.font = '11px monospace';
      c.fillText(origin.beacon.id, origin.x + 11, origin.y - 6);
      c.fillStyle = '#8a765d';
      c.font = '10px monospace';
      c.fillText(Number.isInteger(angles[idx]) ? `${String(angles[idx]).padStart(3, '0')}°` : '---', origin.x + 11, origin.y + 8);
    });

    if (sol.converged || s.triangulatorSolved[station.id]) {
      const pt = sol.point || TRIANGULATION_CENTER;
      c.strokeStyle = '#4ade80';
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(pt.x - 10, pt.y);
      c.lineTo(pt.x + 10, pt.y);
      c.moveTo(pt.x, pt.y - 10);
      c.lineTo(pt.x, pt.y + 10);
      c.stroke();
    }
  };

  const refreshStatus = () => {
    const sol = calculateTriangulation(s, station);
    const solved = !!s.triangulatorSolved[station.id];
    solveBtn.disabled = !canUse || solved || !sol.ready;
    if (solved) {
      const t = TRIANGULATION_TARGETS[station.id];
      statusEl.className = 'notice good tiny';
      statusEl.textContent = '[ ТРИАНГУЛЯЦИЯ ЗАВЕРШЕНА ]';
      coordEl.className = 'notice good tiny';
      coordEl.textContent = `[ КООРДИНАТА ] ${t.label} // ${t.lat} / ${t.lon} — ЗАПИШИТЕ В РГП-7`;
    } else if (!canUse) {
      statusEl.className = 'notice warning tiny';
      statusEl.textContent = 'СНАЧАЛА СВЕДИТЕ ПЕЛЕНГ ЭТОЙ СТАНЦИИ В ПЕЛЕНГАТОРЕ';
    } else if (sol.antennaFaulted) {
      statusEl.className = 'notice warning tiny';
      statusEl.textContent = 'АВАРИЯ АНТЕННЫХ МАЧТ // УСТРАНИТЕ НЕИСПРАВНОСТЬ НА АНТЕННОМ ПОЛЕ (ТЕРРИТОРИЯ)';
    } else if (!sol.antennaOk) {
      statusEl.className = 'notice warning tiny';
      statusEl.textContent = `МАЧТЫ РАССТРОЕНЫ (${sol.antennaAlignment}% < 80%, ДРЕЙФ ЛУЧЕЙ ±${sol.angularError}°) // ОТЪЮСТИРУЙТЕ МАЧТЫ НА АНТЕННОМ ПОЛЕ`;
    } else if (sol.ready && sol.converged) {
      statusEl.className = 'notice good tiny';
      statusEl.textContent = 'ЛУЧИ СОШЛИСЬ // НАЖМИТЕ «СВЕСТИ ЛУЧИ»';
    } else {
      statusEl.className = 'notice tiny';
      statusEl.textContent = sol.ready ? 'ЛУЧИ НЕ СХОДЯТСЯ В РАСЧЁТНОМ СЕКТОРЕ' : 'ВВЕДИТЕ ТРИ АЗИМУТА МАЯКОВ ИЗ ПЕЛЕНГАТОРА';
    }
    draw();
  };

  const angles = s.triangulatorAngles[station.id] || (s.triangulatorAngles[station.id] = {});
  station.beacons.forEach((b) => {
    const label = document.createElement('label');
    label.className = 'tiny muted';
    label.style.display = 'block';
    label.style.marginTop = '8px';
    label.textContent = `${b.id} // АЗИМУТНЫЙ ОРИЕНТИР, °`;
    const input = document.createElement('input');
    input.type = 'number';
    input.min = '0';
    input.max = '359';
    input.value = angles[b.id] === undefined ? '' : String(angles[b.id]);
    input.disabled = !canUse || !!s.triangulatorSolved[station.id];
    input.oninput = () => {
      if (input.value === '') delete angles[b.id];
      else angles[b.id] = Number(input.value);
      store.save();
      refreshStatus();
    };
    label.appendChild(input);
    controlsHost.appendChild(label);
  });

  solveBtn.onclick = () => {
    const sol = calculateTriangulation(s, station);
    if (!sol.ready || !sol.converged) {
      statusEl.className = 'notice warning tiny';
      statusEl.textContent = 'ЛУЧИ НЕ СХОДЯТСЯ // ПРОВЕРЬТЕ УГЛЫ';
      return;
    }
    s.triangulatorSolved[station.id] = true;
    const t = TRIANGULATION_TARGETS[station.id];
    store.addLog(`ТРИАНГУЛЯЦИЯ // ОТКРЫТА КООРДИНАТА: ${t.label} (${t.lat} / ${t.lon})`);
    audio.tone(920, 0.16);
    store.save();
    refreshStatus();
    bus.emit('ui:refresh');
  };

  refreshStatus();
}
