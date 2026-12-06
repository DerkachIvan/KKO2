import { store } from '../core/state.js';
import { bus } from '../core/eventBus.js';
import { audio } from '../core/audio.js';
import { FAULT_CATALOG } from '../data/worldData.js';
import { isEquipmentOperational } from '../systems/equipmentSystem.js';
import { renderRepairBench } from './interactive/repairBenchView.js';
import { renderPcTerminal } from './devices/pcView.js';
import { renderRadioScannerTerminal } from './devices/radioScannerView.js';
import { renderPowerTerminal } from './devices/powerView.js';
import { renderServerTerminal, renderWarehouseTerminal, renderWorkshopTerminal } from './devices/serverWorkshopView.js';
import { renderCctvTerminal } from './devices/cctvView.js';
import { renderArchiveTerminal } from './terminals/archiveView.js';
import { renderRgp7Terminal } from './terminals/rgp7View.js';
import { renderManifestTerminal } from './terminals/manifestView.js';
import { renderRadarTerminal } from './terminals/radarView.js';
import { renderTriangulatorTerminal } from './terminals/triangulatorView.js';
import { renderS04Terminal } from './terminals/s04View.js';
import { renderWaterfallTerminal } from './terminals/waterfallView.js';
import { renderGalleryTerminal } from './terminals/galleryView.js';
import { renderEvidenceTerminal } from './terminals/evidenceView.js';
import { renderEngineeringTerminal } from './terminals/engineeringView.js';
import { renderCh354Terminal } from './terminals/ch354View.js';

const TERMINAL_MAP = {
  pc: { title: 'Рабочий ПК диспетчера', equipId: 'pc_main', render: renderPcTerminal },
  archive: { title: 'Сменный архив записей', equipId: null, render: renderArchiveTerminal },
  rgp7: { title: 'РГП-7 // Регистратор опорных точек', equipId: 'rgp7_unit', render: renderRgp7Terminal },
  manifest: { title: 'Контрольная схема сети', equipId: 'manifest_panel', render: renderManifestTerminal },
  scanner: { title: 'Приёмник поиска радиосигналов', equipId: 'radio_receiver', render: renderRadioScannerTerminal },
  radar: { title: 'Пеленгатор подстанций', equipId: 'radio_receiver', render: renderRadarTerminal },
  triangulator: { title: 'Триангулятор азимутов', equipId: 'triangulator_rig', render: renderTriangulatorTerminal },
  s04: { title: 'Волновой синхронизатор С-04', equipId: 's04_unit', render: renderS04Terminal },
  waterfall: { title: 'Спектрограмма «Водопад» 3.650 МГц', equipId: 'radio_receiver', render: renderWaterfallTerminal },
  server: { title: 'Серверная стойка обработки', equipId: null, render: renderServerTerminal },
  power: { title: 'Щитовая ГРЩ и Дизель-генератор', equipId: null, render: renderPowerTerminal },
  ch354: { title: 'Частотомер-компаратор Ч3-54', equipId: 'freq_meter', render: renderCh354Terminal },
  workshop: { title: 'Мастерская // Верстак', equipId: null, render: renderWorkshopTerminal },
  warehouse: { title: 'Склад запчастей', equipId: null, render: renderWarehouseTerminal },
  cctv: { title: 'Пост видеонаблюдения', equipId: 'cctv_system', render: renderCctvTerminal },
  gallery: { title: 'Фотоархив // Негатив', equipId: null, render: renderGalleryTerminal },
  evidence: { title: 'Протокол свидетельств и Директива №00-Н', equipId: null, render: renderEvidenceTerminal },
  engineering: { title: 'Схема Подстанции №0', equipId: null, render: renderEngineeringTerminal }
};

let activeModalId = null;

export function closeTerminalModal() {
  const modal = document.getElementById('terminalModal');
  const bodyEl = document.getElementById('terminalModalBody');
  if (bodyEl) {
    bodyEl._cleanupRepair?.();
    bodyEl._cleanupRepair = null;
    bodyEl._cleanupMaint?.();
    bodyEl._cleanupMaint = null;
  }
  if (modal) modal.classList.add('hidden');
  audio.stopBeat();
  activeModalId = null;
}

export function openRepairModal(equipId, faultId, returnTermId = null) {
  const modal = document.getElementById('terminalModal');
  const titleEl = document.getElementById('terminalModalTitle');
  const bodyEl = document.getElementById('terminalModalBody');
  if (!modal || !titleEl || !bodyEl) return;

  bodyEl._cleanupRepair?.();
  bodyEl._cleanupMaint?.();
  const s = store.get();
  const eqName = s.equipment[equipId]?.name || equipId;
  activeModalId = `repair:${equipId}:${faultId}`;
  titleEl.textContent = `Верстак ремонта // ${eqName}`;
  modal.classList.remove('hidden');
  audio.relayClick();

  const finish = () => {
    if (returnTermId) openTerminalModal(returnTermId);
    else closeTerminalModal();
  };
  renderRepairBench(bodyEl, { equipId, faultId, onDone: finish, onCancel: finish });
}

export function openTerminalModal(termId) {
  const spec = TERMINAL_MAP[termId];
  if (!spec) return;

  const modal = document.getElementById('terminalModal');
  const titleEl = document.getElementById('terminalModalTitle');
  const bodyEl = document.getElementById('terminalModalBody');
  if (!modal || !titleEl || !bodyEl) return;

  bodyEl._cleanupRepair?.();
  bodyEl._cleanupMaint?.();
  activeModalId = termId;
  titleEl.textContent = spec.title;
  modal.classList.remove('hidden');
  audio.relayClick();

  const status = isEquipmentOperational(spec.equipId);
  if (!status.ok) {
    const s = store.get();
    const eq = spec.equipId ? s.equipment[spec.equipId] : null;
    bodyEl.innerHTML = `
      <div class="notice warning" style="margin-bottom:12px">
        ПРИБОР НЕДОСТУПЕН // ${status.reason}
      </div>
      <p class="tiny muted">Чтобы использовать этот терминал, проверьте электрощитовую, охлаждение серверной или устраните поломку с помощью инструментов со склада.</p>
      ${eq && eq.faults.length ? `
        <div class="actions">
          ${eq.faults.map((f) => {
            const fd = FAULT_CATALOG[f];
            return `<button type="button" class="modal-rep-btn" data-fault="${f}">[ ПОЧИНИТЬ НА МЕСТЕ: ${fd?.label || f} ]</button>`;
          }).join('')}
        </div>
      ` : ''}
      <div class="actions">
        <button type="button" id="modalGoPower">[ ПЕРЕЙТИ В ЭЛЕКТРОЩИТОВУЮ ]</button>
      </div>
    `;
    bodyEl.querySelectorAll('.modal-rep-btn').forEach((btn) => {
      btn.onclick = () => {
        openRepairModal(spec.equipId, btn.dataset.fault, termId);
      };
    });
    const goPow = bodyEl.querySelector('#modalGoPower');
    if (goPow) {
      goPow.onclick = () => {
        s.currentLocation = { type: 'room', id: 'electrical_room' };
        closeTerminalModal();
        bus.emit('ui:refresh');
      };
    }
    return;
  }

  spec.render(bodyEl, openTerminalModal);
}

export function initTerminalModal() {
  const modal = document.getElementById('terminalModal');
  const closeBtn = document.getElementById('closeTerminalModal');
  if (closeBtn) closeBtn.onclick = closeTerminalModal;
  if (modal) {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeTerminalModal();
    });
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && activeModalId) closeTerminalModal();
  });
}
