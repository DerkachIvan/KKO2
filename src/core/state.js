import { loadSavedState, persistState } from './storage.js';
import { bus } from './eventBus.js';
import { createInitialEquipment } from '../data/worldData.js';

export function createDefaultState() {
  return {
    version: 2,
    day: 1,
    timeMinutes: 8 * 60, // 08:00
    stamina: 100,
    battery: 100,
    noise: 12,
    lightTemp: 2700,

    currentLocation: { type: 'room', id: 'control_room' },

    power: {
      gridOnline: true,
      generatorRunning: false,
      generatorFuel: 85,
      breakers: {
        control_room: true,
        radio_room: true,
        server_room: true,
        security_post: true,
        workshop: true,
        living_quarters: true
      }
    },

    equipment: createInitialEquipment(),

    inventory: [
      { id: 'multimeter', qty: 1 },
      { id: 'breaker_key', qty: 1 },
      { id: 'flashlight', qty: 1 },
      { id: 'fuse', qty: 1 }
    ],
    equippedItem: 'multimeter',
    warehouse: {
      multimeter: 1,
      breaker_key: 1,
      soldering_iron: 1,
      wrench: 1,
      flashlight: 1,
      fuse: 4,
      cable_coil: 3,
      filter_board: 2,
      relay_block: 2,
      fuel_can: 3,
      coolant: 3,
      thermos_coffee: 0
    },

    signals: {
      freq: 1.50,
      polarization: 'V',
      antennaAzimuth: 90,
      activeDownload: null, // { id, progress, total }
      downloadedIds: [],
      archivedSignalIds: [],
      selectedSignalId: ''
    },

    storyAckChapter: '',

    dailyShift: {
      day: 1,
      tasks: [],
      submitted: false,
      totalShiftsCompleted: 0,
      credits: 40,
      reputation: 60,
      streak: 0,
      missedShifts: 0,
      signalsArchivedToday: 0,
      newSignalArchivedToday: false,
      verifiedSignalToday: false,
      checkedCamerasToday: false,
      snappedCctvToday: false,
      upgrades: [],
      lastDispatchMsg: ''
    },

    world: {
      discoveredNodes: [
        'base',
        'antenna_field',
        'transformer_east',
        'water_tower_87',
        'forest_cordon',
        'rer_post_24',
        'ravine_bridge',
        'ps12',
        'ps08',
        'ps03'
      ],
      lootedNodes: [],
      inspectedProps: [],
      foundNotes: [],
      playerNotes: '',
      lastInspectionNote: '',
      fieldMastsAligned: true,
      lastTravelNote: 'Смена началась. Осмотрите станцию и прилегающую территорию.'
    },

    cameras: {
      selectedCam: 'cam_gate',
      nightVision: true,
      sightings: [],
      capturedFrames: []
    },

    anomalies: {
      tension: 10,
      lastEventTime: 0,
      accumulatedMinutes: 0,
      recentMessage: '',
      phantomLightRoom: null,
      history: []
    },

    logs: [
      '[08:00] СИСТЕМА: Станция РЭС «Северный рубеж» переведена в рабочий режим.',
      '[08:00] ДЕЖУРСТВО: Проверьте рабочий ПК в диспетчерской и сменный архив.'
    ],

    // Canonical KKO state preserved cleanly
    clearanceLevel: 0,
    calibrated: false,
    anomalyConfirmed: false,
    radarSolved: false,
    beacons: [],
    stationScans: { ps12: [], ps08: [], ps03: [] },
    stationDecoded: {},
    stationRepairSolved: {},
    stationSolved: {},
    stationConnections: {},
    measuredFrequencies: {},
    stationSurvey: {
      ps12: { samples: [], decoded: false, version: 2 },
      ps08: { samples: [], decoded: false, version: 2 },
      ps03: { samples: [], decoded: false, version: 2 }
    },
    activeStationId: '',
    activeStationPointId: '',
    triangulatorSolved: {},
    triangulatorAngles: { ps12: {}, ps08: {}, ps03: {} },
    syncTargets: [],
    syncValues: [50, 50, 50],
    syncSolved: {},
    carrier: '',
    selectedBeacon: '',
    seenWaterfall: false,
    fieldStep: 0,
    fieldDone: false,
    zeroPhase: false,
    evidence: false,
    archiveRead: [],
    registeredPoints: [],
    pointSelections: { manifest: '', radar: '', s04: '' },
    galleryNegative: false
  };
}

