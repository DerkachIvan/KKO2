import { PROFILES, RADAR_STATIONS } from '../data/loreData.js';

export function validDms(value, maxDegrees) {
  if (!/^\d{2} \d{2} \d{2}$/.test(value)) return false;
  const [degrees, minutes, seconds] = value.split(' ').map(Number);
  return (
    degrees <= maxDegrees &&
    minutes < 60 &&
    seconds < 60 &&
    (degrees < maxDegrees || (minutes === 0 && seconds === 0))
  );
}

export function profileKeyForPoint(point) {
  if (!point) return '';
  return (
    Object.keys(PROFILES).find(
      (key) => PROFILES[key].lat.test(point.lat) && PROFILES[key].lon.test(point.lon)
    ) || ''
  );
}

export function selectedPoint(state, device) {
  return state.registeredPoints.find((p) => p.id === state.pointSelections[device]) || null;
}

export function stationForPoint(point) {
  if (!point) return null;
  return RADAR_STATIONS.find((s) => s.lat === point.lat && s.lon === point.lon) || null;
}

export function activeRadarConnection(state) {
  const station = RADAR_STATIONS.find((item) => item.id === state.activeStationId);
  const point = state.registeredPoints.find((item) => item.id === state.activeStationPointId);
  return station && point && state.stationConnections[station.id] === point.id
    ? { station, point }
    : null;
}

export function stationIsAvailable(state, station) {
  if (!station) return false;
  if (station.id === 'ps12') return true;
  if (station.id === 'ps08') return !!state.triangulatorSolved?.ps12 || !!state.stationSolved?.ps12;
  if (station.id === 'ps03') return !!state.triangulatorSolved?.ps08 || !!state.stationSolved?.ps08;
  return false;
}

export function stationCaptures(state, station) {
  if (!station) return [];
  return station.id === 'ps12' ? state.beacons : (state.stationScans[station.id] || []);
}

export function stationCaptureCount(state, station) {
  const list = stationCaptures(state, station);
  return list.filter((id) => station.beacons.some((b) => b.id === id)).length;
}

export function effectiveSyncValues(syncValues) {
  const [alpha, beta, gamma] = syncValues;
  return [
    alpha + 0.2 * (beta - 50),
    beta + 0.6 * (alpha - 50) + 0.4 * (gamma - 50),
    gamma - 0.8 * (beta - 50)
  ].map((v) => Math.max(0, Math.min(100, v)));
}

export const TRIANGULATION_CENTER = { x: 400, y: 230 };

export function triangulationOrigins(station) {
  return station.beacons.map((beacon, index) => {
    const radians = (beacon.az * Math.PI) / 180;
    const distance = [175, 195, 215][index] || 190;
    return {
      beacon,
      x: TRIANGULATION_CENTER.x - Math.sin(radians) * distance,
      y: TRIANGULATION_CENTER.y + Math.cos(radians) * distance
    };
  });
}

export function intersectTriangulationRays(first, firstAngle, second, secondAngle) {
  const a = (firstAngle * Math.PI) / 180;
  const b = (secondAngle * Math.PI) / 180;
  const d1 = { x: Math.sin(a), y: -Math.cos(a) };
  const d2 = { x: Math.sin(b), y: -Math.cos(b) };
  const denom = d1.x * d2.y - d1.y * d2.x;
  if (Math.abs(denom) < 1e-8) return null;
  const delta = { x: second.x - first.x, y: second.y - first.y };
  const t = (delta.x * d2.y - delta.y * d2.x) / denom;
  const u = (delta.x * d1.y - delta.y * d1.x) / denom;
  return { x: first.x + t * d1.x, y: first.y + t * d1.y, forward: t >= 0 && u >= 0 };
}

