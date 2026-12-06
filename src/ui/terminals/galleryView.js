import { store } from '../../core/state.js';
import { audio } from '../../core/audio.js';
import { GALLERY_CAPTIONS } from '../../data/loreData.js';

function drawPhoto(c, index, negative) {
  const x = c.getContext('2d');
  const w = c.width;
  const h = c.height;
  x.fillStyle = '#090b0d';
  x.fillRect(0, 0, w, h);
  x.strokeStyle = '#82633d';
  x.lineWidth = 2;
  x.strokeRect(15, 15, w - 30, h - 30);

  if (index === 0) {
    x.fillStyle = '#4a3321';
    x.fillRect(90, 45, 95, 150);
    x.fillStyle = '#ffb74d';
    x.beginPath();
    x.ellipse(138, 80, 40, 26, 0, 0, Math.PI * 2);
    x.fill();
    x.strokeStyle = '#ffb74d';
    x.beginPath();
    x.moveTo(138, 106);
    x.lineTo(138, 205);
    x.stroke();
  } else if (index === 1) {
    x.fillStyle = '#282521';
    x.fillRect(25, 145, 250, 42);
    x.strokeStyle = '#ffb74d';
    x.strokeRect(115, 45, 90, 90);
    x.beginPath();
    x.arc(160, 88, 26, 0, Math.PI * 2);
    x.stroke();
    x.fillStyle = '#ffb74d';
    x.fillText('220V', 130, 95);
  } else if (index === 2) {
    x.strokeStyle = '#82633d';
    for (let i = 0; i < 5; i++) {
      x.beginPath();
      x.moveTo(10, 110 + i * 16);
      x.lineTo(300, 80 + i * 20);
      x.stroke();
    }
    x.fillStyle = '#34291b';
    x.fillRect(215, 80, 48, 110);
    x.strokeStyle = '#ffb74d';
    x.strokeRect(225, 112, 25, 48);
  } else {
    x.fillStyle = '#111';
    x.fillRect(50, 40, 220, 150);
    x.strokeStyle = '#ff6b2b';
    x.strokeRect(50, 40, 220, 150);
    x.strokeStyle = '#ffb74d';
    x.beginPath();
    for (let i = 0; i < 210; i++) {
      const y = 110 + Math.sin(i * 0.11) * 28;
      if (i === 0) x.moveTo(55 + i, y);
      else x.lineTo(55 + i, y);
    }
    x.stroke();
  }

  x.fillStyle = '#d5b17b';
  x.font = '12px monospace';
  if (negative) {
    x.fillText(['ТИХО ≠ НЕТ СИГНАЛА', 'ПИТАНИЕ 220V / ФАЗА?', '042° — НЕ ДОРОГА', 'ИСКРА: 3.650 MHz'][index], 25, 220);
  } else {
    x.fillText(`КАДР 0${index + 1} // ${['1987', '220V', '042°', '3.650'][index]}`, 25, 220);
  }
}

export function renderGalleryTerminal(container) {
  const s = store.get();

  container.innerHTML = `
    <div class="row" style="margin-bottom:10px">
      <div>
        <div class="eyebrow">ФОТОЛАБОРАТОРИЯ // АРТЕФАКТЫ</div>
        <h3>Материалы осмотра</h3>
      </div>
      <label class="tiny"><input id="termNegToggle" type="checkbox" ${s.galleryNegative ? 'checked' : ''}> [ ВКЛЮЧИТЬ НЕГАТИВ ]</label>
    </div>
    <div id="termGalleryGrid" class="gallery ${s.galleryNegative ? 'negative' : ''}"></div>
    ${s.cameras.sightings.length ? `
      <div class="line"></div>
      <div class="eyebrow">ЗАФИКСИРОВАННЫЕ КАДРЫ ВИДЕОНАБЛЮДЕНИЯ (${s.cameras.sightings.length})</div>
      <div class="mono-box tiny">${s.cameras.sightings.map((sg) => `Д${sg.day} · ${sg.camId.toUpperCase()} — ${sg.label}`).join('\n')}</div>
    ` : ''}
  `;

  const gridEl = container.querySelector('#termGalleryGrid');
  GALLERY_CAPTIONS.forEach((cap, idx) => {
    const art = document.createElement('article');
    art.className = 'photo';
    art.innerHTML = `<canvas width="320" height="240"></canvas><div class="tiny">${cap.toUpperCase()}</div>`;
    gridEl.appendChild(art);
    drawPhoto(art.querySelector('canvas'), idx, s.galleryNegative);
  });

  container.querySelector('#termNegToggle').onchange = (e) => {
    s.galleryNegative = e.target.checked;
    gridEl.classList.toggle('negative', s.galleryNegative);
    gridEl.querySelectorAll('canvas').forEach((c, idx) => drawPhoto(c, idx, s.galleryNegative));
    audio.relayClick();
    store.addLog(s.galleryNegative ? 'ФОТОАРХИВ // ВКЛЮЧЁН НЕГАТИВНЫЙ ФИЛЬТР' : 'ФОТОАРХИВ // ОБЫЧНЫЙ СПЕКТР');
    store.save();
  };
}
