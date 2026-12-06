import { store } from './core/state.js';
import { bus } from './core/eventBus.js';
import { ensureDailyTasks, evaluateDailyTasks, advanceTime } from './systems/timeSystem.js';
import { triggerExternalZeroPhase } from './systems/anomalySystem.js';
import { renderHud, initHudControls } from './ui/hudView.js';
import { renderStationView } from './ui/stationView.js';
import { renderTerritoryView } from './ui/territoryView.js';
import { renderSidePanel } from './ui/sidePanelView.js';
import { initTerminalModal } from './ui/terminalModal.js';

function renderWorkspace() {
  const s = store.get();
  const mainEl = document.getElementById('workspaceMain');
  const sideEl = document.getElementById('sidePanel');

  renderHud();

  if (mainEl) {
    if (s.currentLocation.type === 'world') {
      renderTerritoryView(mainEl);
    } else {
      renderStationView(mainEl);
    }
  }

  if (sideEl) {
    renderSidePanel(sideEl);
  }
}

function initBatteryWatcher() {
  if (!navigator.getBattery) return;
  navigator.getBattery().then((bat) => {
    const check = () => {
      if (bat.charging && bat.level >= 0.99) {
        triggerExternalZeroPhase();
      }
    };
    bat.addEventListener('chargingchange', check);
    bat.addEventListener('levelchange', check);
  }).catch(() => {
    // Fallback ∞ trigger remains in footer
  });
}

function bootstrap() {
  ensureDailyTasks();
  initHudControls();
  initTerminalModal();
  initBatteryWatcher();

  bus.on('ui:refresh', renderWorkspace);
  bus.on('state:reset', renderWorkspace);

  // Autonomous real-time station clock: 1 game minute every 1.5 real seconds
  setInterval(() => {
    const { dayChanged } = advanceTime(1, 'realtime');
    evaluateDailyTasks();
    renderHud();
    bus.emit('time:tick');
    if (dayChanged) {
      store.save();
      renderWorkspace();
    }
  }, 1500);

  renderWorkspace();
}

document.addEventListener('DOMContentLoaded', bootstrap);
