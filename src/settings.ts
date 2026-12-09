/** Display and sound settings, kept between visits in localStorage. */
export type Zoom = "fit" | 1 | 2 | 3;

export interface Settings {
  sound: boolean;
  zoom: Zoom;
  crt: boolean;
}

export const DEFAULT_SETTINGS: Settings = { sound: true, zoom: "fit", crt: true };

const KEY = "startrek.settings";
export const ZOOM_STEPS: readonly Zoom[] = ["fit", 1, 2, 3];

/** Parse stored settings, falling back to defaults for anything missing or invalid. */
export function parseSettings(raw: string | null): Settings {
  if (!raw) return { ...DEFAULT_SETTINGS };
  try {
    const data = JSON.parse(raw) as Partial<Settings>;
    return {
      sound: typeof data.sound === "boolean" ? data.sound : DEFAULT_SETTINGS.sound,
      zoom: ZOOM_STEPS.includes(data.zoom as Zoom) ? (data.zoom as Zoom) : DEFAULT_SETTINGS.zoom,
      crt: typeof data.crt === "boolean" ? data.crt : DEFAULT_SETTINGS.crt,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function loadSettings(): Settings {
  try {
    return parseSettings(localStorage.getItem(KEY));
  } catch {
    return { ...DEFAULT_SETTINGS }; // storage blocked (private mode, sandbox)
  }
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Not fatal: settings just won't be remembered.
  }
}

export function nextZoom(zoom: Zoom): Zoom {
  const i = ZOOM_STEPS.indexOf(zoom);
  return ZOOM_STEPS[(i + 1) % ZOOM_STEPS.length] ?? "fit";
}

export function zoomLabel(zoom: Zoom): string {
  return zoom === "fit" ? "FIT" : `${zoom}x`;
}
