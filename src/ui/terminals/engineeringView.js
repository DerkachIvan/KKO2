import { store } from '../../core/state.js';
import { drawGrid } from '../canvasUtils.js';

export function renderEngineeringTerminal(container) {
  const s = store.get();
  if (s.clearanceLevel < 3) {
    container.innerHTML = `<div class="notice warning">СХЕМА ПОДСТАНЦИИ №0 ИЗОЛИРОВАНА // ТРЕБУЕТСЯ УРОВЕНЬ ДОПУСКА 3 / 3.</div>`;
    return;
  }

  container.innerHTML = `
    <div class="eyebrow">ПОДСТАНЦИЯ №0 // СХЕМА СОЕДИНЕНИЙ</div>
    <h3>Структурная блок-схема передачи сигнала</h3>
    <div class="blockchain" style="margin:12px 0">
      <div class="block cut">ЛЭП-110<br>[ОБРЕЗ]</div><span class="arrow">→</span>
      <div class="block">ТОРОИДАЛЬНЫЙ<br>КОНТУР</div><span class="arrow">→</span>
      <div class="block">СТАБИЛИЗАТОР<br>50.0 Гц</div><span class="arrow">→</span>
      <div class="block">КУПОЛ<br>7.2 КМ</div>
    </div>
    <canvas id="termEngCanvas" width="880" height="260"></canvas>
    <p class="tiny muted" style="margin-top:8px">ЧЕРТЁЖ ВЫПОЛНЕН ПО ВОССТАНОВЛЕННОМУ ЛИСТУ СЕРИИ Э-0 // СЛОЙ ДОПУСКА: ВНУТРЕННИЙ</p>
  `;

  const c = container.querySelector('#termEngCanvas').getContext('2d');
  const w = 880;
  const h = 260;
  drawGrid(c, w, h, 40);
  const boxes = [
    [35, 80, 160, 72, 'ЛЭП-110 // ОБРЕЗ'],
    [255, 80, 175, 72, 'ТОРОИДАЛЬНЫЙ КОНТУР'],
    [490, 80, 175, 72, 'СТАБИЛИЗАТОР 50.0 Гц'],
    [720, 80, 130, 72, 'КУПОЛ 7.2 КМ']
  ];
  c.lineWidth = 2;
  boxes.forEach((b, i) => {
    c.strokeStyle = i === 0 ? '#f87171' : '#ffb74d';
    c.strokeRect(b[0], b[1], b[2], b[3]);
    c.fillStyle = i === 0 ? '#f87171' : '#e6c997';
    c.font = '11px monospace';
    c.fillText(b[4], b[0] + 8, b[1] + 40);
    if (i < 3) {
      c.strokeStyle = '#ff6b2b';
      c.beginPath();
      c.moveTo(b[0] + b[2], b[1] + 36);
      c.lineTo(boxes[i + 1][0], b[1] + 36);
      c.stroke();
    }
  });
  c.fillStyle = '#8a765d';
  c.font = '11px monospace';
  c.fillText(`СИГНАЛ: 50.00 Hz · ПЕРИМЕТР: 7.2 km · ФАЗА: ${s.zeroPhase ? 'НУЛЕВАЯ' : 'ОЖИДАНИЕ'}`, 35, 210);
}
