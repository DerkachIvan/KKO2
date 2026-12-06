import { store } from '../../core/state.js';
import { bus } from '../../core/eventBus.js';
import { audio } from '../../core/audio.js';
import { RADIO_SIGNALS } from '../../data/signalsData.js';
import { WORLD_NOTES } from '../../data/notesData.js';
import {
  angularDistance,
  archiveDownloadedSignal,
  findBestTunedSignal,
  getAvailableSignals,
  getSignalDownloadStatus,
  markSignalVerifiedToday,
  startSignalDownload
} from '../../systems/signalSystem.js';
import { getAntennaInfo, isEquipmentOperational } from '../../systems/equipmentSystem.js';
import { drawGrid } from '../canvasUtils.js';

export function renderRadioScannerTerminal(container) {
  if (container._onScannerTick) {
    bus.off('time:tick', container._onScannerTick);
    container._onScannerTick = null;
  }

  const s = store.get();
  const avail = getAvailableSignals();
  const srvOk = isEquipmentOperational('server_rack');
  const antOk = isEquipmentOperational('antenna_array');
  const antInfo = getAntennaInfo(s);
  const foundNotes = (s.world.foundNotes || []).map((id) => WORLD_NOTES[id]).filter(Boolean);

  container.innerHTML = `
    <div class="split">
      <div class="panel">
        <div class="eyebrow">РАДИОРУБКА // СЛЕПОЙ СКАНЕР 1.000 – 5.000 МГц</div>
        <h3>Поиск и захват несущих</h3>
        <canvas id="scanSpectrum" width="760" height="210"></canvas>
        <p class="tiny muted">Высота всплесков на панораме зависит от поляризации и азимута антенн, а качество захвата (SNR) — также от юстировки мачт на Антенном поле.</p>

        <div class="grid3" style="margin-top:10px">
          <label class="tiny">ЧАСТОТА, МГц
            <input id="scanFreq" type="range" min="1.00" max="5.00" step="0.01" value="${s.signals.freq.toFixed(2)}">
            <output id="scanFreqOut" class="amber-val">${s.signals.freq.toFixed(2)} МГц</output>
          </label>
          <label class="tiny">АЗИМУТ АНТЕНН, °
            <input id="scanAz" type="range" min="0" max="359" step="1" value="${s.signals.antennaAzimuth}">
            <output id="scanAzOut" class="amber-val">${String(s.signals.antennaAzimuth).padStart(3, '0')}°</output>
          </label>
          <label class="tiny">ПОЛЯРИЗАЦИЯ
            <select id="scanPol">
              <option value="V" ${s.signals.polarization === 'V' ? 'selected' : ''}>V · ВЕРТИКАЛЬНАЯ</option>
              <option value="H" ${s.signals.polarization === 'H' ? 'selected' : ''}>H · ГОРИЗОНТАЛЬНАЯ</option>
              <option value="CIRC" ${s.signals.polarization === 'CIRC' ? 'selected' : ''}>CIRC · КРУГОВАЯ</option>
            </select>
          </label>
        </div>

        <div id="scanMatchBox" class="notice tiny" style="margin-top:10px"></div>

        <div class="actions">
          <button type="button" id="btnStartDl">[ ЗАХВАТИТЬ И ЗАГРУЗИТЬ ]</button>
          <button type="button" id="btnListenSample">[ ПРОСЛУШАТЬ ЭФИР ]</button>
        </div>

        <div id="dlProgressBox" class="mono-box tiny ${s.signals.activeDownload ? '' : 'hidden'}" style="margin-top:10px"></div>
      </div>

      <div class="panel">
        <div class="eyebrow">РАДИОЖУРНАЛ ОПЕРАТОРА</div>
        <h3>Загруженные пакеты (${s.signals.downloadedIds.length})</h3>
        <div class="tiny muted" style="margin-bottom:8px">
          Серверная: <span id="scanSrvInfo">${srvOk.ok ? `НОРМА (${Math.round(s.equipment.server_rack.temp)}°C)` : srvOk.reason}</span><br>
          Мачты А1–А3: <span id="scanAntInfo">${antOk.ok ? `ЮСТИРОВКА ${antInfo.alignment}%` : antOk.reason}</span>
        </div>
        <div id="scanDownloadedList"></div>
        <div class="line"></div>
        <div class="eyebrow">НАЙДЕННЫЕ БУМАГИ ОПЕРАТОРОВ (${foundNotes.length})</div>
        <div id="scanFoundNotes" class="tiny" style="margin-top:6px">
          ${foundNotes.length
            ? foundNotes.map((n) => `<div class="doc"><b>${n.title}</b><p class="tiny">${n.text}</p></div>`).join('')
            : '<p class="muted">Найденных бумаг пока нет. Осматривайте столы, шкафы и внешние посты.</p>'}
        </div>
      </div>
    </div>
  `;

  const specCanvas = container.querySelector('#scanSpectrum');
  const freqIn = container.querySelector('#scanFreq');
  const azIn = container.querySelector('#scanAz');
  const polIn = container.querySelector('#scanPol');
  const freqOut = container.querySelector('#scanFreqOut');
  const azOut = container.querySelector('#scanAzOut');
  const matchBox = container.querySelector('#scanMatchBox');
  const dlBtn = container.querySelector('#btnStartDl');
  const dlBox = container.querySelector('#dlProgressBox');
  const srvInfoEl = container.querySelector('#scanSrvInfo');
  const antInfoEl = container.querySelector('#scanAntInfo');

  const drawSpectrum = () => {
    const c = specCanvas.getContext('2d');
    const w = specCanvas.width;
    const h = specCanvas.height;
    drawGrid(c, w, h, 38);

    const { alignment } = getAntennaInfo(s);
    const antScale = 0.45 + 0.55 * (alignment / 100);

    c.strokeStyle = 'rgba(74,222,128,.55)';
    c.lineWidth = 1.5;
    c.beginPath();
    for (let x = 0; x < w; x += 4) {
      const f = 1 + (x / w) * 4;
      let peak = 0;
      avail.forEach((sig) => {
        const dist = Math.abs(f - sig.freq);
        if (dist < 0.085) {
          const azFactor = Math.max(0.18, 1 - angularDistance(s.signals.antennaAzimuth, sig.azimuth) / 60);
          const polFactor = s.signals.polarization === sig.polarization ? 1 : 0.4;
          const strength = (1 - dist / 0.085) * 115 * azFactor * polFactor * antScale;
          peak = Math.max(peak, strength);
        }
      });
      const y = h - 26 - peak - Math.random() * 14;
      if (x === 0) c.moveTo(x, y);
      else c.lineTo(x, y);
    }
    c.stroke();

    c.fillStyle = '#8a765d';
    c.font = '10px monospace';
    [1, 2, 3, 4, 5].forEach((m) => {
      const x = ((m - 1) / 4) * (w - 30) + 15;
      c.fillText(`${m}.0 МГц`, x - 14, h - 8);
    });

    const cx = ((s.signals.freq - 1) / 4) * (w - 30) + 15;
    c.strokeStyle = '#ff6b2b';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(cx, 10);
    c.lineTo(cx, h - 20);
    c.stroke();
  };

  const refreshMatch = () => {
    freqOut.textContent = `${s.signals.freq.toFixed(2)} МГц`;
    azOut.textContent = `${String(s.signals.antennaAzimuth).padStart(3, '0')}°`;

    const curSrv = isEquipmentOperational('server_rack');
    const curAnt = isEquipmentOperational('antenna_array');
    const curAntInfo = getAntennaInfo(s);
    if (srvInfoEl) {
      srvInfoEl.textContent = curSrv.ok ? `НОРМА (${Math.round(s.equipment.server_rack.temp)}°C)` : curSrv.reason;
    }
    if (antInfoEl) {
      antInfoEl.textContent = curAnt.ok ? `ЮСТИРОВКА ${curAntInfo.alignment}%` : curAnt.reason;
    }

    const { signal, snr } = findBestTunedSignal();
    const antHint = curAntInfo.alignment < 80 ? ` (мачты ${curAntInfo.alignment}% снижают приём)` : '';
    if (signal && snr >= 75) {
      matchBox.className = 'notice good tiny';
      matchBox.textContent = `[ ЗАХВАТ ${snr}% ] ОБНАРУЖЕНА НЕСУЩАЯ: ${signal.code} (${signal.sizeMb} МБ) — ГОТОВО К АВТОЗАГРУЗКЕ`;
      dlBtn.disabled = false;
      dlBtn.dataset.sigId = signal.id;
    } else if (signal && snr >= 35) {
      matchBox.className = 'notice tiny';
      matchBox.textContent = `СЛАБЫЙ СЛЕД В ЭФИРЕ (${snr}%)${antHint} // Подстройте частоту, поляризацию и азимут до ≥75%.`;
      dlBtn.disabled = true;
    } else {
      matchBox.className = 'notice tiny';
      matchBox.textContent = `ЭФИРНЫЙ ШУМ (${snr}%)${antHint} // Перемещайте частоту, меняйте поляризацию и поворачивайте антенну.`;
      dlBtn.disabled = true;
    }

    const dlStatus = getSignalDownloadStatus(s);
    if (dlStatus) {
      const d = dlStatus.active;
      const pct = Math.min(100, Math.round((d.progress / d.total) * 100));
      dlBox.classList.remove('hidden');
      if (dlStatus.pausedReason) {
        dlBox.textContent = `АВТОЗАГРУЗКА НА ПАУЗЕ (${dlStatus.sig ? dlStatus.sig.code : d.id}) // ${d.progress.toFixed(1)} / ${d.total} МБ (${pct}%)\nПРИЧИНА: ${dlStatus.pausedReason}`;
      } else {
        const remMin = Math.max(1, Math.ceil((d.total - d.progress) / dlStatus.speedMbPerMin));
        dlBox.textContent = `АВТОЗАГРУЗКА: ${dlStatus.sig ? dlStatus.sig.code : d.id} // ${d.progress.toFixed(1)} / ${d.total} МБ (${pct}%)\nЗАХВАТ: ${dlStatus.snr}% · СКОРОСТЬ: ${dlStatus.speedMbPerMin.toFixed(2)} МБ/мин · ОСТАЛОСЬ ~${remMin} мин`;
      }
    } else {
      dlBox.classList.add('hidden');
    }
    drawSpectrum();
  };

  const renderDownloaded = () => {
    const dlHost = container.querySelector('#scanDownloadedList');
    if (!s.signals.downloadedIds.length) {
      dlHost.innerHTML = '<div class="tiny muted">Буфер пуст. Нащупайте несущую в эфире и запустите загрузку.</div>';
      return;
    }
    dlHost.innerHTML = '';
    s.signals.downloadedIds.forEach((id) => {
      const sig = RADIO_SIGNALS.find((x) => x.id === id);
      if (!sig) return;
      const archived = s.signals.archivedSignalIds.includes(id);
      const box = document.createElement('div');
      box.className = 'doc';
      box.innerHTML = `
        <div class="row">
          <strong>${sig.code} (${sig.freq.toFixed(2)} МГц · ${sig.polarization} · ${String(sig.azimuth).padStart(3, '0')}°)</strong>
          <span class="tiny ${sig.anomaly ? 'alarm' : 'good'}">${sig.anomaly ? 'АНОМАЛИЯ' : 'ШТАТНЫЙ'}</span>
        </div>
        <p class="tiny">${sig.transcript}</p>
        <div class="actions" style="margin-top:6px">
          <button type="button" class="play-sig">[ ПРОСЛУШАТЬ ]</button>
          <button type="button" class="arch-sig" ${archived ? 'disabled' : ''}>${archived ? '[ В АРХИВЕ ]' : '[ СОХРАНИТЬ В АРХИВ ]'}</button>
        </div>
      `;
      box.querySelector('.play-sig').onclick = () => audio.playSignalSample(sig);
      box.querySelector('.arch-sig').onclick = () => {
        archiveDownloadedSignal(sig.id);
        renderDownloaded();
      };
      dlHost.appendChild(box);
    });
  };

  freqIn.addEventListener('input', () => {
    s.signals.freq = Number(freqIn.value);
    refreshMatch();
  });
  azIn.addEventListener('input', () => {
    s.signals.antennaAzimuth = Number(azIn.value);
    refreshMatch();
  });
  polIn.addEventListener('change', () => {
    s.signals.polarization = polIn.value;
    store.save();
    refreshMatch();
  });

  dlBtn.onclick = () => {
    if (dlBtn.dataset.sigId) {
      startSignalDownload(dlBtn.dataset.sigId);
      refreshMatch();
    }
  };
  container.querySelector('#btnListenSample').onclick = () => {
    const { signal, snr } = findBestTunedSignal();
    if (signal && snr >= 55) {
      audio.playSignalSample(signal);
      markSignalVerifiedToday();
    } else {
      audio.playStaticBurst(0.35);
    }
  };

  let lastDownloadedCount = s.signals.downloadedIds.length;
  const onScannerTick = () => {
    if (!container.isConnected) {
      bus.off('time:tick', onScannerTick);
      container._onScannerTick = null;
      return;
    }
    refreshMatch();
    if (s.signals.downloadedIds.length !== lastDownloadedCount) {
      lastDownloadedCount = s.signals.downloadedIds.length;
      renderDownloaded();
    }
  };
  container._onScannerTick = onScannerTick;
  bus.on('time:tick', onScannerTick);

  refreshMatch();
  renderDownloaded();
}