function mergeDeep(target, source) {
  if (!source || typeof source !== 'object') return target;
  for (const key of Object.keys(source)) {
    const val = source[key];
    if (Array.isArray(val)) {
      target[key] = val.slice();
    } else if (val && typeof val === 'object' && target[key] && typeof target[key] === 'object' && !Array.isArray(target[key])) {
      mergeDeep(target[key], val);
    } else if (val !== undefined) {
      target[key] = val;
    }
  }
  return target;
}

class StateStore {
  constructor() {
    this.state = this._init();
  }

  _init() {
    const base = createDefaultState();
    const saved = loadSavedState();
    if (!saved) return base;

    const merged = mergeDeep(base, saved);
    // Ensure equipment defaults exist if migrating from v1
    const freshEq = createInitialEquipment();
    for (const id of Object.keys(freshEq)) {
      if (!merged.equipment[id]) {
        merged.equipment[id] = freshEq[id];
      }
    }
    if (!Array.isArray(merged.registeredPoints)) merged.registeredPoints = [];
    if (!Array.isArray(merged.archiveRead)) merged.archiveRead = [];
    if (!Array.isArray(merged.beacons)) merged.beacons = [];
    if (!Array.isArray(merged.world.inspectedProps)) merged.world.inspectedProps = [];
    if (!Array.isArray(merged.world.foundNotes)) merged.world.foundNotes = [];
    if (typeof merged.world.playerNotes !== 'string') merged.world.playerNotes = '';
    if (typeof merged.world.lastInspectionNote !== 'string') merged.world.lastInspectionNote = '';
    if (typeof merged.dailyShift.credits !== 'number') merged.dailyShift.credits = 40;
    if (typeof merged.dailyShift.reputation !== 'number') merged.dailyShift.reputation = 60;
    if (typeof merged.dailyShift.streak !== 'number') merged.dailyShift.streak = 0;
    if (typeof merged.dailyShift.missedShifts !== 'number') merged.dailyShift.missedShifts = 0;
    if (typeof merged.dailyShift.signalsArchivedToday !== 'number') merged.dailyShift.signalsArchivedToday = 0;
    if (!Array.isArray(merged.dailyShift.upgrades)) merged.dailyShift.upgrades = [];
    if (typeof merged.dailyShift.lastDispatchMsg !== 'string') merged.dailyShift.lastDispatchMsg = '';
    if (!merged.measuredFrequencies || typeof merged.measuredFrequencies !== 'object') merged.measuredFrequencies = {};
    if (typeof merged.anomalies.accumulatedMinutes !== 'number') merged.anomalies.accumulatedMinutes = 0;
    const ant = merged.equipment?.antenna_array;
    if (ant) {
      if (typeof ant.alignment !== 'number') ant.alignment = 92;
      if (!Array.isArray(ant.mastTuning) || ant.mastTuning.length !== 3) ant.mastTuning = [58, 44, 70];
      if (!Array.isArray(ant.mastTargets) || ant.mastTargets.length !== 3) ant.mastTargets = [62, 40, 74];
    }
    for (const openId of ['base', 'antenna_field', 'transformer_east', 'water_tower_87', 'forest_cordon', 'rer_post_24', 'ravine_bridge', 'ps12', 'ps08', 'ps03']) {
      if (!merged.world.discoveredNodes.includes(openId)) {
        merged.world.discoveredNodes.push(openId);
      }
    }
    return merged;
  }

  get() {
    return this.state;
  }

  save() {
    persistState(this.state);
    bus.emit('state:saved', this.state);
  }

  addLog(msg) {
    const s = this.state;
    const h = String(Math.floor(s.timeMinutes / 60) % 24).padStart(2, '0');
    const m = String(s.timeMinutes % 60).padStart(2, '0');
    const line = `[Д${s.day} ${h}:${m}] ${msg}`;
    s.logs.unshift(line);
    if (s.logs.length > 60) s.logs.length = 60;
    bus.emit('log:added', line);
  }

  reset() {
    this.state = createDefaultState();
    this.save();
    bus.emit('state:reset', this.state);
  }
}

export const store = new StateStore();
