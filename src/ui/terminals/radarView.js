import { store } from '../../core/state.js';
import { bus } from '../../core/eventBus.js';
import { audio } from '../../core/audio.js';
import { BEACON_TUNING_SPECS, STATION_MAP_LAYOUTS } from '../../data/loreData.js';
import {
  activeRadarConnection,
  recalculateClearance,
  stationCaptureCount,
  stationCaptures,
  stationIsAvailable
} from '../../systems/kkoLogic.js';
import { evaluateDailyTasks } from '../../systems/timeSystem.js';
import { drawGrid } from '../canvasUtils.js';

const calibrationAnswers = Object.create(null);

function signalDeclination(beacon) {
  return Number(beacon.declination.replace('−', '-').replace('°', ''));
}

function pulseSequence(beacon) {
  return String(beacon.az).padStart(3, '0').split('').map((d) => (Number(d) % 3) + 1);
}

export function renderRadarTerminal(container) {
  const s = store.get();
  const conn = activeRadarConnection(s);

  if (!conn) {
    container.innerHTML = `
      <div class="notice warning">
        НЕТ ПОДКЛЮЧЁННОЙ ПОДСТАНЦИИ // СНАЧАЛА УСТАНОВИТЕ СВЯЗЬ В «КОНТРОЛЬНОЙ СХЕМЕ» (ДИСПЕТЧЕРСКАЯ) НА ЧАСТОТЕ УЗЛА.
      </div>
    `;
    return;
  }

  const station = conn.station;
  if (!stationIsAvailable(s, station)) {
    container.innerHTML = `<div class="notice warning">${station.name} // СЕКТОР ЗАКРЫТ ДО ТРИАНГУЛЯЦИИ ПРЕДЫДУЩЕЙ СТАНЦИИ.</div>`;
    return;
  }

  container.innerHTML = `
    <div class="radar-layout">
      <div class="panel">
        <div class="eyebrow">ПЕЛЕНГАТОР // ${station.name}</div>
        <div class="radar-stepbar">
          <div id="radStep1" class="radar-step">1 · ЗАХВАТИТЬ 3 МАЯКА</div>
          <div id="radStep2" class="radar-step">2 · СВЕСТИ АЗИМУТ</div>
          <div id="radStep3" class="radar-step">3 · ДЕКОДИРОВАТЬ CW/HEX</div>
        </div>
        <canvas id="termRadarPlot" class="chartcanvas" width="700" height="270"></canvas>
        <div id="termBeacons" class="beacons" style="margin-top:8px"></div>
        <div id="termBeaconCalib" class="beacon-calibration hidden"></div>
        <div id="termSweepBox" class="signal-game hidden">
          <div id="termSweepTrack" class="signal-track"><div id="termSweepWin" class="signal-window"></div><i id="termSweepBar" class="signal-sweep"></i></div>
          <div class="signal-scale"><span>ШУМ</span><span>ОКНО ЗАХВАТА</span><span>НЕСУЩАЯ</span></div>
        </div>
        <div class="actions">
          <button type="button" id="termCaptureBtn" disabled>[ СНЯТЬ СИГНАЛ ]</button>
          <span id="termCaptureStatus" class="tiny muted">ВЫБЕРИТЕ МАЯК</span>
        </div>
        <div class="line"></div>
        <div class="radar-controls">
          <div class="bearing-dial">
            <span class="north">N</span><span class="east">E</span><span class="south">S</span><span class="west">W</span>
            <i id="termNeedle" class="bearing-needle"></i>
            <output id="termDialVal" class="bearing-value">000°</output>
          </div>
          <label class="bearing-input">АЗИМУТ СТАНЦИИ, 000–359°
            <input id="termAzimuth" type="range" min="0" max="359" step="1" value="${station.azimuth}">
            <output id="termAzOut">${String(station.azimuth).padStart(3, '0')}°</output>
          </label>
        </div>
        <div class="radar-decode-row">
          <label>ДЕКОДЕР ПОСЫЛКИ
            <select id="termDecoder">
              <option value="">-- ФОРМАТ --</option>
              <option value="CW">CW // ТОНАЛЬНЫЙ</option>
              <option value="HEX">HEX // ШЕСТНАДЦАТЕРИЧНЫЙ</option>
            </select>
          </label>
          <button type="button" id="termDecodeBtn">[ СВЕСТИ ПЕЛЕНГ ]</button>
        </div>
        <div id="termRadarResult" class="notice tiny" style="margin-top:10px"></div>
      </div>

      <div class="panel">
        <div class="eyebrow">СХЕМА МАЯКОВ // ${station.name}</div>
        <canvas id="termStationMap" width="440" height="360"></canvas>
        <div id="termBeaconReadout" class="mono-box tiny" style="margin-top:10px">ВЫБЕРИТЕ МАЯК НА КАРТЕ ИЛИ В СПИСКЕ</div>
        <p class="notice tiny" style="margin-top:8px">После снятия маяков перенесите их азимуты в прибор Триангулятор.</p>
      </div>
    </div>
  `;

  const plotCanvas = container.querySelector('#termRadarPlot');
  const mapCanvas = container.querySelector('#termStationMap');
  const beaconsHost = container.querySelector('#termBeacons');
  const calibHost = container.querySelector('#termBeaconCalib');
  const sweepBox = container.querySelector('#termSweepBox');
  const sweepTrack = container.querySelector('#termSweepTrack');
  const sweepWin = container.querySelector('#termSweepWin');
  const sweepBar = container.querySelector('#termSweepBar');
  const captureBtn = container.querySelector('#termCaptureBtn');
  const captureStatus = container.querySelector('#termCaptureStatus');
  const readoutEl = container.querySelector('#termBeaconReadout');
  const azInput = container.querySelector('#termAzimuth');
  const azOut = container.querySelector('#termAzOut');
  const dialVal = container.querySelector('#termDialVal');
  const needleEl = container.querySelector('#termNeedle');
  const decoderEl = container.querySelector('#termDecoder');
  const resultEl = container.querySelector('#termRadarResult');

  let seqToken = 0;

  const updateDial = () => {
    const v = Number(azInput.value);
    const fmt = `${String(v).padStart(3, '0')}°`;
    azOut.textContent = fmt;
    dialVal.textContent = fmt;
    needleEl.style.transform = `rotate(${v}deg)`;
  };
  azInput.addEventListener('input', updateDial);
  updateDial();

  const drawPlot = () => {
    const c = plotCanvas.getContext('2d');
    const w = plotCanvas.width;
    const h = plotCanvas.height;
    drawGrid(c, w, h, 38);
    c.strokeStyle = '#57442b';
    c.beginPath();
    c.moveTo(55, 20);
    c.lineTo(55, h - 40);
    c.lineTo(w - 15, h - 40);
    c.stroke();
    c.fillStyle = '#b99b6a';
    c.font = '11px monospace';
    c.fillText('dB', 15, 25);
    c.fillText('АЗИМУТ →', w - 95, h - 14);
    const captured = stationCaptures(s, station);
    station.beacons.forEach((b) => {
      if (!captured.includes(b.id)) return;
      const x = 55 + (b.az / 360) * (w - 70);
      const y = h - 42 - ((b.db + 55) / 55) * (h - 65);
      const sel = s.selectedBeacon === b.id;
      c.fillStyle = sel ? '#4ade80' : '#ffb74d';
      c.beginPath();
      c.arc(x, y, sel ? 7 : 5, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#e5c998';
      c.fillText(b.id, x + 8, y - 6);
    });
  };

  const drawMap = () => {
    const c = mapCanvas.getContext('2d');
    const w = mapCanvas.width;
    const h = mapCanvas.height;
    const cx = w / 2;
    const cy = h / 2;
    drawGrid(c, w, h, 32);
    c.strokeStyle = 'rgba(255,183,77,.18)';
    for (let ring = 0; ring < 5; ring++) {
      c.beginPath();
      c.ellipse(cx, cy, 40 + ring * 24, 28 + ring * 18, -0.15, 0, Math.PI * 2);
      c.stroke();
    }
    const captured = stationCaptures(s, station);
    const layout = STATION_MAP_LAYOUTS[station.id] || STATION_MAP_LAYOUTS.ps12;
    station.beacons.forEach((b, idx) => {
      const [bx, by] = layout[idx];
      const x = (bx / 480) * w;
      const y = (by / 430) * h;
      const done = captured.includes(b.id);
      const sel = s.selectedBeacon === b.id;
      const col = sel ? '#ffb74d' : done ? '#4ade80' : '#ff6b2b';
      c.beginPath();
      c.moveTo(cx, cy);
      c.lineTo(x, y);
      c.strokeStyle = col;
      c.setLineDash(sel ? [] : [4, 5]);
      c.stroke();
      c.setLineDash([]);
      c.fillStyle = col;
      c.beginPath();
      c.arc(x, y, sel ? 7 : 5, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#e8c996';
      c.font = '10px monospace';
      c.fillText(b.id, x + 10, y - 4);
      c.fillStyle = done ? '#4ade80' : '#8a765d';
      c.fillText(done ? `АЗ ${String(b.az).padStart(3, '0')}°` : 'ОЖИДАНИЕ', x + 10, y + 9);
    });
    c.fillStyle = '#ff6b2b';
    c.fillRect(cx - 7, cy - 7, 14, 14);
    c.fillStyle = '#e8c996';
    c.font = '10px monospace';
    c.fillText(station.id.toUpperCase(), cx - 14, cy + 22);
  };

  const renderCalibUI = (beacon) => {
    const spec = BEACON_TUNING_SPECS[beacon.id];
    const done = stationCaptures(s, station).includes(beacon.id);
    if (done) {
      calibHost.classList.add('hidden');
      sweepBox.classList.add('hidden');
      captureBtn.disabled = true;
      captureStatus.textContent = `[ СИГНАЛ ${beacon.id} УЖЕ СНЯТ ]`;
      return;
    }

    captureBtn.disabled = false;
    if (spec.mode === 'sweep') {
      calibHost.classList.add('hidden');
      sweepBox.classList.remove('hidden');
      sweepTrack.style.setProperty('--sweep-period', station.sweepPeriod);
      sweepWin.style.left = `${Math.max(0, Math.min(100 - station.windowWidth, beacon.window - station.windowWidth / 2))}%`;
      sweepWin.style.width = `${station.windowWidth}%`;
      captureBtn.textContent = '[ СНЯТЬ СИГНАЛ ]';
      captureStatus.textContent = spec.hint;
      return;
    }

    sweepBox.classList.add('hidden');
    calibHost.classList.remove('hidden');
    captureBtn.textContent = '[ ПОДТВЕРДИТЬ НАСТРОЙКУ ]';
    captureStatus.textContent = spec.hint;
    calibHost.innerHTML = `<div class="eyebrow">МЕТОД СНЯТИЯ // ${spec.name}</div><p class="tiny muted">${spec.hint}</p>`;
    const ans = calibrationAnswers[beacon.id] || (calibrationAnswers[beacon.id] = {});

    if (spec.mode === 'busnull') {
      calibHost.innerHTML += `<canvas id="busScope" width="600" height="120"></canvas>
        <div class="calibration-row"><label class="tiny">ФАЗА <input id="busSlide" type="range" min="0" max="359" value="${ans.busPhase ?? 0}"></label><output id="busOut"></output></div>
        <div id="busMsg" class="notice tiny"></div>`;
      const sl = calibHost.querySelector('#busSlide');
      const sc = calibHost.querySelector('#busScope');
      const out = calibHost.querySelector('#busOut');
      const msg = calibHost.querySelector('#busMsg');
      const drawScope = () => {
        const val = Number(sl.value);
        ans.busPhase = val;
        out.textContent = `${val}°`;
        const res = Math.abs(((val - beacon.az + 540) % 360) - 180);
        msg.className = res === 0 ? 'notice good tiny' : 'notice tiny';
        msg.textContent = res === 0 ? '[ НУЛЬ БИЕНИЙ // ШИНЫ СВЕДЕНЫ ]' : `ОСТАТОК БИЕНИЙ: ${Math.round(res)}°`;
        const c = sc.getContext('2d');
        drawGrid(c, sc.width, sc.height, 30);
        [[0, '#4ade80'], [((val - beacon.az) * Math.PI) / 180, '#ffb74d']].forEach(([off, col]) => {
          c.strokeStyle = col;
          c.beginPath();
          for (let x = 0; x <= sc.width; x++) {
            const y = sc.height / 2 - Math.sin((x / sc.width) * Math.PI * 4 + off) * sc.height * 0.3;
            if (x === 0) c.moveTo(x, y);
            else c.lineTo(x, y);
          }
          c.stroke();
        });
      };
      sl.addEventListener('input', drawScope);
      drawScope();
    } else if (spec.mode === 'sequence') {
      ans.sequence = ans.sequence || [];
      calibHost.innerHTML += `
        <div class="actions"><button type="button" id="seqPlay">[ ПРОСЛУШАТЬ ]</button><button type="button" id="seqClear">[ СБРОС ]</button></div>
        <div class="beacon-lamps" id="seqLamps"><i class="beacon-lamp"></i><i class="beacon-lamp"></i><i class="beacon-lamp"></i></div>
        <div class="calibration-row" id="seqPads"></div>
        <div id="seqStatus" class="tiny">ПОВТОРЕНО: ${ans.sequence.length}/3</div>
      `;
      const pads = calibHost.querySelector('#seqPads');
      const stEl = calibHost.querySelector('#seqStatus');
      [1, 2, 3].forEach((ch) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'beacon-sequence-pad';
        b.textContent = `КАНАЛ ${ch}`;
        b.onclick = () => {
          if (ans.sequence.length >= 3) return;
          ans.sequence.push(ch);
          stEl.textContent = `ПОВТОРЕНО: ${ans.sequence.length}/3`;
          audio.tone(360 + ch * 140, 0.1, 'sine', 0.025);
        };
        pads.appendChild(b);
      });
      calibHost.querySelector('#seqPlay').onclick = () => {
        const tok = ++seqToken;
        const lamps = calibHost.querySelectorAll('.beacon-lamp');
        pulseSequence(beacon).forEach((ch, idx) => {
          setTimeout(() => {
            if (tok !== seqToken) return;
            lamps[ch - 1].classList.add('lit');
            audio.tone(360 + ch * 140, 0.12, 'sine', 0.03);
            setTimeout(() => lamps[ch - 1].classList.remove('lit'), 180);
          }, idx * 420);
        });
      };
      calibHost.querySelector('#seqClear').onclick = () => {
        ans.sequence = [];
        stEl.textContent = 'ПОВТОРЕНО: 0/3';
      };
    } else if (spec.mode === 'compass') {
      calibHost.innerHTML += `<div class="calibration-row"><label class="tiny">ПОПРАВКА КОМПАСА, ° <input id="compIn" type="range" min="-12" max="12" step="0.1" value="${ans.correction ?? 0}"></label><output id="compOut">${ans.correction ?? 0}°</output></div>`;
      const sl = calibHost.querySelector('#compIn');
      const out = calibHost.querySelector('#compOut');
      sl.addEventListener('input', () => {
        ans.correction = Number(sl.value);
        out.textContent = `${sl.value}°`;
      });
    } else if (spec.mode === 'bridge') {
      const nodes = ['ANOM-04', 'BRIDGE-08', 'ECHO-08'];
      calibHost.innerHTML += `<div class="beacon-switch-grid">
        ${['ВХОДНОЙ РЕПЕР', 'МОСТОВАЯ ОПОРА', 'ДАЛЬНИЙ ОТКЛИК'].map((stName, i) => `
          <label class="tiny">${stName}<select class="br-sel"><option value="">--</option>${nodes.map((n) => `<option value="${n}" ${(ans.bridge?.[i] === n) ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        `).join('')}
      </div>`;
      calibHost.querySelectorAll('.br-sel').forEach((el) => {
        el.addEventListener('change', () => {
          ans.bridge = Array.from(calibHost.querySelectorAll('.br-sel'), (x) => x.value);
        });
      });
    } else if (spec.mode === 'echo') {
      calibHost.innerHTML += `<label class="tiny">ЧИСЛО ПОВТОРНЫХ ОТРАЖЕНИЙ
        <select id="echoSel"><option value="">--</option>${[0, 1, 2, 3].map((n) => `<option value="${n}" ${ans.echoRepeats === n ? 'selected' : ''}>${n}</option>`).join('')}</select>
      </label>`;
      calibHost.querySelector('#echoSel').addEventListener('change', (e) => {
        ans.echoRepeats = Number(e.target.value);
      });
    } else if (spec.mode === 'stabilize') {
      calibHost.innerHTML += `<label class="tiny">СОБЫТИЕ ОСТАНОВКИ БОРТА
        <select id="stabSel"><option value="">--</option>
          <option value="barometer" ${ans.stopEvent === 'barometer' ? 'selected' : ''}>ПАДЕНИЕ БАРОМЕТРА</option>
          <option value="coordinate-repeat" ${ans.stopEvent === 'coordinate-repeat' ? 'selected' : ''}>ПОВТОР КООРДИНАТЫ</option>
          <option value="uncommanded-turn" ${ans.stopEvent === 'uncommanded-turn' ? 'selected' : ''}>РАЗВОРОТ БЕЗ КОМАНДЫ</option>
        </select>
      </label>`;
      calibHost.querySelector('#stabSel').addEventListener('change', (e) => {
        ans.stopEvent = e.target.value;
      });
    } else if (spec.mode === 'null') {
      ans.gainI = ans.gainI ?? 32;
      ans.gainII = ans.gainII ?? 68;
      calibHost.innerHTML += `<canvas id="nullScope" width="600" height="120"></canvas>
        <div class="calibration-row">
          <label class="tiny">КАНАЛ I <input id="g1" type="range" min="0" max="100" value="${ans.gainI}"></label>
          <label class="tiny">КАНАЛ II <input id="g2" type="range" min="0" max="100" value="${ans.gainII}"></label>
        </div><div id="nullMsg" class="notice tiny"></div>`;
      const g1 = calibHost.querySelector('#g1');
      const g2 = calibHost.querySelector('#g2');
      const sc = calibHost.querySelector('#nullScope');
      const msg = calibHost.querySelector('#nullMsg');
      const drawNull = () => {
        ans.gainI = Number(g1.value);
        ans.gainII = Number(g2.value);
        const res = Math.abs(ans.gainI - ans.gainII);
        msg.className = res <= 1 ? 'notice good tiny' : 'notice tiny';
        msg.textContent = res <= 1 ? '[ НУЛЕВОЙ ОТКЛИК // МОСТ СВЕДЁН ]' : `ОСТАТОК: ${res}`;
        const c = sc.getContext('2d');
        drawGrid(c, sc.width, sc.height, 30);
        [[ans.gainI / 100, '#4ade80', 0], [ans.gainII / 100, '#ffb74d', Math.PI], [res / 100, '#f87171', 0]].forEach(([amp, col, off]) => {
          c.strokeStyle = col;
          c.beginPath();
          for (let x = 0; x <= sc.width; x++) {
            const y = sc.height / 2 - Math.sin((x / sc.width) * Math.PI * 4 + off) * amp * sc.height * 0.4;
            if (x === 0) c.moveTo(x, y);
            else c.lineTo(x, y);
          }
          c.stroke();
        });
      };
      g1.addEventListener('input', drawNull);
      g2.addEventListener('input', drawNull);
      drawNull();
    } else if (spec.mode === 'drift') {
      const obs = [['02:17:09', '51 25 26 / 31 10 44'], ['02:17:31', '51 25 26 / 31 10 44'], ['02:17:46', '51 25 27 / 31 10 45']];
      calibHost.innerHTML += `<div class="mono-box tiny">${obs.map(([t, co], i) => `
        <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" class="dr-chk" value="${i}" ${ans.repeated?.includes(i) ? 'checked' : ''}> ${t} // ${co}</label>
      `).join('')}</div>`;
      calibHost.querySelectorAll('.dr-chk').forEach((el) => {
        el.addEventListener('change', () => {
          ans.repeated = Array.from(calibHost.querySelectorAll('.dr-chk:checked'), (x) => Number(x.value)).sort();
        });
      });
    }
  };

  const checkCalib = (beacon) => {
    const spec = BEACON_TUNING_SPECS[beacon.id];
    const ans = calibrationAnswers[beacon.id] || {};
    const decl = signalDeclination(beacon);
    if (spec.mode === 'busnull') return ans.busPhase === beacon.az;
    if (spec.mode === 'sequence') return JSON.stringify(ans.sequence) === JSON.stringify(pulseSequence(beacon));
    if (spec.mode === 'compass') return Number.isFinite(ans.correction) && Math.abs(ans.correction + decl) < 0.06;
    if (spec.mode === 'bridge') return JSON.stringify(ans.bridge) === JSON.stringify(['ANOM-04', 'BRIDGE-08', 'ECHO-08']);
    if (spec.mode === 'echo') return ans.echoRepeats === 2;
    if (spec.mode === 'stabilize') return ans.stopEvent === 'uncommanded-turn';
    if (spec.mode === 'null') return Number.isFinite(ans.gainI) && Number.isFinite(ans.gainII) && Math.abs(ans.gainI - ans.gainII) <= 1;
    if (spec.mode === 'drift') return JSON.stringify(ans.repeated) === JSON.stringify([0, 1]);
    return false;
  };

  const selectBeacon = (beacon) => {
    s.selectedBeacon = beacon.id;
    const done = stationCaptures(s, station).includes(beacon.id);
    if (done) {
      readoutEl.textContent = `${beacon.id} // ${beacon.label}\nЗАТУХАНИЕ: ${beacon.db} dB\nСКЛОНЕНИЕ: ${beacon.declination}\nАЗИМУТНЫЙ ОРИЕНТИР: ${String(beacon.az).padStart(3, '0')}°`;
    } else {
      readoutEl.textContent = `${beacon.id} // ПОТОК ЗАШУМЛЁН\nВыполните настройку и снимите сигнал.`;
    }
    renderBeaconButtons();
    renderCalibUI(beacon);
    drawPlot();
    drawMap();
  };

  const renderBeaconButtons = () => {
    const captured = stationCaptures(s, station);
    beaconsHost.innerHTML = '';
    station.beacons.forEach((b) => {
      const done = captured.includes(b.id);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `beacon ${s.selectedBeacon === b.id ? 'selected' : ''} ${done ? 'captured' : ''}`;
      btn.innerHTML = `${b.id}<br><span class="tiny muted">${done ? `${b.db} dB · АЗ ${String(b.az).padStart(3, '0')}°` : 'ЗАШУМЛЁН'}</span>`;
      btn.onclick = () => selectBeacon(b);
      beaconsHost.appendChild(btn);
    });
  };

  captureBtn.onclick = () => {
    const beacon = station.beacons.find((b) => b.id === s.selectedBeacon);
    if (!beacon) return;
    const spec = BEACON_TUNING_SPECS[beacon.id];
    if (spec.clue && !s.archiveRead.includes(spec.clue)) {
      captureStatus.textContent = '[ СНАЧАЛА ПРОЧТИТЕ СООТВЕТСТВУЮЩУЮ ЗАПИСЬ В АРХИВЕ ]';
      return;
    }

    if (spec.mode === 'sweep') {
      const tr = sweepTrack.getBoundingClientRect();
      const sb = sweepBar.getBoundingClientRect();
      const pos = ((sb.left + sb.width / 2 - tr.left) / tr.width) * 100;
      const winLeft = Math.max(0, Math.min(100 - station.windowWidth, beacon.window - station.windowWidth / 2));
      if (pos < winLeft || pos > winLeft + station.windowWidth) {
        captureStatus.textContent = `ПРОМАХ (${Math.round(pos)}%) // ДОЖДИТЕСЬ ЗЕЛЁНОГО ОКНА`;
        audio.tone(190, 0.14, 'sawtooth');
        return;
      }
    } else if (!checkCalib(beacon)) {
      captureStatus.textContent = 'НАСТРОЙКА НЕ СОШЛАСЬ // СВЕРЬТЕСЬ С АРХИВОМ И ПОВТОРИТЕ';
      audio.tone(190, 0.14, 'sawtooth');
      return;
    }

    const list = stationCaptures(s, station);
    if (!list.includes(beacon.id)) list.push(beacon.id);
    if (station.id === 'ps12' && !s.beacons.includes(beacon.id)) s.beacons.push(beacon.id);
    store.addLog(`ПЕЛЕНГАТОР // СНЯТ МАЯК ${beacon.id} (${station.id.toUpperCase()})`);
    audio.tone(920, 0.14);
    store.save();
    updateProgress();
    selectBeacon(beacon);
    bus.emit('ui:refresh');
  };

  container.querySelector('#termDecodeBtn').onclick = () => {
    const count = stationCaptureCount(s, station);
    const az = Number(azInput.value);
    const dec = decoderEl.value;
    if (count < station.beacons.length || az !== station.azimuth || !station.decoder.includes(dec)) {
      resultEl.className = 'notice warning tiny';
      resultEl.textContent = `СВЕДЕНИЕ НЕ ПРИНЯТО // СНЯТО ${count}/3 · АЗИМУТ ${az}° (НУЖЕН ${station.azimuth}°) · ДЕКОДЕР ${station.decoder.join('/')}`;
      audio.tone(170, 0.2, 'square');
      return;
    }
    s.stationDecoded[station.id] = true;
    if (station.id === 'ps12') s.radarSolved = true;
    recalculateClearance(s);
    evaluateDailyTasks();
    resultEl.className = 'notice good tiny';
    resultEl.textContent = `[ ПЕЛЕНГ СВЕДЁН // ${station.name} ] ПЕРЕНЕСИТЕ АЗИМУТЫ МАЯКОВ В ТРИАНГУЛЯТОР И ВЫПОЛНИТЕ ПРОТОКОЛ В КОНТРОЛЬНОЙ СХЕМЕ.`;
    store.addLog(`ПЕЛЕНГ СТАНЦИИ ${station.id.toUpperCase()} СВЕДЁН`);
    audio.tone(990, 0.18);
    store.save();
    updateProgress();
    bus.emit('ui:refresh');
  };

  const updateProgress = () => {
    const count = stationCaptureCount(s, station);
    const dec = !!s.stationDecoded[station.id];
    container.querySelector('#radStep1').className = `radar-step ${count === 3 ? 'done' : 'active'}`;
    container.querySelector('#radStep2').className = `radar-step ${dec ? 'done' : count === 3 ? 'active' : ''}`;
    container.querySelector('#radStep3').className = `radar-step ${dec ? 'done' : count === 3 ? 'active' : ''}`;
    resultEl.textContent = dec
      ? `[ ПЕЛЕНГ ${station.id.toUpperCase()} СВЕДЁН ] Откройте Триангулятор и Контрольную схему.`
      : `СНЯТО МАЯКОВ: ${count}/3 // Целевой азимут станции: ${String(station.azimuth).padStart(3, '0')}°, формат: ${station.decoder.join('/')}`;
  };

  renderBeaconButtons();
  updateProgress();
  drawPlot();
  drawMap();
  const initialBeacon = station.beacons.find((b) => b.id === s.selectedBeacon) || station.beacons[0];
  if (initialBeacon) selectBeacon(initialBeacon);
}
