import { store } from '../../core/state.js';
import { bus } from '../../core/eventBus.js';
import { audio } from '../../core/audio.js';
import { evaluateDailyTasks } from '../../systems/timeSystem.js';
import { drawFrequencyWave, drawGrid } from '../canvasUtils.js';

export function renderWaterfallTerminal(container) {
  const s = store.get();

  container.innerHTML = `
    <div class="eyebrow">АРХИВ СИГНАЛОВ // ПОЛОСА 3.650 МГц</div>
    <h3>Спектрограмма «Водопад»</h3>
    <canvas id="termAudioWave" width="880" height="170"></canvas>
    <canvas id="termWaterfall" width="880" height="300" style="margin-top:8px"></canvas>
    <div class="row" style="margin-top:10px">
      <span class="tiny muted">НЕСУЩАЯ: 3.650 MHz // CW ТЕЛЕМЕТРИЯ</span>
      <div class="actions" style="margin-top:0">
        <button type="button" id="wfPlayBtn">[ ПРОСЛУШАТЬ 3.650 МГц ]</button>
        <button type="button" id="wfRevealBtn">[ ПРОЯВИТЬ СКРЫТЫЙ СЛОЙ ]</button>
      </div>
    </div>
    <div id="wfClue" class="notice ${s.seenWaterfall ? '' : 'hidden'}" style="margin-top:10px">
      ПИКТОГРАММА СИГНАЛА // ШИФР СПЕКТРА: <b>87.2.4 / 24.3.7 / 87.5.1</b> //
      ПРОВЕРЬТЕ ТРИ ЗАПИСИ: <b>ЛИСТОК 00-А / ОТЧЁТ ANOM-04 / ВТОРАЯ КОПИЯ КРАВЦОВА</b>
    </div>
  `;

  const waveC = container.querySelector('#termAudioWave');
  const wfC = container.querySelector('#termWaterfall');
  const clueBox = container.querySelector('#wfClue');

  const drawWf = (reveal) => {
    const c = wfC.getContext('2d');
    const w = wfC.width;
    const h = wfC.height;
    drawGrid(c, w, h, 30);
    for (let y = 8; y < h; y += 8) {
      for (let x = 0; x < w; x += 8) {
        const v = Math.sin(x * 0.035 + y * 0.09) * Math.cos(x * 0.011 - y * 0.03);
        if (v > 0.68) {
          c.fillStyle = `rgba(255,${90 + Math.floor((v + 0.3) * 120)},55,${0.15 + (v - 0.68) * 1.3})`;
          c.fillRect(x, y, 5, 4);
        }
      }
    }
    c.fillStyle = '#8a765d';
    c.font = '11px monospace';
    c.fillText('3.650 MHz // WATERFALL / CW', 12, 18);

    if (reveal) {
      c.strokeStyle = '#ffb74d';
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(w * 0.44, h * 0.72);
      c.lineTo(w * 0.5, h * 0.25);
      c.lineTo(w * 0.56, h * 0.72);
      c.moveTo(w * 0.46, h * 0.58);
      c.lineTo(w * 0.54, h * 0.58);
      c.stroke();
      c.fillStyle = '#ffb74d';
      c.font = '18px monospace';
      c.fillText('0', w * 0.493, h * 0.83);
      c.font = '12px monospace';
      c.fillText('87.2.4 / 24.3.7 / 87.5.1', w * 0.37, h * 0.94);
    }
  };

  drawFrequencyWave(waveC, 'АРХИВ // НЕСУЩАЯ 3.650 МГц', 7.3, '#ff6b2b', 0);
  drawWf(s.seenWaterfall);

  container.querySelector('#wfPlayBtn').onclick = () => {
    audio.tone(250, 0.25, 'sine', 0.04);
    setTimeout(() => audio.tone(500, 0.18, 'triangle', 0.03), 260);
  };

  container.querySelector('#wfRevealBtn').onclick = () => {
    s.seenWaterfall = true;
    clueBox.classList.remove('hidden');
    drawWf(true);
    evaluateDailyTasks();
    store.addLog('СПЕКТРОГРАММА 3.650 МГц // СКРЫТЫЙ СЛОЙ ПРОЯВЛЕН');
    audio.tone(760, 0.18);
    store.save();
    bus.emit('ui:refresh');
  };
}
