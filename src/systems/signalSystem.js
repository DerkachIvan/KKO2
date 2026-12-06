import { store } from '../core/state.js';
import { bus } from '../core/eventBus.js';
import { audio } from '../core/audio.js';
import { RADIO_SIGNALS } from '../data/signalsData.js';
import { isEquipmentOperational, getAntennaInfo } from './equipmentSystem.js';
import { isNight } from './timeSystem.js';
import { hasUpgrade } from './supplySystem.js';

export function getAvailableSignals() {
  const s = store.get();
  const night = isNight(s.timeMinutes);
  return RADIO_SIGNALS.filter((sig) => {
    if (sig.nightOnly && !night) return false;
    if (sig.unlockCondition && !sig.unlockCondition(s)) return false;
    return true;
  });
}

export function angularDistance(a, b) {
  const diff = Math.abs(a - b) % 360;
  return diff > 180 ? 360 - diff : diff;
}

export function computeSignalMatch(signal) {
  const s = store.get();
  const rxStatus = isEquipmentOperational('radio_receiver');
  const antStatus = isEquipmentOperational('antenna_array');
  if (!rxStatus.ok || !antStatus.ok) return 0;

  const hasPreamp = hasUpgrade('preamp_mshu', s);
  const freqDiff = Math.abs(s.signals.freq - signal.freq);
  const freqScore = Math.max(0, 1 - freqDiff / (hasPreamp ? 0.18 : 0.14));

  const azDiff = angularDistance(s.signals.antennaAzimuth, signal.azimuth);
  const azScore = Math.max(0, 1 - azDiff / (hasPreamp ? 32 : 24));

  const polScore = s.signals.polarization === signal.polarization ? 1 : 0.25;

  const raw = freqScore * 0.52 + azScore * 0.33 + polScore * 0.15;
  const { alignment } = getAntennaInfo(s);
  const antennaFactor = 0.45 + 0.55 * (alignment / 100);
  return Math.round(raw * antennaFactor * 100);
}

export function findBestTunedSignal() {
  const list = getAvailableSignals();
  let best = null;
  let bestSnr = 0;

  for (const sig of list) {
    const snr = computeSignalMatch(sig);
    if (snr > bestSnr) {
      bestSnr = snr;
      best = sig;
    }
  }
  return { signal: best, snr: bestSnr };
}

export function getSignalDownloadStatus(state = store.get()) {
  const active = state.signals.activeDownload;
  if (!active) return null;

  const sig = RADIO_SIGNALS.find((item) => item.id === active.id) || null;
  const srv = isEquipmentOperational('server_rack');
  const rx = isEquipmentOperational('radio_receiver');
  const ant = isEquipmentOperational('antenna_array');
  const { alignment } = getAntennaInfo(state);

  if (!srv.ok) {
    return { active, sig, snr: 0, speedMbPerMin: 0, pausedReason: srv.reason, antennaAlignment: alignment };
  }
  if (!rx.ok) {
    return { active, sig, snr: 0, speedMbPerMin: 0, pausedReason: rx.reason, antennaAlignment: alignment };
  }
  if (!ant.ok) {
    return { active, sig, snr: 0, speedMbPerMin: 0, pausedReason: ant.reason, antennaAlignment: alignment };
  }

  const snr = sig ? computeSignalMatch(sig) : 0;
  if (snr < 50) {
    return {
      active,
      sig,
      snr,
      speedMbPerMin: 0,
      pausedReason: `СИГНАЛ ПОТЕРЯН (SNR ${snr}% < 50%) — ПОДСТРОЙТЕ ЧАСТОТУ, АЗИМУТ И МАЧТЫ`,
      antennaAlignment: alignment
    };
  }

  let snrFactor;
  if (snr < 75) {
    snrFactor = 0.45 + ((snr - 50) / 25) * 0.35;
  } else if (snr < 90) {
    snrFactor = 0.8 + ((snr - 75) / 15) * 0.2;
  } else {
    snrFactor = 1.0 + ((snr - 90) / 10) * 0.25;
  }

  const baseSpeed = state.equipment.server_rack.health > 60 ? 1.8 : 0.9;
  const mshuMul = hasUpgrade('preamp_mshu', state) ? 1.6 : 1.0;
  const speedMbPerMin = Number((baseSpeed * mshuMul * snrFactor).toFixed(2));

  return {
    active,
    sig,
    snr,
    speedMbPerMin,
    pausedReason: null,
    antennaAlignment: alignment
  };
}

