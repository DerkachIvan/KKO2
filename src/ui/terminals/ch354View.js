import { store } from '../../core/state.js';
import { bus } from '../../core/eventBus.js';
import { audio } from '../../core/audio.js';
import { selectedPoint, stationForPoint } from '../../systems/kkoLogic.js';
import { drawGrid } from '../canvasUtils.js';

function getStationSourceStatus(s, stationId) {
  if (stationId === 'ps12') {
    const hasSig = s.signals.downloadedIds.includes('sig_exp_01');
    const hasPanel = s.world.foundNotes.includes('note_breaker_shch070') || s.world.inspectedProps.includes('prop_elec_meter');
    return {
      ready: hasSig || hasPanel,
      sourceName: hasSig ? 'Пакет EXP-01 (Приёмник 3.12 МГц)' : hasPanel ? 'Индукционная клемма ЩО-70' : 'Недостаточно данных',
      requirement: 'Примите пакет EXP-01 в Радиорубке или осмотрите счётчик СО-И446 / панель ЩО-70 в Щитовой.',
      targetPhase: 62
    };
  }
  if (stationId === 'ps08') {
    const hasSig = s.signals.downloadedIds.includes('sig_anom_04');
    const hasLink = !!s.stationSolved.ps12 || !!s.triangulatorSolved.ps12;
    return {
      ready: hasSig || hasLink,
      sourceName: hasSig ? 'Пакет ANOM-04 (Приёмник 2.48 МГц)' : hasLink ? 'Вектор от ПС-12 (Пеленгатор/Триангулятор)' : 'Недостаточно данных',
      requirement: 'Примите пакет ANOM-04 в Радиорубке или завершите пеленг/триангуляцию ПС-12.',
      targetPhase: 34
    };
  }
  if (stationId === 'ps03') {
    const hasSig = s.signals.downloadedIds.includes('sig_uav_stop');
    const hasWf = !!s.seenWaterfall;
    const hasLink = !!s.stationSolved.ps08 || !!s.triangulatorSolved.ps08;
    return {
      ready: hasSig || hasWf || hasLink,
      sourceName: hasSig
        ? 'Пакет UAV-STOP (Приёмник 4.19 МГц)'
        : hasWf
          ? 'Спектрограмма «Водопад» 3.650 МГц'
          : hasLink
            ? 'Отражение от секции ПС-08'
            : 'Недостаточно данных',
      requirement: 'Примите пакет UAV-STOP в Радиорубке, проявите слой на «Водопаде» или завершите ПС-08.',
      targetPhase: 78
    };
  }
  return {
    ready: false,
    sourceName: 'Нет линии телеметрии',
    requirement: 'На этой точке отсутствует отходящий фидер подстанции РЭС.',
    targetPhase: 50
  };
}

