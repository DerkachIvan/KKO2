import { store } from '../../core/state.js';
import { bus } from '../../core/eventBus.js';
import { audio } from '../../core/audio.js';
import {
  STATION_PROTOCOL_DEFS,
  STATION_SURVEY_SPECS
} from '../../data/loreData.js';
import {
  activeRadarConnection,
  profileKeyForPoint,
  recalculateClearance,
  selectedPoint,
  stationCaptureCount,
  stationCaptures,
  stationForPoint,
  stationIsAvailable
} from '../../systems/kkoLogic.js';
import { evaluateDailyTasks } from '../../systems/timeSystem.js';
import { drawFrequencyWave, drawGrid } from '../canvasUtils.js';

function stationRoseModel(s) {
  const id = s.activeStationId;
  const pointId = s.activeStationPointId;
  if (!id || !pointId || s.stationConnections[id] !== pointId) return null;
  if (id === 'ps12') {
    return {
      id,
      name: 'ПС-12 // СОСНОВЫЙ ТУПИК',
      nodes: [
        { x: -150, y: 0, id: 'ПС-12', label: 'СОСНОВЫЙ ТУПИК', kind: 'station' },
        { x: -15, y: -115, id: 'EXP-01', label: 'КЛЕММА В-2', kind: 'beacon' },
        { x: 95, y: 0, id: 'BUS-12', label: 'ОТВЕТ ШИНЫ', kind: 'beacon' },
        { x: -15, y: 115, id: 'RETURN-12', label: 'ВОЗВРАТНЫЙ ИМПУЛЬС', kind: 'beacon' },
        { x: 215, y: 125, id: 'ПС-08', label: 'СТАРАЯ ПЕРЕПРАВА', kind: 'outbound' }
      ],
      links: [[0, 1], [0, 2], [0, 3], [2, 4]]
    };
  }
  if (id === 'ps08') {
    return {
      id,
      name: 'ПС-08 // СТАРАЯ ПЕРЕПРАВА',
      nodes: [
        { x: -220, y: -125, id: 'ПС-12', label: 'ВХОДЯЩАЯ ЛИНИЯ', kind: 'upstream' },
        { x: -60, y: 0, id: 'ПС-08', label: 'СТАРАЯ ПЕРЕПРАВА', kind: 'station' },
        { x: 105, y: -125, id: 'ANOM-04', label: 'МОСТОВОЙ РЕПЕР', kind: 'beacon' },
        { x: 125, y: 0, id: 'BRIDGE-08', label: 'ОТРАЖЕНИЕ ОПОРЫ', kind: 'beacon' },
        { x: 105, y: 125, id: 'ECHO-08', label: 'ЗАПАЗДЫВАЮЩЕЕ ЭХО', kind: 'beacon' },
        { x: 235, y: 125, id: 'ПС-03', label: 'СЛЕПОЙ СТВОР', kind: 'outbound' }
      ],
      links: [[0, 1], [1, 2], [1, 3], [1, 4], [4, 5]]
    };
  }
  if (id === 'ps03') {
    return {
      id,
      name: 'ПС-03 // СЛЕПОЙ СТВОР',
      nodes: [
        { x: -220, y: -125, id: 'ПС-08', label: 'ВХОДЯЩАЯ ЛИНИЯ', kind: 'upstream' },
        { x: -60, y: 0, id: 'ПС-03', label: 'СЛЕПОЙ СТВОР', kind: 'station' },
        { x: 105, y: -125, id: 'UAV-STOP', label: 'ВОЗВРАТ БОРТА', kind: 'beacon' },
        { x: 125, y: 0, id: 'NULL-03', label: 'НУЛЕВОЙ ОТКЛИК', kind: 'beacon' },
        { x: 105, y: 125, id: 'DRIFT-03', label: 'СНОС КООРДИНАТ', kind: 'beacon' },
        {
          x: 245,
          y: 125,
          id: s.radarSolved ? 'ПОДСТАНЦИЯ №0' : 'ЦЕЛЬ ПО ПЕЛЕНГУ',
          label: s.radarSolved ? 'ЯДРО ПОДТВЕРЖДЕНО' : 'КООРДИНАТЫ НЕ СВЕДЕНЫ',
          kind: 'target'
        }
      ],
      links: [[0, 1], [1, 2], [1, 3], [1, 4], [4, 5]]
    };
  }
  return null;
}