export function startSignalDownload(signalId) {
  const s = store.get();
  const rx = isEquipmentOperational('radio_receiver');
  const srv = isEquipmentOperational('server_rack');
  const ant = isEquipmentOperational('antenna_array');

  if (!rx.ok) {
    store.addLog(`ЗАГРУЗКА НЕВОЗМОЖНА // ${rx.reason}`);
    return false;
  }
  if (!ant.ok) {
    store.addLog(`АНТЕННА НЕИСПРАВНА // ${ant.reason}`);
    return false;
  }
  if (!srv.ok) {
    store.addLog(`СЕРВЕРНАЯ НЕДОСТУПНА // ${srv.reason}`);
    return false;
  }

  const sig = RADIO_SIGNALS.find((item) => item.id === signalId);
  if (!sig) return false;

  const snr = computeSignalMatch(sig);
  if (snr < 75) {
    store.addLog(`СЛАБЫЙ ПРИЁМ (${snr}%) // ПОДСТРОЙТЕ ЧАСТОТУ, ПОЛЯРИЗАЦИЮ, АЗИМУТ И МАЧТЫ ДО ≥75%`);
    audio.playStaticBurst(0.22);
    return false;
  }

  if (s.signals.downloadedIds.includes(sig.id)) {
    store.addLog(`СИГНАЛ ${sig.code} УЖЕ ЗАГРУЖЕН В БУФЕР`);
    return true;
  }

  s.signals.activeDownload = {
    id: sig.id,
    progress: 0,
    total: sig.sizeMb
  };
  store.addLog(`НАЧАТА АВТОМАТИЧЕСКАЯ ЗАГРУЗКА: ${sig.code} (${sig.sizeMb} МБ)`);
  audio.tone(720, 0.12, 'sine', 0.03);
  store.save();
  bus.emit('ui:refresh');
  return true;
}

export function stepSignalDownload(minutes = 1) {
  const s = store.get();
  const active = s.signals.activeDownload;
  if (!active || minutes <= 0) return false;

  const status = getSignalDownloadStatus(s);
  if (!status || status.speedMbPerMin <= 0) {
    if (!active._pausedLogged) {
      active._pausedLogged = true;
      store.addLog(`ЗАГРУЗКА ПРИОСТАНОВЛЕНА // ${status?.pausedReason || 'ПРОВЕРЬТЕ ОБОРУДОВАНИЕ И ЗАХВАТ'}`);
    }
    return false;
  }

  active._pausedLogged = false;
  active.progress = Math.min(active.total, active.progress + status.speedMbPerMin * minutes);

  if (active.progress >= active.total) {
    if (!s.signals.downloadedIds.includes(active.id)) {
      s.signals.downloadedIds.push(active.id);
    }
    const sig = RADIO_SIGNALS.find((item) => item.id === active.id);
    s.signals.selectedSignalId = active.id;
    s.signals.activeDownload = null;
    s.dailyShift.verifiedSignalToday = true;
    store.addLog(`ПАКЕТ ЗАГРУЖЕН // ${sig ? sig.code : active.id} // ГОТОВ К АНАЛИЗУ И АРХИВАЦИИ`);
    audio.tone(960, 0.18, 'sine', 0.04);
    store.save();
    bus.emit('ui:refresh');
    return true;
  }

  return true;
}

bus.on('time:advanced', ({ minutes }) => {
  stepSignalDownload(minutes);
});

export function markSignalVerifiedToday() {
  const s = store.get();
  if (!s.dailyShift.verifiedSignalToday) {
    s.dailyShift.verifiedSignalToday = true;
    store.save();
  }
}

export function archiveDownloadedSignal(signalId) {
  const s = store.get();
  if (!s.signals.downloadedIds.includes(signalId)) return false;
  const isNewArchive = !s.signals.archivedSignalIds.includes(signalId);
  if (isNewArchive) {
    s.signals.archivedSignalIds.push(signalId);
    s.dailyShift.newSignalArchivedToday = true;
  }
  s.dailyShift.signalsArchivedToday = (s.dailyShift.signalsArchivedToday || 0) + 1;
  s.dailyShift.verifiedSignalToday = true;
  const sig = RADIO_SIGNALS.find((item) => item.id === signalId);
  if (sig) {
    store.addLog(`АРХИВАЦИЯ // СИГНАЛ ${sig.code} ПЕРЕДАН В СМЕННЫЙ АРХИВ`);
    if (sig.id === 'sig_3650' && !s.seenWaterfall) {
      store.addLog('ПОДСКАЗКА // ПРОСМОТРИТЕ ПАКЕТ 3.650 МГц В СПЕКТРОГРАФЕ «ВОДОПАД»');
    }
  }
  audio.tone(840, 0.14, 'triangle', 0.035);
  store.save();
  bus.emit('ui:refresh');
  return true;
}
