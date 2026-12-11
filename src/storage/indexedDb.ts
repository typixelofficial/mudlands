import {
  createDefaultCareerState,
  createPristineComponents,
  type PersistedPlayerState,
} from '../types/game';
import {
  DEFAULT_DISPLAY_SETTINGS,
  DEFAULT_MOBILE_SETTINGS,
  DEFAULT_VEHICLE_CUSTOMIZATION,
} from '../types/platform';
import {
  normalizeGraphicsQuality,
  normalizeWeatherType,
} from '../world/weatherSystem';

const DB_NAME = 'mudlands_game_db';
const DB_VERSION = 1;
const STORE_PROFILE = 'player_state';
const PRIMARY_KEY = 'default_driver';
const PRE_MIGRATION_BACKUP_KEY = 'default_driver_v3_backup';

export const STARTING_MONEY_INR = 15000;
export const SAVE_SCHEMA_VERSION = 4;

export const DEFAULT_PERSISTED_STATE: PersistedPlayerState = {
  id: PRIMARY_KEY,
  schemaVersion: SAVE_SCHEMA_VERSION,
  regionId: 'MUD-01',
  vehicleId: 'malabar-4x4-mk1',
  odometerKm: 0,
  moneyInr: STARTING_MONEY_INR,
  discoveredLandmarks: ['village-square'],
  discoveredDistricts: ['kozhikode'],
  keralaGeoPosition: null,
  lastPosition: null,
  lastYaw: 0,
  vehicleCondition: {
    fuelLiters: 68,
    tyrePressureTargetPsi: 30,
    components: createPristineComponents(30),
  },
  career: createDefaultCareerState(),
  customization: {
    ...DEFAULT_VEHICLE_CUSTOMIZATION,
    ownedCosmetics: [...DEFAULT_VEHICLE_CUSTOMIZATION.ownedCosmetics],
  },
  mobileSettings: { ...DEFAULT_MOBILE_SETTINGS },
  displaySettings: { ...DEFAULT_DISPLAY_SETTINGS },
  analyticsConsent: 'unset',
  settings: {
    timeOfDay: 10.4, // Late morning golden Kerala sun
    weather: 'clear',
    cameraMode: 'cockpit',
    audioMuted: false,
    audioVolume: 0.65,
    autoTimeCycle: true,
    timeScale: 1,
    autoWeatherCycle: false,
    touchControlsOverride: 'auto',
    graphicsQuality: 'high',
  },
  updatedAt: Date.now(),
};

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this browser environment.'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_PROFILE)) {
        db.createObjectStore(STORE_PROFILE, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB.'));
  });
}