export function renderManifestTerminal(container) {
  const s = store.get();

  container.innerHTML = `
    <div class="split">
      <div class="panel">
        <div class="eyebrow">РАБОЧИЙ ИНСТРУМЕНТ // СВЕРКА СХЕМ</div>
        <h3>Подключение к подстанции</h3>
        <canvas id="termRoseCanvas" class="mapcanvas" width="900" height="440"></canvas>
        <div id="termStationPanel" style="margin-top:12px"></div>
      </div>
      <div class="panel">
        <div class="eyebrow">РГП-7 // ПАРАМЕТРЫ ПОДКЛЮЧЕНИЯ</div>
        <h3>Выбор точки и несущей</h3>
        <canvas id="termRefWave" width="600" height="170"></canvas>
        <div class="coordinate-inputs" style="margin-top:10px">
          <label>ТОЧКА ИЗ КАРТОТЕКИ РГП-7
            <select id="termManifestPoint"></select>
          </label>
          <label style="display:block;margin-top:10px">ОПОРНАЯ ЧАСТОТА (48.00 – 52.00 Гц)
            <input id="termManifestFreq" type="range" min="48" max="52" step="0.01" value="49.20">
            <output id="termFreqOut" class="tiny" style="display:block;text-align:right;color:var(--amber)">49.20 Гц</output>
          </label>
        </div>
        <div class="actions">
          <button type="button" id="termVerifyBtn">[ УСТАНОВИТЬ СВЯЗЬ ]</button>
        </div>
        <div id="termManifestStatus" class="notice tiny" style="margin-top:10px">
          ВЫБЕРИТЕ ТОЧКУ ИЗ РГП-7 И ВЫСТАВИТЕ ЕЁ ОПОРНУЮ ЧАСТОТУ (ЗАМЕРЯЕТСЯ В Ч3-54)
        </div>
      </div>
    </div>
  `;

  const roseCanvas = container.querySelector('#termRoseCanvas');
  const waveCanvas = container.querySelector('#termRefWave');
  const selectEl = container.querySelector('#termManifestPoint');
  const freqEl = container.querySelector('#termManifestFreq');
  const freqOut = container.querySelector('#termFreqOut');
  const statusEl = container.querySelector('#termManifestStatus');
  const stationHost = container.querySelector('#termStationPanel');

  const populateSelector = () => {
    selectEl.innerHTML = '';
    const opt0 = document.createElement('option');
    opt0.value = '';
    opt0.textContent = s.registeredPoints.length ? '-- ВЫБЕРИТЕ ТОЧКУ --' : '-- НЕТ ТОЧЕК В РГП-7 --';
    selectEl.appendChild(opt0);
    s.registeredPoints.forEach((pt) => {
      const opt = document.createElement('option');
      opt.value = pt.id;
      opt.textContent = `${pt.label} // ${pt.lat} / ${pt.lon}`;
      selectEl.appendChild(opt);
    });
    selectEl.value = s.pointSelections.manifest || '';
  };

  const drawRose = () => {
    const c = roseCanvas.getContext('2d');
    const w = 900;
    const h = 440;
    drawGrid(c, w, h, 45);
    c.save();
    c.translate(w / 2, h / 2);
    c.strokeStyle = 'rgba(255,183,77,.18)';
    for (const r of [62, 120, 180]) {
      c.beginPath();
      c.arc(0, 0, r, 0, Math.PI * 2);
      c.stroke();
    }
    const model = stationRoseModel(s);
    if (!model) {
      c.restore();
      c.fillStyle = '#8a765d';
      c.font = '12px monospace';
      c.fillText('НЕТ СХЕМЫ // ВЫБЕРИТЕ ТОЧКУ ИЗ РГП-7 И УСТАНОВИТЕ СВЯЗЬ НА ЧАСТОТЕ УЗЛА', 110, 225);
      return;
    }
    const scanned = model.id === 'ps12' ? s.beacons : (s.stationScans[model.id] || []);
    c.strokeStyle = '#ff6b2b';
    c.setLineDash([5, 6]);
    model.links.forEach(([a, b]) => {
      c.beginPath();
      c.moveTo(model.nodes[a].x, model.nodes[a].y);
      c.lineTo(model.nodes[b].x, model.nodes[b].y);
      c.stroke();
    });
    c.setLineDash([]);
    model.nodes.forEach((n) => {
      const captured = n.kind === 'beacon' && scanned.includes(n.id);
      const col = n.kind === 'station' ? '#4ade80' : captured ? '#4ade80' : n.kind === 'upstream' ? '#8a765d' : n.kind === 'target' ? '#f87171' : '#ffb74d';
      c.fillStyle = col;
      c.shadowColor = col;
      c.shadowBlur = 12;
      c.beginPath();
      c.arc(n.x, n.y, n.kind === 'station' ? 8 : 6, 0, Math.PI * 2);
      c.fill();
      c.shadowBlur = 0;
      c.fillStyle = '#e9c88f';
      c.font = '12px monospace';
      c.fillText(n.id, n.x + 11, n.y - 5);
      c.fillStyle = '#8a765d';
      c.font = '10px monospace';
      c.fillText(n.label, n.x + 11, n.y + 10);
    });
    c.restore();
    c.fillStyle = '#8a765d';
    c.font = '11px monospace';
    c.fillText(`СХЕМА // ${model.name}`, 14, 22);
  };

  const drawWave = () => {
    const f = Number(freqEl.value) || 50;
    freqOut.textContent = `${f.toFixed(2)} Гц`;
    drawFrequencyWave(waveCanvas, `РГП-7 // НЕСУЩАЯ ${f.toFixed(2)} Гц`, (5 * f) / 50, '#ffb74d', 0);
  };

  const renderStationWork = () => {
    const conn = activeRadarConnection(s);
    if (!conn) {
      stationHost.innerHTML = '<div class="mono-box tiny">ПОДКЛЮЧЕНИЕ К ПОДСТАНЦИИ НЕ УСТАНОВЛЕНО.</div>';
      return;
    }
    const station = conn.station;
    const def = STATION_PROTOCOL_DEFS[station.id];
    const spec = STATION_SURVEY_SPECS[station.id];
    const survey = s.stationSurvey[station.id];
    const decoded = !!s.stationDecoded[station.id];
    const clueRead = s.archiveRead.includes(def.clue);
    const repaired = !!s.stationRepairSolved[station.id];
    const triangulated = !!s.triangulatorSolved[station.id];
    const solved = !!s.stationSolved[station.id];

    let html = `
      <div class="mono-box tiny">СВЯЗЬ УСТАНОВЛЕНА // ${station.name} (${conn.point.lat} / ${conn.point.lon})
СНЯТО МАЯКОВ В ПЕЛЕНГАТОРЕ: ${stationCaptureCount(s, station)} / ${station.beacons.length}</div>
    `;

    if (solved) {
      html += `<div class="notice good tiny" style="margin-top:8px">СТАНЦИЯ ОТРЕМОНТИРОВАНА И ПОДТВЕРЖДЕНА // ${spec.payload}</div>`;
      stationHost.innerHTML = html;
      return;
    }

    if (!decoded) {
      html += `<div class="notice tiny" style="margin-top:8px">Сначала захватите все 3 маяка и сведите пеленг этой станции в разделе «Пеленгатор».</div>`;
      stationHost.innerHTML = html;
      return;
    }

    // Survey + Repair Protocol UI
    html += `<div class="panel" style="margin-top:10px">
      <div class="eyebrow">1 · ДЕШИФРОВОЧНЫЙ ЛИСТ // ${station.name}</div>
      <div class="mono-box tiny" style="margin:6px 0">
        ${survey.samples.length ? survey.samples.map((smp, i) => `ОТСЧЁТ 0${i + 1} // ${spec.readings[smp.index][0]} // СКЛОНЕНИЕ ${spec.readings[smp.index][1]}`).join('\n') : 'ОТСЧЁТЫ НЕ СНЯТЫ'}
      </div>
      ${survey.samples.length < spec.readings.length ? `<button type="button" id="btnTakeSample">[ СНЯТЬ ОТСЧЁТ ${survey.samples.length + 1}/5 ]</button>` : ''}
      ${survey.samples.length === spec.readings.length && !survey.decoded ? `
        <p class="tiny" style="margin-top:8px">${spec.question}</p>
        <p class="tiny muted">${clueRead ? 'АРХИВНАЯ УЛИКА СВЕРЕНА' : 'НУЖНО ПРОЧЕСТЬ ЗАПИСЬ В СМЕННОМ АРХИВЕ'}</p>
        <div class="grid3" style="margin-top:6px">
          <label class="tiny">ТИП СИГНАЛА
            <select id="survDiag"><option value="">--</option>${spec.options.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select>
          </label>
          <label class="tiny">МЕДИАНА dB<input id="survDb" type="number" step="0.1" placeholder="Напр. -41.9"></label>
          <label class="tiny">МЕДИАНА °<input id="survDecl" type="number" step="0.1" placeholder="Напр. 0.2"></label>
        </div>
        <button type="button" id="btnSolveSurvey" style="margin-top:8px" ${clueRead ? '' : 'disabled'}>[ СВЕСТИ И РАСШИФРОВАТЬ ]</button>
        <div id="survMsg" class="notice tiny hidden" style="margin-top:6px"></div>
      ` : ''}
      ${survey.decoded ? `<div class="notice good tiny" style="margin-top:6px">[ ПАКЕТ РАСШИФРОВАН ] ${spec.payload}</div>` : ''}
    </div>`;

    html += `<div class="panel" style="margin-top:10px">
      <div class="eyebrow">2 · ПРОТОКОЛ ВОССТАНОВЛЕНИЯ ЦЕПИ</div>
      ${!clueRead ? '<p class="tiny muted">Ожидание: прочтите соответствующую запись в Сменном архиве.</p>' : !repaired ? `
        <div class="grid3" style="margin-top:6px" id="repairFields">
          ${def.mode === 'sequence' ? [0, 1, 2].map((i) => `
            <label class="tiny">ЗВЕНО ${i + 1}
              <select class="rep-sel"><option value="">--</option>${station.beacons.map((b) => `<option value="${b.id}">${b.id}</option>`).join('')}</select>
            </label>
          `).join('') : `
            <label class="tiny">ПОПРАВКА<select class="rep-sel"><option value="">--</option><option value="-7.2">-7.2°</option><option value="0">0°</option><option value="7.2">+7.2°</option></select></label>
            <label class="tiny">КУРС<select class="rep-sel"><option value="">--</option><option value="N">СЕВЕР</option><option value="E">ВОСТОК</option><option value="NE">СЕВЕРО-ВОСТОК</option></select></label>
          `}
        </div>
        <button type="button" id="btnCheckRepair" style="margin-top:8px">[ ПРОВЕРИТЬ ПРОТОКОЛ ]</button>
        <div id="repMsg" class="notice tiny hidden" style="margin-top:6px"></div>
      ` : '<div class="notice good tiny">[ РЕМОНТНЫЙ ПРОТОКОЛ ВЫПОЛНЕН ]</div>'}
    </div>`;

    html += `<div class="actions">
      <button type="button" id="btnConfirmStation" ${(repaired && survey.decoded && triangulated) ? '' : 'disabled'}>[ ПОДТВЕРДИТЬ СВЯЗЬ СТАНЦИИ ]</button>
      ${!triangulated ? '<span class="tiny muted">Ожидает схождения лучей в Триангуляторе</span>' : ''}
    </div>`;

    stationHost.innerHTML = html;

    const sampleBtn = stationHost.querySelector('#btnTakeSample');
    if (sampleBtn) {
      sampleBtn.onclick = () => {
        survey.samples.push({ index: survey.samples.length });
        audio.tone(620, 0.08);
        store.save();
        renderStationWork();
      };
    }

    const solveSurveyBtn = stationHost.querySelector('#btnSolveSurvey');
    if (solveSurveyBtn) {
      solveSurveyBtn.onclick = () => {
        const diag = stationHost.querySelector('#survDiag').value;
        const db = Number(stationHost.querySelector('#survDb').value);
        const decl = Number(stationHost.querySelector('#survDecl').value);
        const msg = stationHost.querySelector('#survMsg');
        msg.classList.remove('hidden');
        if (diag !== spec.answer || !Number.isFinite(db) || Math.abs(db - spec.medianDb) > 0.06 || !Number.isFinite(decl) || Math.abs(decl - spec.medianDeclination) > 0.06) {
          msg.className = 'notice warning tiny';
          msg.textContent = 'КЛЮЧ НЕ СОШЁЛСЯ // ПРОВЕРЬТЕ ТИП СИГНАЛА И МЕДИАНЫ 5 ОТСЧЁТОВ';
          return;
        }
        survey.decoded = true;
        store.addLog(`ДЕШИФРОВКА // ПАКЕТ ${station.name} РАСШИФРОВАН`);
        audio.tone(880, 0.16);
        store.save();
        renderStationWork();
      };
    }

    const checkRepairBtn = stationHost.querySelector('#btnCheckRepair');
    if (checkRepairBtn) {
      checkRepairBtn.onclick = () => {
        const vals = Array.from(stationHost.querySelectorAll('.rep-sel'), (el) => el.value);
        const ok = vals.length === def.answer.length && vals.every((v, idx) => v === def.answer[idx]);
        const msg = stationHost.querySelector('#repMsg');
        msg.classList.remove('hidden');
        if (!ok) {
          msg.className = 'notice warning tiny';
          msg.textContent = 'НЕСОВПАДЕНИЕ // СВЕРЬТЕСЬ С АРХИВНОЙ ЗАПИСЬЮ';
          return;
        }
        s.stationRepairSolved[station.id] = true;
        store.addLog(`ПРОТОКОЛ // ЦЕПЬ ${station.id.toUpperCase()} ВОССТАНОВЛЕНА`);
        audio.tone(760, 0.15);
        store.save();
        renderStationWork();
      };
    }

    const confirmBtn = stationHost.querySelector('#btnConfirmStation');
    if (confirmBtn) {
      confirmBtn.onclick = () => {
        s.stationSolved[station.id] = true;
        if (station.id === 'ps12') s.radarSolved = true;
        recalculateClearance(s);
        evaluateDailyTasks();
        store.addLog(`СВЯЗЬ ПОДТВЕРЖДЕНА // ${station.name}`);
        audio.tone(980, 0.2);
        store.save();
        renderStationWork();
        drawRose();
        bus.emit('ui:refresh');
      };
    }
  };

  const refreshManifestStatus = () => {
    const pt = selectedPoint(s, 'manifest');
    const station = stationForPoint(pt);
    if (!pt) {
      statusEl.className = 'notice tiny';
      statusEl.textContent = 'ВЫБЕРИТЕ ТОЧКУ ИЗ РГП-7 И ВЫСТАВИТЕ ЕЁ ОПОРНУЮ ЧАСТОТУ (ЗАМЕРЯЕТСЯ В Ч3-54)';
      return;
    }
    if (!station) {
      statusEl.className = 'notice warning tiny';
      statusEl.textContent = 'ДЛЯ ЭТОЙ ТОЧКИ НЕ ОБНАРУЖЕН КАНАЛ ТЕЛЕМЕТРИИ ПОДСТАНЦИИ';
      return;
    }
    if (s.stationConnections[station.id] === pt.id) {
      statusEl.className = 'notice good tiny';
      statusEl.textContent = `[ СВЯЗЬ УСТАНОВЛЕНА // ${station.name} // ${station.carrierFreq.toFixed(2)} Гц ]`;
      return;
    }
    statusEl.className = 'notice tiny';
    statusEl.textContent = `ТОЧКА ВЫБРАНА (${station.id.toUpperCase()}) // ВЫСТАВИТЕ ОПОРНУЮ ЧАСТОТУ УЗЛА (СВЕРЬТЕ В Ч3-54 В ЩИТОВОЙ)`;
  };

  freqEl.addEventListener('input', drawWave);
  selectEl.addEventListener('change', () => {
    s.pointSelections.manifest = selectEl.value;
    store.save();
    refreshManifestStatus();
  });

  container.querySelector('#termVerifyBtn').onclick = () => {
    const pt = selectedPoint(s, 'manifest');
    const station = stationForPoint(pt);
    const freq = Number(freqEl.value);

    if (!pt || !station) {
      statusEl.className = 'notice warning tiny';
      statusEl.textContent = 'СВЯЗЬ НЕ УСТАНОВЛЕНА // ВЫБЕРИТЕ ЗАРЕГИСТРИРОВАННУЮ ТОЧКУ ПОДСТАНЦИИ';
      audio.tone(180, 0.25, 'sawtooth');
      return;
    }
    if (!stationIsAvailable(s, station)) {
      statusEl.className = 'notice warning tiny';
      statusEl.textContent = `СВЯЗЬ НЕ УСТАНОВЛЕНА // ${station.id.toUpperCase()} ЗАКРЫТА ДО ТРИАНГУЛЯЦИИ ПРЕДЫДУЩЕЙ СТАНЦИИ`;
      audio.tone(180, 0.25, 'sawtooth');
      return;
    }

    const targetFreq = station.carrierFreq ?? 50;
    if (Math.abs(freq - targetFreq) > 0.02) {
      statusEl.className = 'notice warning tiny';
      statusEl.textContent = `СВЯЗЬ НЕ УСТАНОВЛЕНА // РАССОГЛАСОВАНИЕ ЧАСТОТЫ ДЛЯ ${station.id.toUpperCase()} — ЗАМЕРЬТЕ РЕЗОНАНС В Ч3-54`;
      audio.tone(180, 0.25, 'sawtooth');
      return;
    }

    s.calibrated = true;
    s.anomalyConfirmed = true;
    s.activeStationId = station.id;
    s.activeStationPointId = pt.id;
    s.stationConnections[station.id] = pt.id;
    s.pointSelections.radar = pt.id;
    recalculateClearance(s);
    evaluateDailyTasks();

    statusEl.className = 'notice good tiny';
    statusEl.textContent = `[ СВЯЗЬ УСТАНОВЛЕНА // ${station.name} // ${targetFreq.toFixed(2)} Гц ]`;
    store.addLog(`КОНТРОЛЬНАЯ СХЕМА // ПОДКЛЮЧЕНА ${station.name} (${targetFreq.toFixed(2)} Гц)`);
    audio.tone(880, 0.15);
    store.save();
    drawRose();
    renderStationWork();
    bus.emit('ui:refresh');
  };

  populateSelector();
  const initialPt = selectedPoint(s, 'manifest');
  const initialStation = stationForPoint(initialPt);
  if (initialStation && s.stationConnections[initialStation.id] === initialPt?.id) {
    freqEl.value = initialStation.carrierFreq.toFixed(2);
  }
  drawWave();
  drawRose();
  renderStationWork();
  refreshManifestStatus();
}
