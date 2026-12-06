import { store } from '../core/state.js';
import { FAULT_CATALOG, STATION_ROOMS } from '../data/worldData.js';
import { getStationPowerState, isRoomPowered } from '../systems/equipmentSystem.js';
import { enterRoom, goOutsideToTerritory } from '../systems/territorySystem.js';
import { drinkCoffee, restInQuarters } from '../systems/timeSystem.js';
import { inspectWorldProp } from '../systems/explorationSystem.js';
import { openRepairModal, openTerminalModal } from './terminalModal.js';

function countRoomFaults(room) {
  const s = store.get();
  let count = 0;
  for (const obj of room.objects) {
    if (obj.equipId && s.equipment[obj.equipId]?.faults.length) {
      count += s.equipment[obj.equipId].faults.length;
    }
  }
  return count;
}

export function renderStationView(container) {
  const s = store.get();
  const currentRoom = STATION_ROOMS.find((r) => r.id === s.currentLocation.id) || STATION_ROOMS[0];
  const power = getStationPowerState();
  const roomPowered = isRoomPowered(currentRoom.id);
  const props = currentRoom.inspectables || [];

  container.innerHTML = `
    <div class="panel">
      <div class="headrow">
        <div>
          <div class="eyebrow">ПЛАН ИССЛЕДОВАТЕЛЬСКОЙ СТАНЦИИ // 9 ОТСЕКОВ</div>
          <h2>Навигация по базе РЭС</h2>
        </div>
        <div class="actions" style="margin-top:0">
          <button type="button" id="goTerritoryBtn">[ ВЫЙТИ НА ТЕРРИТОРИЮ → ]</button>
        </div>
      </div>

      <div class="floorplan-grid">
        ${STATION_ROOMS.map((room) => {
          const active = room.id === currentRoom.id;
          const powered = isRoomPowered(room.id);
          const faults = countRoomFaults(room);
          const phantom = s.anomalies.phantomLightRoom === room.id;
          return `
            <button
              type="button"
              class="room-tile ${active ? 'active-room' : ''} ${!powered ? 'unpowered-room' : ''} ${faults ? 'faulted-room' : ''}"
              data-room="${room.id}"
              style="grid-column:${room.grid.x} / span ${room.grid.w};grid-row:${room.grid.y} / span ${room.grid.h}"
            >
              <span class="room-code">${room.short}</span>
              <span class="room-meta">
                ${powered ? '<span class="good">220В</span>' : '<span class="alarm">ОТКЛ</span>'}
                ${faults ? ` <span class="alarm">[!${faults}]</span>` : ''}
                ${phantom ? ' <span class="tag">2700K</span>' : ''}
              </span>
            </button>
          `;
        }).join('')}
      </div>
    </div>

    <div class="panel">
      <div class="headrow">
        <div>
          <div class="eyebrow">ТЕКУЩЕЕ ПОМЕЩЕНИЕ // ${currentRoom.short}</div>
          <h2>${currentRoom.name}</h2>
        </div>
        <span class="tag">${roomPowered ? 'ЭЛЕКТРОПИТАНИЕ: НОРМА' : 'ОБЕСТОЧЕНО (ПРОВЕРЬТЕ ГРЩ)'}</span>
      </div>
      <p class="muted">${currentRoom.desc}</p>

      ${s.anomalies.phantomLightRoom === currentRoom.id ? `
        <div class="notice" style="margin:10px 0">
          Странное явление: несмотря на состояние щитка, в углу комнаты ровно светит лампа накаливания (2700 K).
        </div>
      ` : ''}

      ${!roomPowered && currentRoom.hasBreaker ? `
        <div class="notice warning" style="margin:10px 0">
          Автомат этого помещения отключён или нет общего питания станции (${power.loadKw} / 11.5 кВт). Перейдите в Щитовую или Генераторную.
        </div>
      ` : ''}

      <div class="line"></div>
      <div class="eyebrow">ОБОРУДОВАНИЕ И РАБОЧИЕ МЕСТА ОТСЕКА</div>

      <div class="grid2" style="margin-top:10px">
        ${currentRoom.objects.map((obj) => {
          const eq = obj.equipId ? s.equipment[obj.equipId] : null;
          const faults = eq ? eq.faults : [];

          return `
            <div class="device-card ${faults.length ? 'faulted' : ''}">
              <div class="headrow">
                <b>${obj.name}</b>
                ${eq ? `<span class="tag">${faults.length ? 'АВАРИЯ' : `${Math.round(eq.health)}% · ${eq.powerKw} кВт`}</span>` : '<span class="tag">УЗЕЛ</span>'}
              </div>
              <p class="tiny muted" style="margin:6px 0 10px">${obj.desc}</p>

              ${faults.length ? `
                <div class="notice warning tiny" style="margin-bottom:8px">
                  Неисправности: ${faults.map((f) => FAULT_CATALOG[f]?.label || f).join(', ')}
                </div>
                <div class="actions" style="margin-top:4px;margin-bottom:8px">
                  ${faults.map((f) => `
                    <button type="button" class="fix-obj-btn" data-equip="${eq.id}" data-fault="${f}">
                      [ РЕМОНТ: ${FAULT_CATALOG[f]?.label || f} ]
                    </button>
                  `).join('')}
                </div>
              ` : ''}

              <div class="actions" style="margin-top:4px">
                <button
                  type="button"
                  class="obj-act-btn"
                  data-action="${obj.action}"
                >
                  ${obj.action.startsWith('terminal:') ? '[ ОТКРЫТЬ ТЕРМИНАЛ ]' :
                    obj.action === 'action:sleep' ? '[ СПАТЬ 6 ЧАСОВ (+90% БОДРОСТИ) ]' :
                    '[ ВЫПИТЬ КОФЕ (+25% БОДРОСТИ) ]'}
                </button>
              </div>
            </div>
          `;
        }).join('')}
      </div>

      ${props.length ? `
        <div class="line"></div>
        <div class="eyebrow">ОСМОТР ОБСТАНОВКИ ОТСЕКА</div>
        <div class="grid2" style="margin-top:10px">
          ${props.map((prop) => {
            const inspected = s.world.inspectedProps.includes(prop.id);
            return `
              <div class="prop-card ${inspected ? 'inspected' : ''}">
                <div class="headrow">
                  <b>${prop.name}</b>
                  <span class="tiny ${inspected ? 'good' : 'muted'}">${inspected ? 'ОСМОТРЕНО' : 'НЕ ОСМОТРЕНО'}</span>
                </div>
                <div class="actions" style="margin-top:8px">
                  <button type="button" class="inspect-room-prop" data-prop="${prop.id}">
                    ${inspected ? '[ ОСМОТРЕТЬ ПОВТОРНО ]' : '[ ОБЫСКАТЬ / ОСМОТРЕТЬ ]'}
                  </button>
                </div>
              </div>
            `;
          }).join('')}
        </div>
        ${s.world.lastInspectionNote ? `
          <div class="mono-box tiny" style="margin-top:10px">${s.world.lastInspectionNote}</div>
        ` : ''}
      ` : ''}
    </div>
  `;

  container.querySelector('#goTerritoryBtn').onclick = () => goOutsideToTerritory();

  container.querySelectorAll('.room-tile').forEach((btn) => {
    btn.onclick = () => {
      s.world.lastInspectionNote = '';
      enterRoom(btn.dataset.room);
    };
  });

  container.querySelectorAll('.fix-obj-btn').forEach((btn) => {
    btn.onclick = () => openRepairModal(btn.dataset.equip, btn.dataset.fault);
  });

  container.querySelectorAll('.obj-act-btn').forEach((btn) => {
    btn.onclick = () => {
      const act = btn.dataset.action;
      if (act.startsWith('terminal:')) {
        openTerminalModal(act.slice('terminal:'.length));
      } else if (act === 'action:sleep') {
        restInQuarters(6);
      } else if (act === 'action:coffee') {
        drinkCoffee();
      }
    };
  });

  container.querySelectorAll('.inspect-room-prop').forEach((btn) => {
    btn.onclick = () => {
      const prop = props.find((p) => p.id === btn.dataset.prop);
      if (prop) inspectWorldProp(prop);
    };
  });
}
