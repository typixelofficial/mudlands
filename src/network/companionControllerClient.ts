import { inputManager } from '../input/inputManager';
import { useGameStore } from '../store/useGameStore';
import { getVehicleConfigById } from '../physics/vehicleConfig';

/**
 * Host-side companion controller WebSocket manager + Bluetooth HID Gamepad monitor.
 * Connects to /ws/controller on the MUDLANDS backend, maintains a live 6-char room code,
 * relays real-time phone steering/pedals/actions directly into InputManager & useGameStore,
 * and pushes lightweight driving telemetry back to the phone at ~5Hz.
 */
class CompanionControllerClient {
  private ws: WebSocket | null = null;
  private roomCode: string | null = null;
  private shouldStayConnected = false;
  private reconnectTimer: number | null = null;
  private telemetryTimer: number | null = null;
  private gamepadTimer: number | null = null;

  startHostSession(): void {
    if (typeof window === 'undefined') return;
    this.shouldStayConnected = true;
    this.startGamepadMonitor();
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    this.connectSocket();
  }

  stopHostSession(): void {
    this.shouldStayConnected = false;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.telemetryTimer !== null) {
      window.clearInterval(this.telemetryTimer);
      this.telemetryTimer = null;
    }
    if (this.gamepadTimer !== null) {
      window.clearInterval(this.gamepadTimer);
      this.gamepadTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    inputManager.clearRemoteInput();
    useGameStore.getState().setControllerStatus({
      connected: false,
      deviceName: null,
    });
  }

  regenerateRoom(): void {
    this.roomCode = null;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'create_room' }));
    } else {
      this.startHostSession();
    }
  }

  getPairingUrl(code: string): string {
    if (typeof window === 'undefined') return `/controller?room=${code}`;
    return `${window.location.origin}/controller?room=${encodeURIComponent(code)}`;
  }

  private startGamepadMonitor(): void {
    if (this.gamepadTimer !== null || typeof window === 'undefined') return;
    const poll = () => {
      if (typeof navigator === 'undefined' || !navigator.getGamepads) return;
      const pads = navigator.getGamepads();
      let found: string | null = null;
      for (let i = 0; i < pads.length; i++) {
        const p = pads[i];
        if (p && p.connected) {
          found = p.id || 'Bluetooth / USB Controller';
          break;
        }
      }
      const st = useGameStore.getState();
      if (st.bluetoothGamepadName !== found) {
        st.setBluetoothGamepadName(found);
      }
    };
    poll();
    this.gamepadTimer = window.setInterval(poll, 1200);
  }

  private connectSocket(): void {
    if (typeof window === 'undefined') return;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws/controller`;

    try {
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.addEventListener('open', () => {
        ws.send(
          JSON.stringify({
            type: 'create_room',
            roomCode: this.roomCode ?? undefined,
          })
        );
        this.startTelemetryLoop();
      });

      ws.addEventListener('message', (ev) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
        } catch {
          return;
        }
        const type = typeof msg.type === 'string' ? msg.type : '';
        const store = useGameStore.getState();

        if (type === 'room_created') {
          const code = typeof msg.roomCode === 'string' ? msg.roomCode : null;
          this.roomCode = code;
          store.setControllerStatus({
            roomCode: code,
            connected: Boolean(msg.controllerConnected),
            deviceName: typeof msg.deviceName === 'string' ? msg.deviceName : null,
          });
        } else if (type === 'controller_connected') {
          store.setControllerStatus({
            connected: true,
            deviceName: typeof msg.deviceName === 'string' ? msg.deviceName : 'Smartphone Controller',
          });
        } else if (type === 'controller_disconnected') {
          inputManager.clearRemoteInput();
          store.setControllerStatus({
            connected: false,
            deviceName: null,
          });
        } else if (type === 'control_input') {
          inputManager.setRemoteInput({
            steer: typeof msg.steer === 'number' ? msg.steer : 0,
            throttle: typeof msg.throttle === 'number' ? msg.throttle : 0,
            brake: typeof msg.brake === 'number' ? msg.brake : 0,
            reverse: typeof msg.reverse === 'number' ? msg.reverse : 0,
            handbrake: Boolean(msg.handbrake),
          });
        } else if (type === 'action') {
          const action = typeof msg.action === 'string' ? msg.action : '';
          switch (action) {
            case 'shift_up':
              inputManager.requestShiftUp();
              break;
            case 'shift_down':
              inputManager.requestShiftDown();
              break;
            case 'gear_r':
              inputManager.requestDirectGear(-1);
              break;
            case 'gear_n':
              inputManager.requestDirectGear(0);
              break;
            case 'horn_down':
              store.setHornActive(true);
              break;
            case 'horn_up':
              store.setHornActive(false);
              break;
            case 'camera_cycle':
              store.cycleCameraMode();
              break;
            case 'rear_cam':
              store.toggleRearCamera();
              break;
            case 'headlights':
              store.toggleHeadlights();
              break;
            default:
              break;
          }
        }
      });

      ws.addEventListener('close', () => {
        if (this.ws === ws) this.ws = null;
        inputManager.clearRemoteInput();
        useGameStore.getState().setControllerStatus({ connected: false, deviceName: null });
        if (this.shouldStayConnected) {
          this.scheduleReconnect();
        }
      });

      ws.addEventListener('error', () => {
        // close event will handle reconnect cleanly
      });
    } catch {
      if (this.shouldStayConnected) {
        this.scheduleReconnect();
      }
    }
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer !== null) return;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      if (this.shouldStayConnected) {
        this.connectSocket();
      }
    }, 2500);
  }

  private startTelemetryLoop(): void {
    if (this.telemetryTimer !== null) return;
    this.telemetryTimer = window.setInterval(() => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      const s = useGameStore.getState();
      if (!s.controllerConnected) return;
      const cfg = getVehicleConfigById(s.activeVehicleId);
      const fuelPct =
        s.telemetry.fuelCapacityLiters > 0
          ? (s.telemetry.fuelLiters / s.telemetry.fuelCapacityLiters) * 100
          : 100;
      this.ws.send(
        JSON.stringify({
          type: 'telemetry',
          speedKmh: s.telemetry.speedKmh,
          gear: s.telemetry.gear,
          rpm: s.telemetry.rpm,
          fuelPct,
          vehicleName: cfg.name,
        })
      );
    }, 200);
  }
}

export const companionControllerClient = new CompanionControllerClient();