export function getTriangulationAntennaStatus(state) {
  const ant = state?.equipment?.antenna_array;
  const alignment = typeof ant?.alignment === 'number' ? ant.alignment : 100;
  const faulted = !!(ant?.faults && ant.faults.length > 0);
  const ok = !faulted && alignment >= 80;
  const angularError = faulted
    ? 14
    : alignment >= 80
      ? Number(((100 - alignment) * 0.025).toFixed(1))
      : Number(((100 - alignment) * 0.25).toFixed(1));
  return { alignment, faulted, ok, angularError };
}

export function calculateTriangulation(state, station) {
  const angleMap = state.triangulatorAngles[station.id] || {};
  const angles = station.beacons.map((b) =>
    angleMap[b.id] === undefined ? NaN : Number(angleMap[b.id])
  );
  const antStatus = getTriangulationAntennaStatus(state);
  if (!angles.every((v) => Number.isInteger(v) && v >= 0 && v <= 359)) {
    return {
      ready: false,
      converged: false,
      angles,
      effectiveAngles: angles,
      intersections: [],
      antennaAlignment: antStatus.alignment,
      angularError: antStatus.angularError,
      antennaOk: antStatus.ok,
      antennaFaulted: antStatus.faulted
    };
  }
  const driftDirs = [-1, 1, -0.7];
  const effectiveAngles = antStatus.ok
    ? angles
    : angles.map((ang, idx) => (ang + driftDirs[idx] * antStatus.angularError + 360) % 360);

  const origins = triangulationOrigins(station);
  const pairs = [[0, 1], [0, 2], [1, 2]];
  const intersections = pairs.map(([i, j]) =>
    intersectTriangulationRays(origins[i], effectiveAngles[i], origins[j], effectiveAngles[j])
  );
  if (intersections.some((pt) => !pt)) {
    return {
      ready: true,
      converged: false,
      angles,
      effectiveAngles,
      origins,
      intersections: [],
      antennaAlignment: antStatus.alignment,
      angularError: antStatus.angularError,
      antennaOk: antStatus.ok,
      antennaFaulted: antStatus.faulted
    };
  }
  const point = {
    x: intersections.reduce((s, p) => s + p.x, 0) / intersections.length,
    y: intersections.reduce((s, p) => s + p.y, 0) / intersections.length
  };
  const spread = Math.max(...intersections.map((p) => Math.hypot(p.x - point.x, p.y - point.y)));
  const centerError = Math.hypot(point.x - TRIANGULATION_CENTER.x, point.y - TRIANGULATION_CENTER.y);
  const forward = intersections.every((p) => p.forward);
  const matches = angles.every((ang, idx) => ang === station.beacons[idx].az);
  const inside = point.x >= 8 && point.x <= 792 && point.y >= 8 && point.y <= 452;
  return {
    ready: true,
    converged: antStatus.ok && forward && inside && spread < 1.5 && centerError < 1.5 && matches,
    angles,
    effectiveAngles,
    origins,
    intersections,
    point,
    antennaAlignment: antStatus.alignment,
    angularError: antStatus.angularError,
    antennaOk: antStatus.ok,
    antennaFaulted: antStatus.faulted
  };
}

export function recalculateClearance(state) {
  const lvl1 = state.calibrated && state.anomalyConfirmed ? 1 : 0;
  const lvl2 = state.radarSolved && state.syncSolved?.core ? 2 : 0;
  const lvl3 = state.fieldDone && state.zeroPhase && state.evidence ? 3 : 0;
  state.clearanceLevel = Math.max(state.clearanceLevel || 0, lvl1, lvl2, lvl3);
  return state.clearanceLevel;
}

export function getRankLabel(clearanceLevel) {
  if (clearanceLevel >= 3) return '[ДОПУСК: ВНУТРЕННИЙ ПЕРИМЕТР]';
  if (clearanceLevel === 2) return '[ПЕЛЕНГАТОР-АНАЛИТИК]';
  if (clearanceLevel === 1) return '[ОПЕРАТОР ЭФИРА]';
  return '[ДЕЖУРНЫЙ ЭЛЕКТРОМОНТЁР]';
}