export function renderCh354Terminal(container) {
  const s = store.get();
  if (!s.measuredFrequencies) s.measuredFrequencies = {};

  container.innerHTML = `
    <div class="split">
      <div class="panel">
        <div class="eyebrow">ЭЛЕКТРОЩИТОВАЯ // ЭЛЕКТРОННО-СЧЁТНЫЙ ЧАСТОТОМЕР Ч3-54</div>
        <h3>Замер резонансной частоты фидера</h3>
        <canvas id="ch354Scope" width="660" height="210"></canvas>

        <div class="mono-box" style="margin-top:10px;display:flex;justify-content:space-between;align-items:center;gap:12px">
          <span class="tiny muted">ИНДИКАТОР Ч3-54 (КМ-2):</span>
          <strong id="ch354Readout" style="font-size:20px;color:var(--green)">--.-- Гц</strong>
        </div>

        <label class="tiny" style="display:block;margin-top:12px">
          ВЕРНЬЕР КОМПЕНСАТОРА ФАЗЫ (СВЕДИТЕ БИЕНИЯ ДО ≤ 3%)
          <input id="ch354Vernier" type="range" min="0" max="100" step="1" value="50">
          <div class="row tiny muted">
            <span>ДЕЛИТЕЛЬ: <b id="ch354VernierVal">50</b></span>
            <span id="ch354BeatVal">РАССОГЛАСОВАНИЕ: --%</span>
          </div>
        </label>

        <div class="actions">
          <button type="button" id="ch354MeasureBtn" disabled>[ ЗАФИКСИРОВАТЬ ЧАСТОТУ ]</button>
        </div>
        <div id="ch354Status" class="notice tiny" style="margin-top:10px">
          Выберите опорную точку из РГП-7 справа, подключите опорный канал и сведите биения.
        </div>
      </div>

      <div class="panel">
        <div class="eyebrow">ВХОДНЫЕ ДАННЫЕ ОТ ПРИБОРОВ</div>
        <h3>Выбор точки и канала сравнения</h3>
        <label class="tiny">ТОЧКА ИЗ КАРТОТЕКИ РГП-7
          <select id="ch354PointSelect"></select>
        </label>
        <div id="ch354SourceBox" class="mono-box tiny" style="margin-top:10px">
          ТОЧКА НЕ ВЫБРАНА
        </div>
        <div class="line"></div>
        <div class="eyebrow">ЖУРНАЛ ЗАМЕРОВ Ч3-54</div>
        <div id="ch354LogList" class="mono-box tiny" style="margin-top:6px"></div>
      </div>
    </div>
  `;

  const scope = container.querySelector('#ch354Scope');
  const readoutEl = container.querySelector('#ch354Readout');
  const vernierEl = container.querySelector('#ch354Vernier');
  const vernierValEl = container.querySelector('#ch354VernierVal');
  const beatValEl = container.querySelector('#ch354BeatVal');
  const measureBtn = container.querySelector('#ch354MeasureBtn');
  const statusEl = container.querySelector('#ch354Status');
  const selEl = container.querySelector('#ch354PointSelect');
  const sourceBox = container.querySelector('#ch354SourceBox');
  const logList = container.querySelector('#ch354LogList');

  const populate = () => {
    selEl.innerHTML = '';
    const opt0 = document.createElement('option');
    opt0.value = '';
    opt0.textContent = s.registeredPoints.length ? '-- ВЫБЕРИТЕ ТОЧКУ --' : '-- НЕТ ТОЧЕК В РГП-7 --';
    selEl.appendChild(opt0);
    s.registeredPoints.forEach((pt) => {
      const opt = document.createElement('option');
      opt.value = pt.id;
      opt.textContent = `${pt.label} // ${pt.lat} / ${pt.lon}`;
      selEl.appendChild(opt);
    });
    selEl.value = s.pointSelections.ch354 || s.pointSelections.manifest || '';
    if (selEl.value) s.pointSelections.ch354 = selEl.value;
  };

  const renderLogList = () => {
    const entries = Object.entries(s.measuredFrequencies || {});
    if (!entries.length) {
      logList.textContent = 'Замеры ещё не проводились.';
      return;
    }
    const labels = { ps12: 'ПС-12 «Сосновый тупик»', ps08: 'ПС-08 «Старая переправа»', ps03: 'ПС-03 «Слепой створ»' };
    logList.textContent = entries
      .map(([id, hz]) => `${labels[id] || id.toUpperCase()}: ${Number(hz).toFixed(2)} Гц`)
      .join('\n');
  };

  const updateScope = () => {
    const pt = selectedPoint(s, 'ch354');
    const station = stationForPoint(pt);
    const src = station ? getStationSourceStatus(s, station.id) : null;
    const v = Number(vernierEl.value);
    vernierValEl.textContent = String(v);

    const c = scope.getContext('2d');
    const w = scope.width;
    const h = scope.height;
    drawGrid(c, w, h, 36);

    if (!pt || !station) {
      sourceBox.textContent = pt
        ? 'На выбранной точке нет телеметрического фидера подстанции РЭС.'
        : 'Выберите точку из РГП-7. После демонтажа проводов 1979 г. каждая подстанция держит свою резонансную частоту.';
      readoutEl.textContent = '--.-- Гц';
      beatValEl.textContent = 'РАССОГЛАСОВАНИЕ: --%';
      measureBtn.disabled = true;
      return;
    }

    sourceBox.textContent = `УЗЕЛ: ${station.name}\nОПОРНЫЙ КАНАЛ: ${src.sourceName}\n${src.ready ? 'СТАТУС ВХОДА: СИГНАЛ ГОТОВ К СРАВНЕНИЮ' : `ТРЕБУЕТСЯ: ${src.requirement}`}`;

    if (!src.ready) {
      readoutEl.textContent = 'НЕТ ВХОДА';
      beatValEl.textContent = 'ОЖИДАНИЕ ДАННЫХ С ПРИБОРОВ';
      measureBtn.disabled = true;
      statusEl.className = 'notice warning tiny';
      statusEl.textContent = src.requirement;
      return;
    }

    const diff = Math.abs(v - src.targetPhase);
    const synced = diff <= 3;
    const alreadyMeasured = s.measuredFrequencies[station.id] !== undefined;

    // Draw reference vs feeder wave
    const freqCycles = 2.8 + (station.carrierFreq - 49) * 0.4;
    c.strokeStyle = '#4ade80';
    c.lineWidth = 2;
    c.beginPath();
    for (let x = 0; x <= w; x += 3) {
      const y = h / 2 - Math.sin((x / w) * Math.PI * 2 * freqCycles) * (h * 0.34);
      if (x === 0) c.moveTo(x, y);
      else c.lineTo(x, y);
    }
    c.stroke();

    const phaseShift = ((v - src.targetPhase) / 100) * Math.PI * 3.2;
    c.strokeStyle = synced ? '#4ade80' : '#ffb74d';
    c.lineWidth = 1.8;
    c.beginPath();
    for (let x = 0; x <= w; x += 3) {
      const y = h / 2 - Math.sin((x / w) * Math.PI * 2 * freqCycles + phaseShift) * (h * 0.34);
      if (x === 0) c.moveTo(x, y);
      else c.lineTo(x, y);
    }
    c.stroke();

    beatValEl.textContent = `РАССОГЛАСОВАНИЕ: ${diff}%`;
    if (alreadyMeasured) {
      readoutEl.textContent = `${station.carrierFreq.toFixed(2)} Гц`;
      statusEl.className = 'notice good tiny';
      statusEl.textContent = `[ ЧАСТОТА ЗАМЕРЕНА: ${station.carrierFreq.toFixed(2)} Гц ] Перенесите это значение в Контрольную схему в Диспетчерской.`;
      measureBtn.disabled = false;
    } else if (synced) {
      const jitter = ((diff * 0.01) * (Math.random() > 0.5 ? 1 : -1));
      readoutEl.textContent = `${(station.carrierFreq + jitter).toFixed(2)} Гц`;
      statusEl.className = 'notice good tiny';
      statusEl.textContent = 'БИЕНИЯ СВЕДЕНЫ // НАЖМИТЕ «ЗАФИКСИРОВАТЬ ЧАСТОТУ» ДЛЯ ТОЧНОГО ОТСЧЁТА.';
      measureBtn.disabled = false;
    } else {
      const noisy = 48 + ((v * 3.7) % 4);
      readoutEl.textContent = `${noisy.toFixed(2)}? Гц`;
      statusEl.className = 'notice tiny';
      statusEl.textContent = 'Подкручивайте верньер компенсатора до совпадения зелёной и янтарной волн (рассогласование ≤ 3%).';
      measureBtn.disabled = true;
    }
  };

  selEl.addEventListener('change', () => {
    s.pointSelections.ch354 = selEl.value;
    store.save();
    updateScope();
  });

  vernierEl.addEventListener('input', updateScope);

  measureBtn.onclick = () => {
    const pt = selectedPoint(s, 'ch354');
    const station = stationForPoint(pt);
    if (!pt || !station) return;
    const src = getStationSourceStatus(s, station.id);
    const diff = Math.abs(Number(vernierEl.value) - src.targetPhase);
    if (!src.ready || diff > 3) return;

    s.measuredFrequencies[station.id] = station.carrierFreq;
    store.addLog(`Ч3-54 // ЗАМЕРЕНА ЧАСТОТА ${station.id.toUpperCase()}: ${station.carrierFreq.toFixed(2)} Гц`);
    audio.tone(860, 0.16, 'sine', 0.035);
    store.save();
    renderLogList();
    updateScope();
    bus.emit('ui:refresh');
  };

  populate();
  renderLogList();
  updateScope();
}
