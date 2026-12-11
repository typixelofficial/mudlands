import { useCallback, useEffect, useRef, useState } from 'react';
import { MudlandsCanvas } from './scene/MudlandsCanvas';
import { GameHUD } from './ui/GameHUD';
import { EnvironmentDrawer } from './ui/EnvironmentDrawer';
import { VehicleDiagnosticsDrawer } from './ui/VehicleDiagnosticsDrawer';
import { ServiceStationModal } from './ui/ServiceStationModal';
import { CosmeticShopModal } from './ui/CosmeticShopModal';
import { PauseAndSettingsModal } from './ui/PauseAndSettingsModal';
import { TouchControls } from './ui/TouchControls';
import { LoadingOverlay } from './ui/LoadingOverlay';
import { MusicPlayerWidget } from './ui/MusicPlayerWidget';
import { InGamePhoneModal } from './ui/InGamePhoneModal';
import { MissionsAndCareerModal } from './ui/MissionsAndCareerModal';
import { KeralaFullMapModal } from './ui/KeralaFullMapModal';
import { VehicleInfotainmentModal } from './ui/VehicleInfotainmentModal';
import { MultiplayerHubModal } from './ui/MultiplayerHubModal';
import { MultiplayerOverlayHUD } from './ui/MultiplayerOverlayHUD';
import { DevDiagnosticsPanel } from './ui/DevDiagnosticsPanel';
import { OfficialWebsite } from './website/OfficialWebsite';
import { LegalPages } from './website/LegalPages';
import { AdminDashboard } from './website/AdminDashboard';
import { CinematicOpeningScreen } from './garage/CinematicOpeningScreen';
import {
  GameGarageScreen,
  type GarageTopTab,
  type PlayLaunchIntent,
} from './garage/GameGarageScreen';
import { MainGameMenu } from './garage/MainGameMenu';
import { SmartphoneControllerPage } from './controller/SmartphoneControllerPage';
import { useGameStore } from './store/useGameStore';
import { loadPlayerState, savePlayerState } from './storage/indexedDb';
import { trackAnonymousEvent } from './storage/cloudSaveMigration';
import { soundEngine } from './audio/soundEngine';
import { cabinMusicPlayer } from './audio/musicPlayer';
import { companionControllerClient } from './network/companionControllerClient';

const VALID_ROUTES = new Set([
  '/play',
  '/menu',
  '/garage',
  '/controller',
  '/website',
  '/privacy',
  '/terms',
  '/admin',
]);

function normalizeRoutePath(rawPath: string): string {
  const trimmed = (rawPath || '/').replace(/\/+$/, '') || '/';
  return VALID_ROUTES.has(trimmed) ? trimmed : '/';
}

function resolveInitialRoute(): string {
  if (typeof window === 'undefined') return '/';
  const fromPath = normalizeRoutePath(window.location.pathname || '/');
  if (fromPath !== '/') return fromPath;
  const hash = window.location.hash || '';
  if (hash.startsWith('#/')) {
    return normalizeRoutePath(hash.slice(1).split('?')[0]);
  }
  return '/';
}

