import { PROFILES } from '../data/loreData.js';
import { profileKeyForPoint } from '../systems/kkoLogic.js';

export function drawGrid(c, w, h, step = 40) {
  c.fillStyle = '#060809';
  c.fillRect(0, 0, w, h);
  c.strokeStyle = 'rgba(255,183,77,.12)';
  c.lineWidth = 1;
  for (let x = 0; x < w; x += step) {
    c.beginPath();
    c.moveTo(x, 0);
    c.lineTo(x, h);
    c.stroke();
  }
  for (let y = 0; y < h; y += step) {
    c.beginPath();
    c.moveTo(0, y);
    c.lineTo(w, y);
    c.stroke();
  }
}

export function drawFrequencyWave(canvas, label, cycles, color, phase = 0) {
  if (!canvas) return;
  const c = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  const mid = h * 0.54;
  drawGrid(c, w, h, 50);
  c.strokeStyle = 'rgba(255,183,77,.25)';
  c.beginPath();
  c.moveTo(0, mid);
  c.lineTo(w, mid);
  c.stroke();

  c.strokeStyle = color;
  c.shadowColor = color;
  c.shadowBlur = 10;
  c.lineWidth = 2;
  c.beginPath();
  for (let x = 0; x < w; x++) {
    const y = mid + Math.sin((x / w) * cycles * Math.PI * 2 + phase) * h * 0.28;
    if (x === 0) c.moveTo(x, y);
    else c.lineTo(x, y);
  }
  c.stroke();
  c.shadowBlur = 0;
  c.fillStyle = '#c6a674';
  c.font = '12px monospace';
  c.fillText(label, 12, 20);
  c.fillText('ВРЕМЯ →', w - 95, h - 12);
}

