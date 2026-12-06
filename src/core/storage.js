export const SAVE_KEY = 'negas_contour_sector0_v2';
export const LEGACY_SAVE_KEY = 'negas_contour_sector0_v1';

export function loadSavedState() {
  const api = window.notebookAppApi;
  let raw = null;

  try {
    raw = localStorage.getItem(SAVE_KEY) || localStorage.getItem(LEGACY_SAVE_KEY);
  } catch (err) {
    console.warn('localStorage restore unavailable', err);
  }

  if (!raw && api) {
    try {
      if (typeof api.getItem === 'function') raw = api.getItem(SAVE_KEY) || api.getItem(LEGACY_SAVE_KEY);
      else if (typeof api.get === 'function') raw = api.get(SAVE_KEY) || api.get(LEGACY_SAVE_KEY);
      else if (typeof api.loadState === 'function') raw = api.loadState(SAVE_KEY);
    } catch (err) {
      console.warn('Notebook API restore failed', err);
    }
  }

  if (!raw) return null;
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (parsed && typeof parsed === 'object' && !('then' in parsed)) {
      return parsed;
    }
  } catch (err) {
    console.warn('Progress parse failed', err);
  }
  return null;
}

export function persistState(state) {
  const serialized = JSON.stringify(state);
  try {
    localStorage.setItem(SAVE_KEY, serialized);
  } catch (err) {
    console.warn('localStorage save unavailable', err);
  }

  const api = window.notebookAppApi;
  if (api) {
    try {
      if (typeof api.setItem === 'function') api.setItem(SAVE_KEY, serialized);
      else if (typeof api.set === 'function') api.set(SAVE_KEY, state);
      else if (typeof api.saveState === 'function') api.saveState(SAVE_KEY, state);
      else if (typeof api.save === 'function') api.save(state);
    } catch (err) {
      console.warn('Notebook API save failed', err);
    }
  }
}

export function clearSavedState() {
  try {
    localStorage.removeItem(SAVE_KEY);
    localStorage.removeItem(LEGACY_SAVE_KEY);
  } catch (err) {
    console.warn('localStorage clear failed', err);
  }
}