function MudlandsGameShell({
  onNavigate,
  launchIntent,
  onConsumeLaunchIntent,
}: {
  onNavigate: (path: string) => void;
  launchIntent: PlayLaunchIntent | null;
  onConsumeLaunchIntent: () => void;
}) {
  const launchIntentRef = useRef(launchIntent);
  const consumeIntentRef = useRef(onConsumeLaunchIntent);
  launchIntentRef.current = launchIntent;
  consumeIntentRef.current = onConsumeLaunchIntent;

  // Hydrate progress, wallet, vehicle condition, cosmetics & settings from IndexedDB on boot and persist periodically
  useEffect(() => {
    let active = true;
    const sessionStartMs = Date.now();

    fetch('/api/economy')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.economy) {
          useGameStore.getState().setEconomyConfig(data.economy);
        }
      })
      .catch(() => {
        // Offline or local mode keeps balanced defaults
      });

    loadPlayerState().then((saved) => {
      if (!active) return;
      const st = useGameStore.getState();
      st.hydrateFromStorage({
        vehicleId: saved.vehicleId,
        odometerKm: saved.odometerKm,
        moneyInr: saved.moneyInr,
        discoveredLandmarks: saved.discoveredLandmarks,
        discoveredDistricts: saved.discoveredDistricts,
        keralaGeoPosition: saved.keralaGeoPosition ?? null,
        timeOfDay: saved.settings.timeOfDay,
        weather: saved.settings.weather,
        cameraMode: saved.settings.cameraMode,
        audioMuted: saved.settings.audioMuted,
        audioVolume: saved.settings.audioVolume,
        autoTimeCycle: saved.settings.autoTimeCycle,
        timeScale: saved.settings.timeScale,
        autoWeatherCycle: saved.settings.autoWeatherCycle,
        touchControlsOverride: saved.settings.touchControlsOverride,
        graphicsQuality: saved.settings.graphicsQuality,
        lastPosition: saved.lastPosition,
        lastYaw: saved.lastYaw,
        vehicleCondition: saved.vehicleCondition,
        career: saved.career,
        customization: saved.customization,
        mobileSettings: saved.mobileSettings,
        displaySettings: saved.displaySettings,
        analyticsConsent: saved.analyticsConsent,
      });

      // Apply exact launch mode chosen from 3D Garage or Main Game Menu
      const pendingIntent = launchIntentRef.current;
      if (pendingIntent) {
        const latest = useGameStore.getState();
        latest.setPaused(false);
        if (pendingIntent.mode === 'career') {
          latest.openPanel('missions');
        } else if (pendingIntent.mode === 'missions') {
          if (pendingIntent.missionId) {
            latest.startMission(pendingIntent.missionId);
            latest.closePanels();
          } else {
            latest.openPanel('missions');
          }
        } else if (pendingIntent.mode === 'kerala_deploy') {
          latest.deployToKeralaLocation(
            pendingIntent.lat,
            pendingIntent.lon,
            pendingIntent.label
          );
          latest.closePanels();
        } else if (pendingIntent.mode === 'map') {
          if (pendingIntent.landmarkId) {
            latest.setNavigationTargetId(pendingIntent.landmarkId);
            latest.closePanels();
          } else {
            latest.openPanel('kerala_map');
          }
        } else {
          latest.closePanels();
        }
        consumeIntentRef.current();
      }

      if (saved.analyticsConsent === 'granted') {
        trackAnonymousEvent('granted', 'session_start');
        trackAnonymousEvent('granted', 'vehicle_used', saved.vehicleId || 'malabar-4x4-mk1');
      }
    });

    const persistSnapshot = () => {
      const s = useGameStore.getState();
      if (!s.isPhysicsReady) return;
      const yawRad = (-s.telemetry.headingDeg * Math.PI) / 180;
      void savePlayerState({
        id: 'default_driver',
        schemaVersion: 4,
        regionId: s.activeRegionId,
        vehicleId: s.activeVehicleId,
        odometerKm: s.odometerKm,
        moneyInr: s.moneyInr,
        discoveredLandmarks: s.discoveredLandmarks,
        discoveredDistricts: s.discoveredDistricts,
        keralaGeoPosition: {
          worldX: s.keralaGeoTelemetry.worldX,
          worldZ: s.keralaGeoTelemetry.worldZ,
          lat: s.keralaGeoTelemetry.lat,
          lon: s.keralaGeoTelemetry.lon,
          districtId: s.keralaGeoTelemetry.districtId,
        },
        lastPosition: s.telemetry.position,
        lastYaw: yawRad,
        vehicleCondition: {
          fuelLiters: s.telemetry.fuelLiters,
          tyrePressureTargetPsi: s.tyrePressureTargetPsi,
          components: {
            ...s.telemetry.components,
            headlights: { ...s.telemetry.components.headlights },
            suspension: [...s.telemetry.components.suspension] as [number, number, number, number],
            tyres: s.telemetry.components.tyres.map((t) => ({ ...t })) as typeof s.telemetry.components.tyres,
          },
        },
        career: {
          ...s.career,
          unlockedVehicles: [...s.career.unlockedVehicles],
          completedMissionIds: [...s.career.completedMissionIds],
          activeMission: s.career.activeMission ? { ...s.career.activeMission } : null,
          deliveryRecords: [...s.career.deliveryRecords],
          tollTransactions: [...s.career.tollTransactions],
          trafficFines: [...s.career.trafficFines],
          walletLedger: [...s.career.walletLedger],
        },
        customization: {
          ...s.customization,
          ownedCosmetics: [...s.customization.ownedCosmetics],
          perVehicleBuilds: { ...(s.customization.perVehicleBuilds ?? {}) },
        },
        mobileSettings: { ...s.mobileSettings },
        displaySettings: { ...s.displaySettings },
        analyticsConsent: s.analyticsConsent,
        settings: {
          timeOfDay: s.timeOfDay,
          weather: s.weather,
          cameraMode: s.cameraMode,
          audioMuted: s.audioMuted,
          audioVolume: s.audioVolume,
          autoTimeCycle: s.autoTimeCycle,
          timeScale: s.timeScale,
          autoWeatherCycle: s.autoWeatherCycle,
          touchControlsOverride: s.touchControlsOverride,
          graphicsQuality: s.graphicsQuality,
        },
        updatedAt: Date.now(),
      });
    };

    const handleAndroidBack = () => {
      const st = useGameStore.getState();
      if (st.activePanel !== 'none') {
        st.closePanels();
      } else {
        st.togglePaused();
      }
    };

    companionControllerClient.startHostSession();

    const saveTimer = window.setInterval(persistSnapshot, 8000);
    window.addEventListener('beforeunload', persistSnapshot);
    window.addEventListener('mudlands:flush-save', persistSnapshot);
    window.addEventListener('mudlands:android-back', handleAndroidBack);

    return () => {
      active = false;
      companionControllerClient.stopHostSession();
      window.clearInterval(saveTimer);
      window.removeEventListener('beforeunload', persistSnapshot);
      window.removeEventListener('mudlands:flush-save', persistSnapshot);
      window.removeEventListener('mudlands:android-back', handleAndroidBack);
      persistSnapshot();
      const minutes = (Date.now() - sessionStartMs) / 60_000;
      const consent = useGameStore.getState().analyticsConsent;
      if (consent === 'granted' && minutes > 0.1) {
        trackAnonymousEvent('granted', 'session_end', undefined, minutes);
      }
      soundEngine.dispose();
      cabinMusicPlayer.dispose();
    };
  }, []);

  // Global keyboard shortcuts & first-gesture Web Audio unlock
  useEffect(() => {
    const unlockAudio = () => soundEngine.unlock();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      soundEngine.unlock();

      const store = useGameStore.getState();

      // Hold-to-operate winch reel / pay-out & horn controls
      if (e.code === 'KeyJ') {
        store.setWinchReelIn(true);
        return;
      }
      if (e.code === 'KeyO') {
        store.setWinchPayOut(true);
        return;
      }
      if (e.code === 'KeyH' && !e.shiftKey) {
        store.setHornActive(true);
        return;
      }

      if (e.repeat) return;

      switch (e.code) {
        case 'KeyC':
          store.cycleCameraMode();
          break;
        case 'Digit1':
          store.setCameraMode('cockpit');
          break;
        case 'Digit2':
          store.setCameraMode('chase');
          break;
        case 'Digit3':
          store.toggleRearCamera();
          break;
        case 'Slash':
          e.preventDefault();
          store.togglePanel('infotainment');
          break;
        case 'KeyM':
          store.toggleMusicPlay();
          break;
        case 'KeyU':
          store.toggleSeatBelt();
          soundEngine.playSeatbeltClick();
          break;
        case 'KeyV':
          store.cycleWiperMode();
          break;
        case 'KeyZ':
          store.toggleIndicator('left');
          break;
        case 'KeyX':
          store.toggleIndicator('right');
          break;
        case 'KeyB':
          store.toggleIndicator('hazard');
          break;
        case 'KeyG':
          store.toggleInteriorLight();
          break;
        case 'KeyF':
          store.toggleDefog();
          break;
        case 'KeyQ':
          store.cycleDrivetrain();
          break;
        case 'KeyE':
          store.toggleDiffLock();
          break;
        case 'KeyL':
          if (e.shiftKey) {
            store.toggleHighBeam();
          } else {
            store.toggleHeadlights();
          }
          break;
        case 'KeyY':
          store.dispatchWinchCommand('toggle_attach');
          break;
        case 'Tab':
          if (store.telemetry.winch.attached) {
            e.preventDefault();
            store.dispatchWinchCommand('cycle_anchor');
          }
          break;
        case 'KeyP':
          store.togglePanel('diagnostics');
          break;
        case 'KeyK':
          store.togglePanel('kerala_map');
          break;
        case 'KeyN':
          store.togglePanel('multiplayer');
          break;
        case 'Enter':
          if (store.nearbyToll && !store.nearbyToll.barrierOpen) {
            store.openDriverPhone('qr_scanner');
          } else if (store.nearAtmZone) {
            store.openDriverPhone('home');
          } else if (store.serviceZoneHint !== 'none') {
            store.openPanel('service');
          }
          break;
        case 'Semicolon':
          if (store.activePanel === 'phone') {
            store.closeDriverPhone();
          } else {
            store.openDriverPhone(
              store.nearbyToll && !store.nearbyToll.barrierOpen ? 'qr_scanner' : 'home'
            );
          }
          break;
        case 'KeyR':
          if (e.shiftKey) {
            store.triggerHardResetToVillage();
          } else {
            store.triggerRecovery();
          }
          break;
        case 'KeyI':
          store.toggleEngineIgnition();
          break;
        case 'KeyT':
          store.toggleTransmissionMode();
          break;
        case 'BracketLeft':
          if (e.shiftKey) {
            store.adjustChaseZoom(-1.0);
          } else {
            store.toggleLeftWindow();
          }
          break;
        case 'BracketRight':
          if (e.shiftKey) {
            store.adjustChaseZoom(1.0);
          } else {
            store.toggleRightWindow();
          }
          break;
        case 'F2':
          e.preventDefault();
          store.setHudCollapsed(!store.hudCollapsed);
          break;
        case 'KeyH':
          if (e.shiftKey) {
            store.setHudCollapsed(!store.hudCollapsed);
          }
          break;
        case 'Escape':
          if (store.activePanel === 'phone') {
            store.closeDriverPhone();
          } else if (store.activePanel !== 'none' || store.musicPanelOpen) {
            store.closePanels();
          } else {
            store.togglePaused();
          }
          break;
        default:
          break;
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const store = useGameStore.getState();
      if (e.code === 'KeyJ') store.setWinchReelIn(false);
      if (e.code === 'KeyO') store.setWinchPayOut(false);
      if (e.code === 'KeyH') store.setHornActive(false);
    };

    const onBlur = () => {
      const store = useGameStore.getState();
      store.setWinchReelIn(false);
      store.setWinchPayOut(false);
      store.setHornActive(false);
    };

    window.addEventListener('pointerdown', unlockAudio, { passive: true });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);

    return () => {
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#0e1013]">
      <MudlandsCanvas />
      <GameHUD
        onOpenGarage={() => {
          window.dispatchEvent(new Event('mudlands:flush-save'));
          onNavigate('/garage');
        }}
      />
      <EnvironmentDrawer />
      <VehicleDiagnosticsDrawer />
      <ServiceStationModal />
      <CosmeticShopModal />
      <InGamePhoneModal />
      <MissionsAndCareerModal />
      <KeralaFullMapModal mode="modal" />
      <MultiplayerHubModal mode="modal" />
      <MultiplayerOverlayHUD />
      <VehicleInfotainmentModal />
      <PauseAndSettingsModal
        onNavigateHome={() => {
          window.dispatchEvent(new Event('mudlands:flush-save'));
          onNavigate('/');
        }}
        onNavigateGarage={() => {
          window.dispatchEvent(new Event('mudlands:flush-save'));
          onNavigate('/garage');
        }}
      />
      <MusicPlayerWidget />
      <TouchControls />
      {import.meta.env.DEV && <DevDiagnosticsPanel />}
      <LoadingOverlay />
    </main>
  );
}

