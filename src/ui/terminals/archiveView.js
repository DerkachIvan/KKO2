import { store } from '../../core/state.js';
import { bus } from '../../core/eventBus.js';
import { ARCHIVE_RECORDS } from '../../data/loreData.js';
import { RADIO_SIGNALS } from '../../data/signalsData.js';
import { WORLD_NOTES } from '../../data/notesData.js';
import { evaluateDailyTasks } from '../../systems/timeSystem.js';

export function renderArchiveTerminal(container) {
  const s = store.get();
  const availableLore = ARCHIVE_RECORDS.filter((r) => r.available(s));
  const archivedSignals = s.signals.archivedSignalIds
    .map((id) => RADIO_SIGNALS.find((sig) => sig.id === id))
    .filter(Boolean);
  const foundPapers = (s.world.foundNotes || [])
    .map((id) => WORLD_NOTES[id])
    .filter(Boolean);

  const unreadCount = availableLore.filter((r) => !s.archiveRead.includes(r.id)).length;
  let openRecordId = '';

  container.innerHTML = `
    <div class="term-head">
      <div>
        <div class="eyebrow">РАЙОННЫЙ РЭС // СМЕННЫЙ АРХИВ</div>
        <h3>Рабочие записи, найденные бумаги и радиопакеты</h3>
      </div>
      <span class="stamp ${unreadCount === 0 ? 'good' : ''}">НЕПРОЧИТАНО: ${unreadCount}</span>
    </div>
    <p class="tiny muted">Архивные журналы станции, а также листки и обрывки, найденные при осмотре отсеков и территории.</p>
    <div id="termArchiveList" class="archive-list"></div>
    ${foundPapers.length ? `
      <div class="line"></div>
      <div class="eyebrow">НАЙДЕННЫЕ БУМАГИ И ЗАМЕТКИ (${foundPapers.length})</div>
      <div class="archive-list" style="margin-top:8px">
        ${foundPapers.map((n) => `
          <article class="doc">
            <div class="row">
              <strong>${n.title}</strong>
              <span class="tiny muted">${n.source}</span>
            </div>
            <p class="tiny">${n.text}</p>
          </article>
        `).join('')}
      </div>
    ` : ''}
    ${archivedSignals.length ? `
      <div class="line"></div>
      <div class="eyebrow">ЗААРХИВИРОВАННЫЕ РАДИОСИГНАЛЫ (${archivedSignals.length})</div>
      <div id="termSignalArchiveList" class="archive-list"></div>
    ` : ''}
    <div id="termArchiveReader" class="mono-box hidden" style="margin-top:12px"></div>
  `;

  const listEl = container.querySelector('#termArchiveList');
  const readerEl = container.querySelector('#termArchiveReader');

  const openRecord = (rec) => {
    openRecordId = rec.id;
    if (!s.archiveRead.includes(rec.id)) {
      s.archiveRead.push(rec.id);
      store.addLog(`АРХИВ // ПРОЧИТАНА ЗАПИСЬ: ${rec.title}`);
      evaluateDailyTasks();
      store.save();
      bus.emit('ui:refresh');
    }
    readerEl.classList.remove('hidden');
    readerEl.innerHTML = `
      <div class="row" style="margin-bottom:8px">
        <span class="eyebrow">${rec.stage}</span>
        <button type="button" id="closeInlineReader">[ ЗАКРЫТЬ ]</button>
      </div>
      <h3 style="margin:0 0 10px">${rec.title}</h3>
      ${rec.content.map((p) => `<p style="margin:0 0 10px;line-height:1.65">${p}</p>`).join('')}
      <div class="tiny good">[ОТКРЫТИЕ ЗАПИСИ ФИКСИРУЕТ ПРОЧТЕНИЕ]</div>
    `;
    readerEl.querySelector('#closeInlineReader').onclick = () => {
      openRecordId = '';
      readerEl.classList.add('hidden');
    };
    renderList();
  };

  const renderList = () => {
    listEl.innerHTML = '';
    availableLore.forEach((rec) => {
      const isRead = s.archiveRead.includes(rec.id);
      const card = document.createElement('article');
      card.className = `doc archive-entry ${isRead ? 'read' : ''} ${openRecordId === rec.id ? 'selected-doc' : ''}`;
      card.innerHTML = `
        <div class="archive-record-head">
          <button type="button" class="archive-open">
            <span class="archive-card-title">${rec.title}</span>
            <span class="archive-summary">${rec.summary}</span>
          </button>
          <div class="archive-meta">
            ${isRead ? '<span class="archive-read-status">[ПРОЧИТАНО]</span>' : `<span class="stamp">[НОВОЕ] · ${rec.stage}</span>`}
          </div>
        </div>
      `;
      card.querySelector('.archive-open').onclick = () => openRecord(rec);
      listEl.appendChild(card);
    });
  };

  renderList();

  const sigListEl = container.querySelector('#termSignalArchiveList');
  if (sigListEl) {
    archivedSignals.forEach((sig) => {
      const card = document.createElement('article');
      card.className = 'doc';
      card.innerHTML = `
        <div class="row">
          <strong>${sig.code} · ${sig.title}</strong>
          <span class="tiny muted">${sig.freq.toFixed(3)} МГц · ${sig.polarization} · ${String(sig.azimuth).padStart(3, '0')}°</span>
        </div>
        <p class="tiny">${sig.summary}</p>
        <div class="mono-box tiny">${sig.transcript}</div>
      `;
      sigListEl.appendChild(card);
    });
  }
}