export async function loadPlayerState(): Promise<PersistedPlayerState> {
  try {
    const db = await openDatabase();
    return await new Promise<PersistedPlayerState>((resolve) => {
      const tx = db.transaction(STORE_PROFILE, 'readonly');
      const store = tx.objectStore(STORE_PROFILE);
      const req = store.get(PRIMARY_KEY);

      req.onsuccess = () => {
        const result = req.result as PersistedPlayerState | undefined;
        if (!result) {
          resolve({
            ...DEFAULT_PERSISTED_STATE,
            vehicleCondition: {
              fuelLiters: 68,
              tyrePressureTargetPsi: 30,
              components: createPristineComponents(30),
            },
          });
          return;
        }
        const defaultComps = createPristineComponents(
          result.vehicleCondition?.tyrePressureTargetPsi ?? 30
        );
        const savedComps = result.vehicleCondition?.components;
        const defaultCareer = createDefaultCareerState();
        const savedCareer = result.career;

        // Non-destructive v3 -> v4 migration: snapshot original save once before upgrading
        if ((result.schemaVersion ?? 1) < SAVE_SCHEMA_VERSION) {
          try {
            const btx = db.transaction(STORE_PROFILE, 'readwrite');
            btx.objectStore(STORE_PROFILE).put({
              ...result,
              id: PRE_MIGRATION_BACKUP_KEY,
            });
          } catch {
            // Non-fatal backup write skip
          }
        }

        resolve({
          ...DEFAULT_PERSISTED_STATE,
          ...result,
          schemaVersion: SAVE_SCHEMA_VERSION,
          discoveredDistricts:
            Array.isArray(result.discoveredDistricts) && result.discoveredDistricts.length > 0
              ? Array.from(new Set(['kozhikode', ...result.discoveredDistricts]))
              : ['kozhikode'],
          keralaGeoPosition: result.keralaGeoPosition ?? null,
          moneyInr:
            typeof result.moneyInr === 'number' && Number.isFinite(result.moneyInr)
              ? result.moneyInr
              : STARTING_MONEY_INR,
          career: savedCareer
            ? {
                ...defaultCareer,
                ...savedCareer,
                unlockedVehicles: Array.isArray(savedCareer.unlockedVehicles)
                  ? Array.from(new Set(['malabar-4x4-mk1', ...savedCareer.unlockedVehicles]))
                  : defaultCareer.unlockedVehicles,
                completedMissionIds: Array.isArray(savedCareer.completedMissionIds)
                  ? savedCareer.completedMissionIds
                  : [],
                tollTransactions: Array.isArray(savedCareer.tollTransactions)
                  ? savedCareer.tollTransactions.slice(0, 60)
                  : [],
                trafficFines: Array.isArray(savedCareer.trafficFines)
                  ? savedCareer.trafficFines.slice(0, 60)
                  : [],
                deliveryRecords: Array.isArray(savedCareer.deliveryRecords)
                  ? savedCareer.deliveryRecords.slice(0, 60)
                  : [],
                walletLedger: Array.isArray(savedCareer.walletLedger)
                  ? savedCareer.walletLedger.slice(0, 100)
                  : [],
              }
            : defaultCareer,
          customization: {
            ...DEFAULT_VEHICLE_CUSTOMIZATION,
            ...(result.customization ?? {}),
            ownedCosmetics: Array.isArray(result.customization?.ownedCosmetics)
              ? Array.from(
                  new Set([
                    ...DEFAULT_VEHICLE_CUSTOMIZATION.ownedCosmetics,
                    ...result.customization.ownedCosmetics,
                  ])
                )
              : [...DEFAULT_VEHICLE_CUSTOMIZATION.ownedCosmetics],
          },
          mobileSettings: {
            ...DEFAULT_MOBILE_SETTINGS,
            ...(result.mobileSettings ?? {}),
          },
          displaySettings: {
            ...DEFAULT_DISPLAY_SETTINGS,
            ...(result.displaySettings ?? {}),
          },
          analyticsConsent:
            result.analyticsConsent === 'granted' || result.analyticsConsent === 'declined'
              ? result.analyticsConsent
              : 'unset',
          vehicleCondition: {
            fuelLiters:
              typeof result.vehicleCondition?.fuelLiters === 'number'
                ? result.vehicleCondition.fuelLiters
                : 68,
            tyrePressureTargetPsi:
              typeof result.vehicleCondition?.tyrePressureTargetPsi === 'number'
                ? result.vehicleCondition.tyrePressureTargetPsi
                : 30,
            components: savedComps
              ? {
                  ...defaultComps,
                  ...savedComps,
                  headlights: {
                    ...defaultComps.headlights,
                    ...(savedComps.headlights ?? {}),
                  },
                  suspension:
                    Array.isArray(savedComps.suspension) && savedComps.suspension.length === 4
                      ? (savedComps.suspension as [number, number, number, number])
                      : defaultComps.suspension,
                  tyres:
                    Array.isArray(savedComps.tyres) && savedComps.tyres.length === 4
                      ? (savedComps.tyres as typeof defaultComps.tyres)
                      : defaultComps.tyres,
                }
              : defaultComps,
          },
          settings: {
            ...DEFAULT_PERSISTED_STATE.settings,
            ...(result.settings ?? {}),
            weather: normalizeWeatherType(result.settings?.weather),
            graphicsQuality: normalizeGraphicsQuality(result.settings?.graphicsQuality),
            timeScale:
              typeof result.settings?.timeScale === 'number' && Number.isFinite(result.settings.timeScale)
                ? result.settings.timeScale
                : 1,
            autoWeatherCycle: Boolean(result.settings?.autoWeatherCycle),
          },
        });
      };

      req.onerror = () => resolve({ ...DEFAULT_PERSISTED_STATE });
    });
  } catch {
    return { ...DEFAULT_PERSISTED_STATE };
  }
}

export async function savePlayerState(state: PersistedPlayerState): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_PROFILE, 'readwrite');
      const store = tx.objectStore(STORE_PROFILE);
      store.put({
        ...state,
        id: PRIMARY_KEY,
        schemaVersion: SAVE_SCHEMA_VERSION,
        updatedAt: Date.now(),
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Gracefully ignore persistence failures (e.g. private browsing restrictions)
  }
}

export async function rollbackToPreMigrationBackup(): Promise<boolean> {
  try {
    const db = await openDatabase();
    return await new Promise<boolean>((resolve) => {
      const tx = db.transaction(STORE_PROFILE, 'readwrite');
      const store = tx.objectStore(STORE_PROFILE);
      const req = store.get(PRE_MIGRATION_BACKUP_KEY);
      req.onsuccess = () => {
        const backup = req.result as PersistedPlayerState | undefined;
        if (!backup) {
          resolve(false);
          return;
        }
        store.put({ ...backup, id: PRIMARY_KEY, updatedAt: Date.now() });
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      };
      req.onerror = () => resolve(false);
    });
  } catch {
    return false;
  }
}
