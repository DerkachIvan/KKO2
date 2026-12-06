import { store } from '../core/state.js';
import { bus } from '../core/eventBus.js';
import { audio } from '../core/audio.js';
import { getRankLabel } from '../systems/kkoLogic.js';
import { formatTime, getDayPeriodLabel, isNight } from '../systems/timeSystem.js';
import { getStationPowerState } from '../systems/equipmentSystem.js';
import { triggerExternalZeroPhase } from '../systems/anomalySystem.js';

let resetArmTimeout = null;
let resetArmed = false;

export function renderHud() {
  const s = store.get();
  const p = getStationPowerState();
  const night = isNight(s.timeMinutes);

  const brandEl = document.getElementById('hudBrand');
  const subtitleEl = document.getElementById('hudSubtitle');
  const rankBadgeEl = document.getElementById('hudRankBadge');
  const statusEl = document.getElementById('hudGridStatus');
  const metersEl = document.getElementById('hudMeters');
  const humBtn = document.getElementById('humBtn');

  const revealed = s.clearanceLevel >= 3;
  if (brandEl) {
    brandEl.textContent = revealed
      ? 'НЕГАСИМЫЙ КОНТУР // СЕКТОР-0'
      : 'ОБЛЭНЕРГО // СТАНЦИЯ «СЕВЕРНЫЙ РУБЕЖ»';
  }
  if (subtitleEl) {
    subtitleEl.textContent = revealed
      ? 'РЕЗЕРВНАЯ ДУГА ПОДЗЕМНОГО КОНТУРА // РЕЖИМ НЕЗАТУХАНИЯ'
      : 'СИМУЛЯТОР ДЕЖУРНОГО ИНЖЕНЕРА РЭС · ПРИЁМ СИГНАЛОВ И ОБСЛУЖИВАНИЕ СЕТИ';
  }
  if (rankBadgeEl) {
    rankBadgeEl.textContent = getRankLabel(s.clearanceLevel);
  }
  if (statusEl) {
    statusEl.className = p.hasSupply ? (s.zeroPhase ? 'signal' : 'signal') : 'alarm';
    statusEl.textContent = s.zeroPhase
      ? 'НУЛЕВАЯ ФАЗА // КОНТУР ЗАМКНУТ'
      : p.genActive
        ? `РЕЗЕРВ ДГ-12 (${Math.round(s.power.generatorFuel)}%)`
        : p.gridOnline
          ? 'ЛИНИЯ РЭС 50 ГЦ В НОРМЕ'
          : 'АВАРИЯ: ОБЕСТОЧЕНО (ЗАПУСТИТЕ ДГ-12)';
  }

  if (metersEl) {
    const locLabel = s.currentLocation.type === 'room' ? 'СТАНЦИЯ' : 'ТЕРРИТОРИЯ';
    const rep = s.dailyShift?.reputation ?? 60;
    const credits = s.dailyShift?.credits ?? 40;
    metersEl.innerHTML = `
      <div><span>СМЕНА / ВРЕМЯ</span><b>Д${s.day} · ${formatTime(s.timeMinutes)}</b><span class="tiny muted">${getDayPeriodLabel(s.timeMinutes)}${night ? ' · ТЕМНО' : ''}</span></div>
      <div><span>НАПРЯЖЕНИЕ</span><b>${p.voltage.toFixed(1)} V</b><span class="tiny muted">${p.frequency.toFixed(2)} Гц · ${p.loadKw} кВт</span></div>
      <div><span>ОМТС / РЭС</span><b>${credits} КР.</b><span class="tiny muted">РЕЙТИНГ ${rep}% · ${locLabel}</span></div>
      <div><span>БОДРОСТЬ</span><b>${Math.round(s.stamina)}%</b><span class="tiny muted">АКБ ${Math.round(s.battery)}% · ДОП. ${s.clearanceLevel}/3</span></div>
    `;
  }

  if (humBtn) {
    humBtn.textContent = audio.isHumActive() ? 'ГУЛ 50 Гц: ВКЛ' : 'ГУЛ 50 Гц: ВЫКЛ';
  }
}

export function initHudControls() {
  const humBtn = document.getElementById('humBtn');
  const resetBtn = document.getElementById('resetBtn');
  const infinityBtn = document.getElementById('infinityBtn');

  if (humBtn) {
    humBtn.onclick = () => {
      const p = getStationPowerState();
      const s = store.get();
      audio.toggleHum(p.hasSupply, p.frequency, s.zeroPhase);
      renderHud();
    };
  }

  if (resetBtn) {
    resetBtn.onclick = () => {
      if (!resetArmed) {
        resetArmed = true;
        resetBtn.textContent = '[ ПОДТВЕРДИТЬ СБРОС? ]';
        resetBtn.classList.add('alarm');
        clearTimeout(resetArmTimeout);
        resetArmTimeout = setTimeout(() => {
          resetArmed = false;
          resetBtn.textContent = 'СБРОС СМЕНЫ';
          resetBtn.classList.remove('alarm');
        }, 4000);
        return;
      }
      resetArmed = false;
      clearTimeout(resetArmTimeout);
      resetBtn.textContent = 'СБРОС СМЕНЫ';
      resetBtn.classList.remove('alarm');
      store.reset();
      bus.emit('ui:refresh');
    };
  }

  if (infinityBtn) {
    infinityBtn.onclick = () => {
      triggerExternalZeroPhase();
    };
  }
}
