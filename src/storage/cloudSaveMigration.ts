import type { PersistedPlayerState } from '../types/game';
import type { AnalyticsConsentStatus, CloudSaveEnvelope } from '../types/platform';
import { SAVE_SCHEMA_VERSION, loadPlayerState, savePlayerState } from './indexedDb';

function computeSimpleChecksum(serialized: string): string {
  let hash = 2166136261;
  for (let i = 0; i < serialized.length; i++) {
    hash ^= serialized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function detectRuntimePlatform(): 'web' | 'android' | 'windows' {
  if (typeof window === 'undefined') return 'web';
  const w = window as unknown as {
    Capacitor?: unknown;
    __TAURI_INTERNALS__?: unknown;
  };
  if (w.Capacitor) return 'android';
  if (w.__TAURI_INTERNALS__) return 'windows';
  return 'web';
}

export async function exportSaveBackupEnvelope(): Promise<CloudSaveEnvelope> {
  const current = await loadPlayerState();
  const payloadStr = JSON.stringify(current);
  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    gameVersion: '0.13.0',
    exportedAt: new Date().toISOString(),
    sourcePlatform: detectRuntimePlatform(),
    checksum: computeSimpleChecksum(payloadStr),
    payload: current,
  };
}

export async function importSaveBackupEnvelope(
  rawJson: string
): Promise<{ ok: boolean; error?: string; state?: PersistedPlayerState }> {
  try {
    const parsed = JSON.parse(rawJson) as Partial<CloudSaveEnvelope>;
    if (!parsed || typeof parsed !== 'object' || !parsed.payload || typeof parsed.payload !== 'object') {
      return { ok: false, error: 'Backup file is missing a valid MUDLANDS save payload.' };
    }
    const payload = parsed.payload as Partial<PersistedPlayerState>;
    if (typeof payload.odometerKm !== 'number' || !Array.isArray(payload.discoveredLandmarks)) {
      return { ok: false, error: 'Backup payload does not match MUDLANDS player save schema.' };
    }
    const serialized = JSON.stringify(payload);
    if (parsed.checksum && parsed.checksum !== computeSimpleChecksum(serialized)) {
      return { ok: false, error: 'Backup file checksum mismatch (file may be modified or corrupted).' };
    }
    const existing = await loadPlayerState();
    const merged: PersistedPlayerState = {
      ...existing,
      ...payload,
      id: 'default_driver',
      schemaVersion: SAVE_SCHEMA_VERSION,
      updatedAt: Date.now(),
    };
    await savePlayerState(merged);
    return { ok: true, state: merged };
  } catch {
    return { ok: false, error: 'Could not parse JSON backup file.' };
  }
}

export function trackAnonymousEvent(
  consent: AnalyticsConsentStatus,
  event:
    | 'session_start'
    | 'session_end'
    | 'download_click'
    | 'vehicle_used'
    | 'cosmetic_equipped'
    | 'landmark_discovered'
    | 'purchase_attempt',
  key?: string,
  durationMinutes?: number
): void {
  if (consent !== 'granted' || typeof fetch === 'undefined') return;
  void fetch('/api/analytics/event', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      consentGranted: true,
      event,
      key,
      durationMinutes,
    }),
    keepalive: true,
  }).catch(() => {
    // Non-blocking anonymous telemetry failure is silently ignored
  });
}
