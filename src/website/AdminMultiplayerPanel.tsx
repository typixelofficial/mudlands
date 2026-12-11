/**
 * MUDLANDS – PHASE 17: OWNER-ONLY ADMIN MULTIPLAYER MANAGEMENT PANEL
 *
 * Protected by existing owner Bearer auth (/api/admin/mp/*):
 * - Live active players, rooms, convoys, server uptime, tick rate, avg ping, bandwidth & anti-cheat flags
 * - Room management (close non-system rooms)
 * - Player moderation (kick, temporary ban 15m/1h/24h, unban)
 * - Connection error logs & live multiplayer event logs
 */

import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Ban,
  Crown,
  Globe,
  RefreshCw,
  ShieldAlert,
  Trash2,
  UserX,
  Users,
} from 'lucide-react';
import type { AdminMultiplayerOverview } from '../network/multiplayerTypes';

interface AdminMultiplayerPanelProps {
  token: string;
  onStatusMessage: (msg: string) => void;
}

export function AdminMultiplayerPanel({ token, onStatusMessage }: AdminMultiplayerPanelProps) {
  const [overview, setOverview] = useState<AdminMultiplayerOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [banReason, setBanReason] = useState('Repeated anti-cheat or chat violation');
  const [banMinutes, setBanMinutes] = useState(60);

  const fetchOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/mp/overview', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = (await res.json()) as AdminMultiplayerOverview;
        setOverview(data);
      }
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void fetchOverview();
    const timer = window.setInterval(() => {
      void fetchOverview();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [fetchOverview]);

  const handleKick = async (playerId: string, name: string) => {
    const res = await fetch('/api/admin/mp/kick', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ playerId, reason: 'Removed by server administrator.' }),
    });
    if (res.ok) {
      onStatusMessage(`Kicked player ${name} (${playerId}).`);
      void fetchOverview();
    }
  };

  const handleTempBan = async (playerId: string, name: string) => {
    const res = await fetch('/api/admin/mp/ban', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        playerId,
        durationMinutes: banMinutes,
        reason: banReason.trim() || 'Temporary suspension by administrator.',
      }),
    });
    if (res.ok) {
      onStatusMessage(`Issued ${banMinutes}-minute temporary ban to ${name} (${playerId}).`);
      void fetchOverview();
    }
  };

  const handleUnban = async (playerId: string, name: string) => {
    const res = await fetch('/api/admin/mp/unban', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ playerId }),
    });
    if (res.ok) {
      onStatusMessage(`Removed temporary ban for ${name} (${playerId}).`);
      void fetchOverview();
    }
  };

  const handleCloseRoom = async (roomId: string, roomName: string) => {
    const res = await fetch(`/api/admin/mp/rooms/${encodeURIComponent(roomId)}/close`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      onStatusMessage(`Closed multiplayer room "${roomName}".`);
      void fetchOverview();
    }
  };

  if (loading && !overview) {
    return (
      <div className="p-6 rounded bg-[#12151b] border border-white/10 text-xs font-mono text-zinc-400">
        Loading real-time multiplayer telemetry...
      </div>
    );
  }

  if (!overview) {
    return (
      <div className="p-6 rounded bg-[#12151b] border border-red-500/30 text-xs text-red-300">
        Unable to load multiplayer admin overview.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* KPI Overview Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-emerald-400" />
          <span className="font-display text-sm font-bold tracking-wider uppercase text-white">
            Live Multiplayer Server Health · {overview.tickRateHz} Hz Authoritative Tick
          </span>
        </div>
        <button
          type="button"
          onClick={() => void fetchOverview()}
          className="px-3 py-1.5 rounded bg-white/8 hover:bg-white/15 text-xs font-mono text-zinc-200 flex items-center gap-1.5"
        >
          <RefreshCw className="w-3.5 h-3.5 text-orange-400" /> Refresh
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3 font-mono">
        <div className="p-3.5 rounded bg-[#12151b] border border-white/10">
          <div className="text-[10px] text-zinc-400 uppercase">Active Players</div>
          <div className="text-xl font-bold text-emerald-400 mt-1">{overview.activePlayerCount}</div>
          <div className="text-[10px] text-zinc-500">{overview.registeredAccountCount} registered</div>
        </div>
        <div className="p-3.5 rounded bg-[#12151b] border border-white/10">
          <div className="text-[10px] text-zinc-400 uppercase">Active Rooms</div>
          <div className="text-xl font-bold text-white mt-1">{overview.activeRoomCount}</div>
          <div className="text-[10px] text-zinc-500">{overview.activeConvoyCount} convoys</div>
        </div>
        <div className="p-3.5 rounded bg-[#12151b] border border-white/10">
          <div className="text-[10px] text-zinc-400 uppercase">Co-op Missions</div>
          <div className="text-xl font-bold text-orange-400 mt-1">
            {overview.activeCoopMissionCount}
          </div>
          <div className="text-[10px] text-zinc-500">active now</div>
        </div>
        <div className="p-3.5 rounded bg-[#12151b] border border-white/10">
          <div className="text-[10px] text-zinc-400 uppercase">Avg Latency</div>
          <div className="text-xl font-bold text-cyan-300 mt-1">{overview.avgLatencyMs} ms</div>
          <div className="text-[10px] text-zinc-500">uptime {Math.floor(overview.uptimeSec / 60)}m</div>
        </div>
        <div className="p-3.5 rounded bg-[#12151b] border border-white/10">
          <div className="text-[10px] text-zinc-400 uppercase">Traffic (TX/RX)</div>
          <div className="text-sm font-bold text-zinc-100 mt-1">
            {(overview.totalTxBytes / 1024).toFixed(0)} KB
          </div>
          <div className="text-[10px] text-zinc-500">
            RX {(overview.totalRxBytes / 1024).toFixed(0)} KB
          </div>
        </div>
        <div className="p-3.5 rounded bg-[#12151b] border border-white/10">
          <div className="text-[10px] text-zinc-400 uppercase">Anti-Cheat Flags</div>
          <div
            className={`text-xl font-bold mt-1 ${
              overview.antiCheatFlagsCount > 0 ? 'text-amber-400' : 'text-zinc-200'
            }`}
          >
            {overview.antiCheatFlagsCount}
          </div>
          <div className="text-[10px] text-zinc-500">validated events</div>
        </div>
      </div>

      {/* Moderation Controls Config */}
      <div className="p-4 rounded bg-[#12151b] border border-white/10 flex flex-wrap items-center gap-3 text-xs">
        <span className="font-mono uppercase text-zinc-400">Temp Ban Preset:</span>
        <select
          value={banMinutes}
          onChange={(e) => setBanMinutes(Number(e.target.value))}
          className="px-2.5 py-1.5 rounded bg-[#0c0f14] border border-white/15 text-white font-mono"
        >
          <option value={15}>15 minutes</option>
          <option value={60}>1 hour</option>
          <option value={360}>6 hours</option>
          <option value={1440}>24 hours</option>
        </select>
        <input
          type="text"
          value={banReason}
          onChange={(e) => setBanReason(e.target.value)}
          placeholder="Ban reason..."
          className="flex-1 min-w-[220px] px-3 py-1.5 rounded bg-[#0c0f14] border border-white/15 text-white"
        />
      </div>

      {/* Connected Player Sessions */}
      <div className="bg-[#12151b] border border-white/10 rounded p-5 space-y-3">
        <h3 className="font-display text-xs font-bold uppercase tracking-wider text-white flex items-center gap-1.5">
          <Users className="w-4 h-4 text-orange-400" />
          <span>Connected Player Sessions ({overview.players.length})</span>
        </h3>
        {overview.players.length === 0 ? (
          <p className="text-xs text-zinc-500">No players currently connected via WebSocket.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs font-mono">
              <thead className="text-[10px] uppercase text-zinc-400 border-b border-white/10">
                <tr>
                  <th className="py-2 pr-3">Driver</th>
                  <th className="py-2 pr-3">Room</th>
                  <th className="py-2 pr-3">Vehicle</th>
                  <th className="py-2 pr-3">District</th>
                  <th className="py-2 pr-3">Ping / Speed</th>
                  <th className="py-2 pr-3">Flags</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/6">
                {overview.players.map((p) => (
                  <tr key={p.playerId}>
                    <td className="py-2 pr-3">
                      <div className="text-white font-semibold">{p.displayName}</div>
                      <div className="text-[10px] text-zinc-500">
                        @{p.username} · {p.playerId}
                      </div>
                    </td>
                    <td className="py-2 pr-3 text-zinc-300">{p.roomName || 'Lobby'}</td>
                    <td className="py-2 pr-3 text-zinc-300">{p.vehicleId}</td>
                    <td className="py-2 pr-3 text-zinc-400">{p.districtId}</td>
                    <td className="py-2 pr-3 text-cyan-300">
                      {p.pingMs}ms · {p.speedKmh} km/h
                    </td>
                    <td className="py-2 pr-3 text-amber-400">{p.anomalyCount}</td>
                    <td className="py-2 text-right space-x-1.5">
                      <button
                        type="button"
                        onClick={() => void handleKick(p.playerId, p.displayName)}
                        className="px-2 py-1 rounded bg-zinc-800 hover:bg-amber-600/30 text-amber-300 inline-flex items-center gap-1"
                      >
                        <UserX className="w-3 h-3" /> Kick
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleTempBan(p.playerId, p.displayName)}
                        className="px-2 py-1 rounded bg-red-950/70 hover:bg-red-900 text-red-200 inline-flex items-center gap-1"
                      >
                        <Ban className="w-3 h-3" /> Ban
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Rooms & Convoys Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-[#12151b] border border-white/10 rounded p-5 space-y-3">
          <h3 className="font-display text-xs font-bold uppercase tracking-wider text-white flex items-center gap-1.5">
            <Globe className="w-4 h-4 text-orange-400" />
            <span>Active Rooms ({overview.rooms.length})</span>
          </h3>
          <div className="space-y-2">
            {overview.rooms.map((r) => (
              <div
                key={r.id}
                className="p-3 rounded bg-[#0c0f14] border border-white/8 flex items-center justify-between gap-2 text-xs"
              >
                <div>
                  <div className="font-semibold text-white">
                    {r.name} <span className="font-mono text-orange-400">[{r.code}]</span>
                  </div>
                  <div className="text-[11px] text-zinc-400">
                    {r.playerCount}/{r.maxPlayers} players · {r.visibility} · {r.regionLabel}
                  </div>
                </div>
                {!r.isSystemRoom && (
                  <button
                    type="button"
                    onClick={() => void handleCloseRoom(r.id, r.name)}
                    className="p-1.5 rounded bg-red-950/70 hover:bg-red-900 text-red-200"
                    title="Close Room"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="bg-[#12151b] border border-white/10 rounded p-5 space-y-3">
          <h3 className="font-display text-xs font-bold uppercase tracking-wider text-white flex items-center gap-1.5">
            <Crown className="w-4 h-4 text-amber-400" />
            <span>Active Convoys ({overview.convoys.length}) &amp; Bans ({overview.bans.length})</span>
          </h3>
          {overview.convoys.length === 0 ? (
            <p className="text-xs text-zinc-500">No active convoys.</p>
          ) : (
            <div className="space-y-2">
              {overview.convoys.map((c) => (
                <div key={c.id} className="p-3 rounded bg-[#0c0f14] border border-white/8 text-xs">
                  <div className="font-semibold text-white">{c.name}</div>
                  <div className="text-[11px] text-zinc-400">
                    Leader: {c.leaderName} · {c.members.length} members
                    {c.activeMission ? ` · Co-op: ${c.activeMission.title}` : ''}
                  </div>
                </div>
              ))}
            </div>
          )}

          {overview.bans.length > 0 && (
            <div className="pt-3 border-t border-white/10 space-y-2">
              <div className="text-[10px] font-mono uppercase text-red-400">Active Temporary Bans</div>
              {overview.bans.map((b) => (
                <div
                  key={b.playerId}
                  className="p-2.5 rounded bg-red-950/30 border border-red-500/30 flex items-center justify-between text-xs"
                >
                  <div>
                    <div className="text-red-200 font-semibold">
                      {b.displayName} ({b.playerId})
                    </div>
                    <div className="text-[10px] text-zinc-400">
                      Until {new Date(b.bannedUntil).toLocaleString()} · {b.reason}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleUnban(b.playerId, b.displayName)}
                    className="px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[11px]"
                  >
                    Unban
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Connection Errors & Multiplayer Event Logs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-[#12151b] border border-white/10 rounded p-5 space-y-2">
          <h3 className="font-display text-xs font-bold uppercase tracking-wider text-white flex items-center gap-1.5">
            <ShieldAlert className="w-4 h-4 text-amber-400" />
            <span>Security &amp; Connection Error Logs ({overview.connectionErrors.length})</span>
          </h3>
          <div className="max-h-56 overflow-y-auto space-y-1.5 font-mono text-[11px]">
            {overview.connectionErrors.length === 0 ? (
              <div className="text-zinc-500">No security flags or connection errors recorded.</div>
            ) : (
              overview.connectionErrors.map((e) => (
                <div key={e.id} className="p-2 rounded bg-[#0c0f14] border border-white/6">
                  <span className="text-zinc-500 mr-2">
                    {new Date(e.ts).toLocaleTimeString()}
                  </span>
                  <span
                    className={
                      e.level === 'security' ? 'text-amber-400 mr-1.5' : 'text-red-400 mr-1.5'
                    }
                  >
                    [{e.category.toUpperCase()}]
                  </span>
                  <span className="text-zinc-200">{e.message}</span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-[#12151b] border border-white/10 rounded p-5 space-y-2">
          <h3 className="font-display text-xs font-bold uppercase tracking-wider text-white">
            Multiplayer Event Log ({overview.recentEvents.length})
          </h3>
          <div className="max-h-56 overflow-y-auto space-y-1.5 font-mono text-[11px]">
            {overview.recentEvents.length === 0 ? (
              <div className="text-zinc-500">No events yet.</div>
            ) : (
              overview.recentEvents.map((e) => (
                <div key={e.id} className="p-2 rounded bg-[#0c0f14] border border-white/6">
                  <span className="text-zinc-500 mr-2">
                    {new Date(e.ts).toLocaleTimeString()}
                  </span>
                  <span className="text-orange-400 mr-1.5">[{e.category.toUpperCase()}]</span>
                  <span className="text-zinc-200">{e.message}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
