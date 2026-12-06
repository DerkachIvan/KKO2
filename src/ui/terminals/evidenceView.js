import { store } from '../../core/state.js';
import { bus } from '../../core/eventBus.js';
import { audio } from '../../core/audio.js';
import { recalculateClearance } from '../../systems/kkoLogic.js';

export function renderEvidenceTerminal(container) {
  const s = store.get();
  if (s.clearanceLevel < 2) {
    container.innerHTML = `<div class="notice warning">ПРОТОКОЛ СВИДЕТЕЛЬСТВ ЗАКРЫТ // ТРЕБУЕТСЯ УРОВЕНЬ ДОПУСКА 2 / 3 (ЗАВЕРШИТЕ С-04 ДЛЯ ЯДРА).</div>`;
    return;
  }

  container.innerHTML = `
    <div class="split">
      <div class="panel">
        <div class="eyebrow">ПРОТОКОЛ СВИДЕТЕЛЬСТВ // АРХИВНЫЙ ШИФР</div>
        <h3>Подтверждение кодового слова</h3>
        <p class="tiny">Сопоставьте ключевые слова в трёх указанных архивных записях (листок 00-А, отчёт ANOM-04, вторая копия Кравцова) согласно порядку с водопада.</p>
        <div class="mono-box tiny" style="margin:8px 0">
АРХИВНЫЕ ЗАПИСИ: ${s.seenWaterfall ? 'ПОРЯДОК ПРОЯВЛЕН НА ВОДОПАДЕ' : 'ПОРЯДОК НЕ ПРОЯВЛЕН'}
НУЛЕВАЯ ФАЗА: ${s.zeroPhase ? 'АКТИВИРОВАНА' : 'ОЖИДАЕТСЯ'}
ПОЛЕВАЯ ВЫЛАЗКА К ЯДРУ: ${s.fieldDone ? 'ВЫПОЛНЕНА' : 'НЕ ЗАВЕРШЕНА'}
        </div>
        <label class="tiny">КОДОВОЕ СЛОВО
          <input id="evWordInput" type="text" placeholder="________" value="${s.evidence ? 'ТИШИНА' : ''}" style="display:block;width:100%;margin-top:5px">
        </label>
        <div class="actions">
          <button type="button" id="evSubmitBtn">[ ЗАПЕЧАТАТЬ СВИДЕТЕЛЬСТВО ]</button>
        </div>
        <div id="evStatus" class="notice ${s.evidence ? 'good' : ''} tiny" style="margin-top:10px">
          ${s.evidence ? 'СВИДЕТЕЛЬСТВО ПРИНЯТО // ТИШИНА' : 'ДОПУСК ВНУТРЕННЕГО ПЕРИМЕТРА НЕ ПОДТВЕРЖДЁН'}
        </div>
      </div>

      <div class="panel">
        <div class="eyebrow">ДИРЕКТИВА №00-Н</div>
        <h3>Внутренний периметр</h3>
        ${s.clearanceLevel >= 3 ? `
          <div class="stamp">СОВЕРШЕННО СЕКРЕТНО · НЕ КОПИРОВАТЬ</div>
          <p>Контур не питает сектор. Он удерживает его в состоянии, которое предшествует отключению.</p>
          <p>ЛЭП-110 [ОБРЕЗ] → ТОРОИДАЛЬНЫЙ КОНТУР → СТАБИЛИЗАТОР 50.0 Гц → КУПОЛ 7.2 КМ</p>
          <p>При получении внешней подпитки не запускать световые приборы. Нулевая фаза — состояние наблюдения, а не отказ сети.</p>
        ` : `
          <div class="mono-box">СОДЕРЖИМОЕ ИЗОЛИРОВАНО
ТРЕБУЕТСЯ: ВЫЛАЗКА К ЯДРУ + НУЛЕВАЯ ФАЗА + СВИДЕТЕЛЬСТВО</div>
        `}
      </div>
    </div>
  `;

  container.querySelector('#evSubmitBtn').onclick = () => {
    const val = container.querySelector('#evWordInput').value.trim().toLocaleUpperCase('ru-RU');
    const stEl = container.querySelector('#evStatus');
    if (val !== 'ТИШИНА' && val !== 'ВОЛЬФРАМ') {
      stEl.className = 'notice warning tiny';
      stEl.textContent = 'ШИФР НЕ ПРИНЯТ // СВЕРЬТЕ СЛОГИ В ТРЁХ ЗАПИСЯХ';
      audio.tone(170, 0.22, 'square');
      return;
    }
    s.evidence = true;
    recalculateClearance(s);
    store.addLog('КОДОВОЕ СЛОВО ПРИНЯТО // ' + val);
    audio.tone(920, 0.2);
    store.save();
    bus.emit('ui:refresh');
    renderEvidenceTerminal(container);
  };
}