export default function App() {
  const [route, setRoute] = useState<string>(resolveInitialRoute);
  const [garageInitialTab, setGarageInitialTab] = useState<GarageTopTab>('garage');
  const [launchIntent, setLaunchIntent] = useState<PlayLaunchIntent | null>(null);

  const navigate = useCallback((nextPath: string) => {
    const normalized = normalizeRoutePath(nextPath);
    if (typeof window !== 'undefined' && normalizeRoutePath(window.location.pathname) !== normalized) {
      try {
        window.history.pushState({}, '', normalized);
      } catch {
        // Ignore history restrictions in sandboxed embeds
      }
    }
    setRoute(normalized);
  }, []);

  const handleLaunchPlay = useCallback(
    (intent: PlayLaunchIntent) => {
      setLaunchIntent(intent);
      navigate('/play');
    },
    [navigate]
  );

  const handleConsumeLaunchIntent = useCallback(() => {
    setLaunchIntent(null);
  }, []);

  useEffect(() => {
    const onRouteChange = () => {
      setRoute(resolveInitialRoute());
    };
    window.addEventListener('popstate', onRouteChange);
    window.addEventListener('hashchange', onRouteChange);
    return () => {
      window.removeEventListener('popstate', onRouteChange);
      window.removeEventListener('hashchange', onRouteChange);
    };
  }, []);

  if (route === '/controller') {
    return <SmartphoneControllerPage />;
  }
  if (route === '/play') {
    return (
      <MudlandsGameShell
        onNavigate={navigate}
        launchIntent={launchIntent}
        onConsumeLaunchIntent={handleConsumeLaunchIntent}
      />
    );
  }
  if (route === '/garage') {
    return (
      <GameGarageScreen
        initialTab={garageInitialTab}
        onBackToTitle={() => navigate('/')}
        onStartGame={() => handleLaunchPlay({ mode: 'free_drive' })}
        onLaunchPlay={handleLaunchPlay}
      />
    );
  }
  if (route === '/menu') {
    return (
      <MainGameMenu
        onBackToGarage={() => {
          setGarageInitialTab('garage');
          navigate('/garage');
        }}
        onOpenGarageSettings={() => {
          setGarageInitialTab('settings');
          navigate('/garage');
        }}
        onLaunchPlay={handleLaunchPlay}
      />
    );
  }
  if (route === '/website') {
    return <OfficialWebsite onNavigate={navigate} />;
  }
  if (route === '/privacy') {
    return <LegalPages page="privacy" onNavigate={navigate} />;
  }
  if (route === '/terms') {
    return <LegalPages page="terms" onNavigate={navigate} />;
  }
  if (route === '/admin') {
    return <AdminDashboard onNavigate={navigate} />;
  }

  // Opening screen ('/'): AAA Full-Screen Cinematic Garage Scene
  return (
    <CinematicOpeningScreen
      onEnterGarage={() => {
        setGarageInitialTab('garage');
        navigate('/garage');
      }}
      onOpenOnline={() => {
        setGarageInitialTab('online');
        navigate('/garage');
      }}
      onContinueGame={() => handleLaunchPlay({ mode: 'free_drive' })}
      onOpenSettings={() => {
        setGarageInitialTab('settings');
        navigate('/garage');
      }}
    />
  );
}
