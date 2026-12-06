import { store } from '../../core/state.js';
import { bus } from '../../core/eventBus.js';
import { audio } from '../../core/audio.js';
import { PROFILES } from '../../data/loreData.js';
import {
  effectiveSyncValues,
  profileKeyForPoint,
  recalculateClearance,
  selectedPoint
} from '../../systems/kkoLogic.js';
import { evaluateDailyTasks } from '../../systems/timeSystem.js';
import { drawGrid } from '../canvasUtils.js';

export function renderS04Terminal(container) {
  const s = store.get();

  container.innerHTML = `
    <div class="split">
      <div class="panel">
        <div class="eyebrow">МОДУЛЬ С-04 // ВОЛНОВОЙ СИНХРОНИЗАТОР</div>
        <h3>Настройка сопряжённых каналов α / β / γ</h3>
        <div id="s04NoCarrier" class="mono-box" style="text-align:center;padding:28px">[ НЕТ НЕСУЩЕЙ // ВЫБЕРИТЕ ТОЧКУ И ЗАГРУЗИТЕ ПРОФИЛЬ ]</div>
        <div id="s04Active" class="hidden">
          <canvas id="s04WaveCanvas" width="880" height="320"></canvas>
          <div id="s04Controls" class="grid3" style="margin-top:8px"></div>
          <div class="grid3" style="margin-top:10px">
            <div class="metric">КАНАЛ I <strong id="s04Acc0">0%</strong><span id="s04Eff0" class="effective"></span></div>
            <div class="metric">КАНАЛ II <strong id="s04Acc1">0%</strong><span id="s04Eff1" class="effective"></span></div>
            <div class="metric">КАНАЛ III <strong id="s04Acc2">0%</strong><span id="s04Eff2" class="effective"></span></div>
          </div>
          <div class="row" style="margin-top:12px">
            <div>ИНДЕКС РЕЗОНАНСА: <strong id="s04Resonance" class="signal">0%</strong></div>
            <button type="button" id="s04BeatBtn">[ АКУСТИЧЕСКИЙ КОНТРОЛЬ БИЕНИЙ ]</button>
          </div>
          <div id="s04SyncResult" class="notice tiny" style="margin-top:10px">СИГНАЛ НЕ СИНХРОНИЗИРОВАН</div>
          <div id="s04Package" class="panel hidden" style="margin-top:10px">
            <div class="eyebrow">ПАКЕТ ТЕЛЕМЕТРИИ // РАСШИФРОВАН</div>
            <h3 id="s04PkgTitle"></h3>
            <div id="s04PkgText" class="mono-box tiny"></div>
          </div>
        </div>
      </div>

      <div class="panel">
        <div class="eyebrow">КАРТОТЕКА РГП-7 // ВЫБОР НЕСУЩЕЙ</div>
        <h3>Профиль опорной точки</h3>
        <label class="tiny muted">ТОЧКА ИЗ РГП-7
          <select id="s04PointSelect"></select>
        </label>
        <div class="actions">
          <button type="button" id="s04LoadBtn">[ ЗАГРУЗИТЬ ПРОФИЛЬ НЕСУЩЕЙ ]</button>
        </div>
        <div class="mono-box tiny" style="margin-top:12px">
Взаимная индукция каналов:
Δβ = +0.6 · Δα
Δγ = −0.8 · Δβ
Δα_корр = +0.2 · Δβ
Δβ_корр = +0.4 · Δγ
Добейтесь точности ≥95% на каждом канале.
        </div>
      </div>
    </div>
  `;

  const sel = container.querySelector('#s04PointSelect');
  const noCarrier = container.querySelector('#s04NoCarrier');
  const activeBox = container.querySelector('#s04Active');
  const waveCanvas = container.querySelector('#s04WaveCanvas');
  const controlsHost = container.querySelector('#s04Controls');
  const beatBtn = container.querySelector('#s04BeatBtn');

  sel.innerHTML = '<option value="">-- ВЫБЕРИТЕ ТОЧКУ --</option>';
  s.registeredPoints.forEach((pt) => {
    const opt = document.createElement('option');
    opt.value = pt.id;
    opt.textContent = `${pt.label} // ${pt.lat} / ${pt.lon}`;
    sel.appendChild(opt);
  });
  sel.value = s.pointSelections.s04 || '';

  sel.onchange = () => {
    s.pointSelections.s04 = sel.value;
    s.carrier = '';
    s.syncTargets = [];
    noCarrier.classList.remove('hidden');
    activeBox.classList.add('hidden');
    store.save();
  };

  const drawWaves = () => {
    if (!s.carrier || !s.syncTargets?.length) return;
    const c = waveCanvas.getContext('2d');
    const w = waveCanvas.width;
    const h = waveCanvas.height;
    drawGrid(c, w, h, 44);
    const vals = effectiveSyncValues(s.syncValues);
    const names = ['α / НЕСУЩАЯ 50 Гц', 'β / СТОЯЧАЯ ГАРМОНИКА', 'γ / ФАЗОВЫЙ КОМПЕНСАТОР'];

    for (let i = 0; i < 3; i++) {
      const y = 55 + i * 100;
      const freq = 0.023 + i * 0.007;
      const amp = 28 + i * 3;
      c.setLineDash([5, 6]);
      c.strokeStyle = 'rgba(255,183,77,.45)';
      c.lineWidth = 2;
      c.beginPath();
      for (let x = 0; x < w; x++) {
        const yy = y + Math.sin(x * freq + i) * amp;
        if (x === 0) c.moveTo(x, yy);
        else c.lineTo(x, yy);
      }
      c.stroke();
      c.setLineDash([]);

      const val = vals[i];
      const delta = (val - s.syncTargets[i]) * 0.065;
      c.strokeStyle = i === 2 ? '#ff6b2b' : '#ffb74d';
      c.beginPath();
      for (let x = 0; x < w; x++) {
        const yy = y + Math.sin(x * freq + i + delta) * amp * (0.65 + val / 180);
        if (x === 0) c.moveTo(x, yy);
        else c.lineTo(x, yy);
      }
      c.stroke();
      c.fillStyle = '#c6a674';
      c.font = '11px monospace';
      c.fillText(names[i], 12, y - 34);
    }
  };

  const updateMetrics = () => {
    if (!s.carrier || !s.syncTargets?.length) return;
    const vals = effectiveSyncValues(s.syncValues);
    const acc = vals.map((v, i) => Math.max(0, 100 - Math.abs(v - s.syncTargets[i]) * 4));
    acc.forEach((v, i) => {
      container.querySelector(`#s04Acc${i}`).textContent = `${Math.round(v)}%`;
      container.querySelector(`#s04Eff${i}`).textContent = `ЭФФ: ${vals[i].toFixed(1)}`;
    });
    const overall = Math.round(acc.reduce((a, b) => a + b, 0) / 3);
    const resEl = container.querySelector('#s04Resonance');
    resEl.textContent = `${overall}%`;
    resEl.className = overall > 94 ? 'good' : 'signal';

    const error = vals.reduce((a, v, i) => a + Math.abs(v - s.syncTargets[i]), 0) / 3;
    audio.updateBeat(error);

    const key = s.carrier === 'EXP-01' ? 'exp' : s.carrier === 'ANOM-04' ? 'anom' : 'core';
    const resBox = container.querySelector('#s04SyncResult');
    const pkgBox = container.querySelector('#s04Package');
    if (acc.every((v) => v >= 95)) {
      if (!s.syncSolved[key]) {
        s.syncSolved[key] = true;
        recalculateClearance(s);
        evaluateDailyTasks();
        store.addLog(`С-04 // СИНХРОНИЗАЦИЯ ЗАВЕРШЕНА: ${s.carrier}`);
        audio.tone(1040, 0.22);
        store.save();
        bus.emit('ui:refresh');
      }
      resBox.className = 'notice good tiny';
      resBox.textContent = '[ СИНХРОНИЗАЦИЯ ЗАВЕРШЕНА // ТЕЛЕМЕТРИЯ РАСШИФРОВАНА ]';
      pkgBox.classList.remove('hidden');
      container.querySelector('#s04PkgTitle').textContent = s.carrier;
      container.querySelector('#s04PkgText').textContent = PROFILES[key].text;
    } else {
      resBox.className = 'notice tiny';
      resBox.textContent = `БИЕНИЯ: ${100 - overall}% // ДОБЕЙТЕСЬ ≥95% НА ВСЕХ 3 КАНАЛАХ`;
      pkgBox.classList.toggle('hidden', !s.syncSolved[key]);
    }
    drawWaves();
  };

  const buildSliders = () => {
    controlsHost.innerHTML = '';
    ['КАНАЛ I (α)', 'КАНАЛ II (β)', 'КАНАЛ III (γ)'].forEach((name, i) => {
      const div = document.createElement('div');
      div.className = 'control';
      div.innerHTML = `
        <label class="tiny">${name}<b id="s04Val${i}">${Math.round(s.syncValues[i])}</b></label>
        <div class="range-buttons">
          <button type="button" data-d="-1">−1</button>
          <input type="range" min="0" max="100" step="1" value="${Math.round(s.syncValues[i])}">
          <button type="button" data-d="1">+1</button>
        </div>
      `;
      const slider = div.querySelector('input');
      const setVal = (nv) => {
        s.syncValues[i] = Math.max(0, Math.min(100, nv));
        slider.value = Math.round(s.syncValues[i]);
        div.querySelector(`#s04Val${i}`).textContent = Math.round(s.syncValues[i]);
        store.save();
        updateMetrics();
      };
      slider.oninput = (e) => setVal(Number(e.target.value));
      div.querySelectorAll('button').forEach((b) => {
        b.onclick = () => setVal(s.syncValues[i] + Number(b.dataset.d));
      });
      controlsHost.appendChild(div);
    });
  };

  const loadCarrier = () => {
    const pt = selectedPoint(s, 's04');
    const key = profileKeyForPoint(pt);
    const prof = key ? PROFILES[key] : null;
    if (!pt || !prof || !prof.available(s)) {
      s.carrier = '';
      s.syncTargets = [];
      noCarrier.classList.remove('hidden');
      noCarrier.textContent = '[ ПРОФИЛЬ НЕДОСТУПЕН // ВЫБЕРИТЕ ПОДТВЕРЖДЁННУЮ ТОЧКУ ИЗ РГП-7 ]';
      activeBox.classList.add('hidden');
      return;
    }
    s.carrier = prof.id;
    s.syncTargets = prof.targets.slice();
    noCarrier.classList.add('hidden');
    activeBox.classList.remove('hidden');
    buildSliders();
    updateMetrics();
    store.addLog(`С-04 // ЗАГРУЖЕНА НЕСУЩАЯ: ${prof.id}`);
    audio.tone(620, 0.12);
    store.save();
  };

  container.querySelector('#s04LoadBtn').onclick = loadCarrier;
  beatBtn.onclick = () => {
    if (!s.carrier) return;
    const vals = effectiveSyncValues(s.syncValues);
    const err = vals.reduce((a, v, i) => a + Math.abs(v - s.syncTargets[i]), 0) / 3;
    const on = audio.toggleBeat(err);
    beatBtn.textContent = on ? '[ ОСТАНОВИТЬ БИЕНИЯ ]' : '[ АКУСТИЧЕСКИЙ КОНТРОЛЬ БИЕНИЙ ]';
  };

  if (s.carrier && s.pointSelections.s04) {
    loadCarrier();
  }
}
