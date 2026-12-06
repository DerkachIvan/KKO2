import { store } from '../../core/state.js';
import { bus } from '../../core/eventBus.js';
import { audio } from '../../core/audio.js';
import { POINT_PROFILE_LABELS, PROFILES, TRIANGULATION_TARGETS } from '../../data/loreData.js';
import { profileKeyForPoint, validDms } from '../../systems/kkoLogic.js';
import { attachMapPan, drawRegisteredPointMap } from '../canvasUtils.js';

export function renderRgp7Terminal(container) {
  const s = store.get();
  const pan = { x: 0, y: 0 };

  container.innerHTML = `
    <div class="sync-layout">
      <div class="panel">
        <div class="eyebrow">РГП-7 // КАРТА ОПОРНЫХ ТОЧЕК</div>
        <h3>Карта контрольных точек</h3>
        <canvas id="termRgp7Map" width="480" height="360"></canvas>
        <p class="tiny map-hint">ПЕРЕТАСКИВАЙТЕ КАРТУ МЫШЬЮ</p>
        <div id="termRgp7List" class="point-coordinates"></div>
      </div>
      <div class="panel">
        <div class="eyebrow">МОДУЛЬ РГП-7 // РУЧНАЯ ГЕОПРИВЯЗКА</div>
        <h3>Регистратор опорных точек</h3>
        <p class="tiny muted">Вводите координаты вручную (формат: 11 11 11). Первая точка берётся из листка сменного архива.</p>
        <div class="point-entry">
          <label>НАЗВАНИЕ ТОЧКИ<input id="rgpName" type="text" placeholder="Например, ПС-12" autocomplete="off"></label>
          <label>ШИРОТА<input id="rgpLat" type="text" inputmode="numeric" placeholder="51 24 12" autocomplete="off"></label>
          <label>ДОЛГОТА<input id="rgpLon" type="text" inputmode="numeric" placeholder="31 09 44" autocomplete="off"></label>
          <button type="button" id="rgpSaveBtn">[ ЗАПИСАТЬ ОПОРНУЮ ТОЧКУ ]</button>
        </div>
        <div id="rgpStatus" class="notice tiny" style="margin-top:10px">ОЖИДАНИЕ КООРДИНАТ // ФОРМАТ: 11 11 11</div>
      </div>
    </div>
  `;

  const mapCanvas = container.querySelector('#termRgp7Map');
  const listEl = container.querySelector('#termRgp7List');
  const statusEl = container.querySelector('#rgpStatus');
  const nameIn = container.querySelector('#rgpName');
  const latIn = container.querySelector('#rgpLat');
  const lonIn = container.querySelector('#rgpLon');

  const formatDmsInput = (e) => {
    const input = e.currentTarget;
    const digits = input.value.replace(/\D/g, '').slice(0, 6);
    const groups = [];
    for (let i = 0; i < digits.length; i += 2) groups.push(digits.slice(i, i + 2));
    input.value = groups.join(' ');
  };
  latIn.addEventListener('input', formatDmsInput);
  lonIn.addEventListener('input', formatDmsInput);

  const redraw = () => {
    drawRegisteredPointMap(mapCanvas, s, 'manifest', pan);
  };
  attachMapPan(mapCanvas, redraw, pan);

  const renderList = () => {
    listEl.innerHTML = '';
    if (!s.registeredPoints.length) {
      listEl.innerHTML = '<div class="tiny muted">КАРТОТЕКА ПУСТА // ДОБАВЬТЕ ПЕРВУЮ ТОЧКУ</div>';
      return;
    }
    s.registeredPoints.forEach((pt) => {
      const row = document.createElement('div');
      row.className = 'registered-point-row';
      row.innerHTML = `
        <div class="registered-point-info">
          <b>${pt.label}</b>
          <span>${pt.lat} / ${pt.lon}</span>
        </div>
        <div class="registered-point-actions">
          <button type="button" class="del-pt">[ УДАЛИТЬ ]</button>
        </div>
      `;
      row.querySelector('.del-pt').onclick = () => {
        s.registeredPoints = s.registeredPoints.filter((item) => item.id !== pt.id);
        Object.keys(s.pointSelections).forEach((k) => {
          if (s.pointSelections[k] === pt.id) s.pointSelections[k] = '';
        });
        if (s.activeStationPointId === pt.id) {
          s.activeStationId = '';
          s.activeStationPointId = '';
        }
        store.addLog(`РГП-7 // УДАЛЕНА ТОЧКА: ${pt.label}`);
        store.save();
        renderList();
        redraw();
        bus.emit('ui:refresh');
      };
      listEl.appendChild(row);
    });
  };

  container.querySelector('#rgpSaveBtn').onclick = () => {
    const lat = latIn.value.trim();
    const lon = lonIn.value.trim();
    const label = nameIn.value.trim();

    if (!validDms(lat, 90) || !validDms(lon, 99)) {
      statusEl.className = 'notice warning tiny';
      statusEl.textContent = 'ОШИБКА ФОРМАТА // ВВЕДИТЕ ШИРОТУ И ДОЛГОТУ КАК 51 24 12';
      return;
    }
    if (s.registeredPoints.some((p) => p.lat === lat && p.lon === lon)) {
      statusEl.className = 'notice warning tiny';
      statusEl.textContent = 'ТОЧКА УЖЕ ЕСТЬ В КАРТОТЕКЕ РГП-7';
      return;
    }

    const requiredTriangId = Object.keys(TRIANGULATION_TARGETS).find(
      (id) => TRIANGULATION_TARGETS[id].lat === lat && TRIANGULATION_TARGETS[id].lon === lon
    );
    if (requiredTriangId && !s.triangulatorSolved[requiredTriangId]) {
      statusEl.className = 'notice warning tiny';
      statusEl.textContent = 'КООРДИНАТА НЕ ПОДТВЕРЖДЕНА // СНАЧАЛА СВЕДИТЕ ТРИ ЛУЧА В ТРИАНГУЛЯТОРЕ';
      return;
    }

    const key = profileKeyForPoint({ lat, lon });
    if (key && !PROFILES[key].available(s)) {
      statusEl.className = 'notice warning tiny';
      statusEl.textContent = 'СИГНАЛ ТОЧКИ ЕЩЁ НЕ ПОДТВЕРЖДЁН // ВЕРНИТЕСЬ ПОСЛЕ СВЕРКИ ДАННЫХ';
      return;
    }

    const pt = {
      id: `${lat.replace(/\s/g, '')}-${lon.replace(/\s/g, '')}`,
      lat,
      lon,
      label: label.slice(0, 60) || (key ? POINT_PROFILE_LABELS[key] : `ОПОРНАЯ ТОЧКА ${String(s.registeredPoints.length + 1).padStart(2, '0')}`)
    };
    s.registeredPoints.push(pt);
    nameIn.value = '';
    latIn.value = '';
    lonIn.value = '';
    statusEl.className = 'notice good tiny';
    statusEl.textContent = `[ ТОЧКА ЗАПИСАНА // ${pt.label} ]`;
    store.addLog(`РГП-7 // ДОБАВЛЕНА ТОЧКА: ${pt.label} (${pt.lat} / ${pt.lon})`);
    audio.tone(720, 0.12);
    store.save();
    renderList();
    redraw();
    bus.emit('ui:refresh');
  };

  renderList();
  redraw();
}