export function drawRegisteredPointMap(canvas, state, selectedDevice = 'manifest', pan = { x: 0, y: 0 }) {
  if (!canvas) return;
  const c = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  drawGrid(c, w, h, 32);

  c.save();
  c.beginPath();
  c.rect(0, 0, w, h);
  c.clip();
  c.translate(pan.x, pan.y);

  const hills = [
    [-35, 65, 58, 39, -0.18],
    [183, 75, 72, 48, 0.28],
    [450, 42, 61, 44, -0.12],
    [5, 286, 68, 46, 0.2],
    [275, 366, 87, 53, -0.25],
    [520, 285, 73, 48, 0.15]
  ];
  hills.forEach((hill) => {
    for (let ring = 0; ring < 8; ring++) {
      c.beginPath();
      c.ellipse(hill[0], hill[1], hill[2] + ring * 13, hill[3] + ring * 9, hill[4], 0, Math.PI * 2);
      c.strokeStyle = ring % 3 === 0 ? 'rgba(255,183,77,.21)' : 'rgba(74,222,128,.12)';
      c.lineWidth = 1;
      c.stroke();
    }
  });

  c.fillStyle = 'rgba(74,222,128,.10)';
  for (let i = 0; i < 36; i++) {
    const x = -20 + (i * 73) % 540;
    const y = 18 + (i * 47) % 410;
    c.beginPath();
    c.arc(x, y, 3 + (i % 3), 0, Math.PI * 2);
    c.fill();
  }

  c.beginPath();
  c.moveTo(-100, 205);
  c.bezierCurveTo(20, 250, 42, 165, 155, 205);
  c.bezierCurveTo(252, 238, 285, 305, 390, 275);
  c.bezierCurveTo(475, 250, 520, 185, 610, 210);
  c.strokeStyle = 'rgba(92,157,153,.28)';
  c.lineWidth = 9;
  c.stroke();
  c.strokeStyle = 'rgba(92,157,153,.4)';
  c.lineWidth = 1;
  c.stroke();

  c.beginPath();
  c.moveTo(-90, 335);
  c.bezierCurveTo(25, 298, 80, 330, 160, 276);
  c.bezierCurveTo(250, 220, 330, 260, 560, 120);
  c.setLineDash([5, 6]);
  c.strokeStyle = 'rgba(255,183,77,.34)';
  c.lineWidth = 2;
  c.stroke();
  c.setLineDash([]);

  c.fillStyle = 'rgba(197,166,118,.72)';
  c.font = '9px monospace';
  c.fillText('НИЗИНА', 54, 232);
  c.fillText('ЛЕСНОЙ МАССИВ', 300, 155);
  c.fillText('СТАРАЯ ПРОСЕКА', 8, 373);

  const coords = state.registeredPoints
    .map((point) => ({
      point,
      latParts: point.lat.split(' ').map(Number),
      lonParts: point.lon.split(' ').map(Number)
    }))
    .map((item) => ({
      point: item.point,
      lat: item.latParts[0] + item.latParts[1] / 60 + item.latParts[2] / 3600,
      lon: item.lonParts[0] + item.lonParts[1] / 60 + item.lonParts[2] / 3600
    }));

  if (coords.length) {
    const minLat = Math.min(...coords.map((i) => i.lat));
    const maxLat = Math.max(...coords.map((i) => i.lat));
    const minLon = Math.min(...coords.map((i) => i.lon));
    const maxLon = Math.max(...coords.map((i) => i.lon));

    const pts = coords.map((item) => ({
      point: item.point,
      x: coords.length === 1 ? 240 : 48 + ((item.lon - minLon) / (maxLon - minLon || 1)) * 380,
      y: coords.length === 1 ? 215 : 365 - ((item.lat - minLat) / (maxLat - minLat || 1)) * 300
    }));

    if (pts.length > 1) {
      c.save();
      c.setLineDash([5, 6]);
      c.strokeStyle = 'rgba(255,183,77,.78)';
      c.beginPath();
      c.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) c.lineTo(pts[i].x, pts[i].y);
      c.stroke();
      c.restore();
    }

    pts.forEach(({ point, x, y }) => {
      const key = profileKeyForPoint(point);
      const active = (key && state.carrier === PROFILES[key].id) || state.pointSelections[selectedDevice] === point.id;
      c.fillStyle = active ? '#4ade80' : '#ffb74d';
      c.shadowColor = c.fillStyle;
      c.shadowBlur = active ? 12 : 6;
      c.beginPath();
      c.arc(x, y, active ? 7 : 5, 0, Math.PI * 2);
      c.fill();
      c.shadowBlur = 0;
      c.fillStyle = '#e8c996';
      c.font = '10px monospace';
      c.fillText(point.label, x + 10, y - 6);
      c.fillStyle = '#8a765d';
      c.font = '9px monospace';
      c.fillText(`${point.lat} / ${point.lon}`, x + 10, y + 8);
    });
  } else {
    c.fillStyle = '#8a765d';
    c.font = '10px monospace';
    c.fillText('НЕТ ЗАРЕГИСТРИРОВАННЫХ ТОЧЕК', 82, 215);
    c.fillText('ДОБАВЬТЕ КООРДИНАТЫ В РГП-7', 91, 233);
  }

  c.restore();
  c.fillStyle = '#8a765d';
  c.font = '11px monospace';
  c.fillText('N ↑', 12, 20);
  c.fillText('E →', w - 45, h - 12);
  c.font = '10px monospace';
  c.fillText('КАРТОТЕКА РГП-7', 12, h - 10);
}

export function attachMapPan(canvas, onRedraw, pan = { x: 0, y: 0 }) {
  let drag = null;
  canvas.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add('dragging');
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    const rect = canvas.getBoundingClientRect();
    pan.x = Math.max(-200, Math.min(200, pan.x + ((e.clientX - drag.x) * canvas.width) / rect.width));
    pan.y = Math.max(-180, Math.min(180, pan.y + ((e.clientY - drag.y) * canvas.height) / rect.height));
    drag.x = e.clientX;
    drag.y = e.clientY;
    onRedraw();
  });
  const end = (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    drag = null;
    canvas.classList.remove('dragging');
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  return pan;
}
