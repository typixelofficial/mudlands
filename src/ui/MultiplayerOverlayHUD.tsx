/**
 * MUDLANDS – PHASE 17: IN-GAME MULTIPLAYER OVERLAY HUD
 *
 * Non-intrusive driving overlays rendered strictly when online in a room:
 * - Compact Convoy HUD (Leader crown, member list, distance from leader, route & co-op progress)
 * - Roadside Cooperative Recovery Assist trigger when within 35m of a damaged teammate
 * - Toggleable Multiplayer Chat (Room / Convoy / Direct) with mute & block controls
 * - Live Incoming Invitation & System Notice Toasts
 */

import { useEffect, useMemo, useState } from 'react';
import {
  Ban,
  ChevronDown,
  ChevronUp,
  Crown,
  MessageSquare,
  Send,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import { useMultiplayerStore } from '../store/useMultiplayerStore';
import { useGameStore } from '../store/useGameStore';
import { multiplayerClient } from '../network/multiplayerClient';
import { getVehicleConfigById } from '../physics/vehicleConfig';
import type { ChatChannel } from '../network/multiplayerTypes';

function formatClock(ts: number): string {
  const d = new Date(ts);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

export function MultiplayerOverlayHUD() {
  const account = useMultiplayerStore((s) => s.account);
  const currentRoom = useMultiplayerStore((s) => s.currentRoom);
  const activeConvoy = useMultiplayerStore((s) => s.activeConvoy);
  const remotePlayerMetas = useMultiplayerStore((s) => s.remotePlayerMetas);
  const invitations = useMultiplayerStore((s) => s.invitations);
  const chatMessages = useMultiplayerStore((s) => s.chatMessages);
  const chatOpen = useMultiplayerStore((s) => s.chatOpen);
  const setChatOpen = useMultiplayerStore((s) => s.setChatOpen);
  const systemNotices = useMultiplayerStore((s) => s.systemNotices);
  const dismissSystemNotice = useMultiplayerStore((s) => s.dismissSystemNotice);
  const toggleMutePlayer = useMultiplayerStore((s) => s.toggleMutePlayer);
  const mutedPlayerIds = useMultiplayerStore((s) => s.mutedPlayerIds);
  const diagnostics = useMultiplayerStore((s) => s.diagnostics);

  const hudCollapsed = useGameStore((s) => s.hudCollapsed);
  const geo = useGameStore((s) => s.keralaGeoTelemetry);

  const [convoyCollapsed, setConvoyCollapsed] = useState(false);
  const [channel, setChannel] = useState<ChatChannel>('room');
  const [dmTargetId, setDmTargetId] = useState<string>('');
  const [draft, setDraft] = useState('');

  // Auto-dismiss transient system notices after 5 seconds
  useEffect(() => {
    if (systemNotices.length === 0) return;
    const newest = systemNotices[0];
    const timer = window.setTimeout(() => {
      dismissSystemNotice(newest.id);
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [systemNotices, dismissSystemNotice]);

  // Detect any nearby damaged remote driver within 35m for cooperative recovery assist
  const nearbyRecoveryTarget = useMemo(() => {
    if (!currentRoom) return null;
    for (const p of Object.values(remotePlayerMetas)) {
      const dist = Math.hypot(p.worldX - geo.worldX, p.worldZ - geo.worldZ);
      if (dist <= 35 && p.damagePct >= 25) {
        return { ...p, distM: Math.round(dist) };
      }
    }
    return null;
  }, [currentRoom, remotePlayerMetas, geo.worldX, geo.worldZ]);

  const filteredMessages = useMemo(() => {
    return chatMessages.filter((m) => {
      if (channel === 'convoy') return m.channel === 'convoy';
      if (channel === 'direct') return m.channel === 'direct';
      return m.channel === 'room' || m.channel === 'convoy' || m.channel === 'direct';
    });
  }, [chatMessages, channel]);

  if (!account) return null;

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    if (channel === 'direct' && !dmTargetId) return;
    multiplayerClient.sendChat(channel, draft, channel === 'direct' ? dmTargetId : undefined);
    setDraft('');
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-30">
      {/* Top-Center Transient Multiplayer System Notices & Incoming Invite */}
      <div className="absolute top-14 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5 max-w-md w-full px-3">
        {invitations.slice(0, 1).map((inv) => (
          <div
            key={inv.id}
            className="pointer-events-auto w-full px-3.5 py-2 rounded-lg bg-zinc-950/92 border border-orange-500/60 shadow-xl flex items-center justify-between gap-2 text-xs"
          >
            <div className="text-zinc-100 truncate">
              <span className="font-bold text-orange-300">{inv.fromDisplayName}</span> invited you to{' '}
              {inv.convoyName ? `"${inv.convoyName}"` : inv.roomName}
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => multiplayerClient.respondInvite(inv.id, true)}
                className="px-2.5 py-1 rounded bg-emerald-500 text-zinc-950 font-bold text-[11px]"
              >
                Join
              </button>
              <button
                type="button"
                onClick={() => multiplayerClient.respondInvite(inv.id, false)}
                className="p-1 rounded bg-zinc-800 text-zinc-400 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}

        {systemNotices.slice(0, 2).map((n) => (
          <div
            key={n.id}
            className="px-3 py-1.5 rounded-md bg-zinc-950/85 border border-zinc-700/70 text-xs text-zinc-100 shadow-lg backdrop-blur-sm text-center"
          >
            {n.text}
          </div>
        ))}
      </div>

      {/* Nearby Teammate Cooperative Recovery Assist Prompt */}
      {nearbyRecoveryTarget && !hudCollapsed && (
        <div className="pointer-events-auto absolute bottom-24 left-1/2 -translate-x-1/2 px-4 py-2 rounded-lg bg-cyan-950/90 border border-cyan-400/60 shadow-xl flex items-center gap-3">
          <Wrench className="w-4 h-4 text-cyan-300" />
          <div className="text-xs text-cyan-100">
            <span className="font-bold">{nearbyRecoveryTarget.displayName}</span> needs recovery (
            {nearbyRecoveryTarget.distM}m · {nearbyRecoveryTarget.damagePct}% dmg)
          </div>
          <button
            type="button"
            onClick={() => multiplayerClient.sendRecoveryAssist(nearbyRecoveryTarget.playerId)}
            className="px-3 py-1 rounded bg-cyan-400 hover:bg-cyan-300 text-zinc-950 font-bold text-xs"
          >
            Recover (+₹450)
          </button>
        </div>
      )}

      {/* Compact Convoy HUD (Left Side below Minimap) */}
      {currentRoom && activeConvoy && !hudCollapsed && (
        <div className="pointer-events-auto absolute left-3 top-[226px] w-60 rounded-lg bg-zinc-950/85 border border-zinc-700/70 backdrop-blur-md shadow-xl overflow-hidden">
          <button
            type="button"
            onClick={() => setConvoyCollapsed((v) => !v)}
            className="w-full px-3 py-2 bg-zinc-900/80 border-b border-zinc-800 flex items-center justify-between text-left"
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span className="text-xs font-bold text-white truncate">{activeConvoy.name}</span>
            </div>
            <div className="flex items-center gap-1.5 text-[10px] font-mono text-zinc-400">
              <span>{activeConvoy.members.length}</span>
              {convoyCollapsed ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            </div>
          </button>

          {!convoyCollapsed && (
            <div className="p-2.5 space-y-2 text-[11px]">
              {activeConvoy.sharedRoute && (
                <div className="px-2 py-1.5 rounded bg-cyan-950/50 border border-cyan-500/35">
                  <div className="text-[10px] font-mono text-cyan-300 uppercase">Shared Route</div>
                  <div className="text-xs font-semibold text-white truncate">
                    {activeConvoy.sharedRoute.destLabel}
                  </div>
                  <div className="text-[10px] font-mono text-cyan-200/80">
                    {activeConvoy.sharedRoute.totalDistanceKm} km · ~
                    {activeConvoy.sharedRoute.estimatedMinutes} min
                  </div>
                </div>
              )}

              {activeConvoy.activeMission && activeConvoy.activeMission.status === 'active' && (
                <div className="px-2 py-1.5 rounded bg-orange-950/50 border border-orange-500/40">
                  <div className="text-[10px] font-mono text-orange-300 uppercase">Co-op Mission</div>
                  <div className="text-xs font-semibold text-white truncate">
                    {activeConvoy.activeMission.title}
                  </div>
                  {(() => {
                    const me = activeConvoy.activeMission.participants.find(
                      (p) => p.playerId === account.playerId
                    );
                    if (!me) return null;
                    return (
                      <div className="text-[10px] font-mono text-orange-200 mt-0.5">
                        {me.delivered
                          ? 'Delivered — Waiting for convoy'
                          : me.cargoLoaded
                            ? `Deliver: ${activeConvoy.activeMission.delivery.name} (${me.distanceToTargetM}m)`
                            : `Load: ${activeConvoy.activeMission.pickup.name} (${me.distanceToTargetM}m)`}
                      </div>
                    );
                  })()}
                </div>
              )}

              <div className="space-y-1 max-h-36 overflow-y-auto">
                {activeConvoy.members.map((m) => (
                  <div
                    key={m.playerId}
                    className="flex items-center justify-between gap-1.5 px-1.5 py-1 rounded bg-zinc-900/60"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                          m.connected ? 'bg-emerald-400' : 'bg-zinc-600'
                        }`}
                      />
                      {m.isLeader && <Crown className="w-3 h-3 text-amber-400 shrink-0" />}
                      <div className="min-w-0">
                        <div className="text-[11px] font-semibold text-zinc-100 truncate">
                          {m.displayName}
                        </div>
                        <div className="text-[9px] text-zinc-500 truncate">
                          {getVehicleConfigById(m.vehicleId).name}
                        </div>
                      </div>
                    </div>
                    <span className="font-mono text-[10px] text-zinc-400 shrink-0">
                      {m.isLeader ? 'LEAD' : `${m.distanceToLeaderM}m`}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Bottom-Left Toggleable Multiplayer Chat */}
      {currentRoom && !hudCollapsed && (
        <div className="pointer-events-auto absolute left-3 bottom-3 w-72 sm:w-80">
          {!chatOpen ? (
            <button
              type="button"
              onClick={() => setChatOpen(true)}
              className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-zinc-950/85 hover:bg-zinc-900 border border-zinc-700/80 text-xs text-zinc-200 shadow-lg backdrop-blur-md"
            >
              <MessageSquare className="w-3.5 h-3.5 text-orange-400" />
              <span>Chat</span>
              <span className="font-mono text-[10px] text-zinc-400">
                {diagnostics.pingMs}ms · {currentRoom.playerCount} online
              </span>
            </button>
          ) : (
            <div className="rounded-xl bg-zinc-950/92 border border-zinc-700/80 backdrop-blur-md shadow-2xl overflow-hidden flex flex-col">
              <div className="flex items-center justify-between px-2.5 py-1.5 bg-zinc-900/90 border-b border-zinc-800">
                <div className="flex items-center gap-1">
                  {(['room', 'convoy', 'direct'] as ChatChannel[]).map((ch) => (
                    <button
                      key={ch}
                      type="button"
                      onClick={() => setChannel(ch)}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                        channel === ch
                          ? 'bg-orange-500 text-zinc-950'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      {ch}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setChatOpen(false)}
                  className="p-1 text-zinc-400 hover:text-white"
                  aria-label="Minimize chat"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              {channel === 'direct' && (
                <div className="px-2 py-1 bg-zinc-900/60 border-b border-zinc-800">
                  <select
                    value={dmTargetId}
                    onChange={(e) => setDmTargetId(e.target.value)}
                    className="w-full bg-zinc-950 border border-zinc-700 rounded px-2 py-1 text-[11px] text-white"
                  >
                    <option value="">Select recipient...</option>
                    {Object.values(remotePlayerMetas).map((p) => (
                      <option key={p.playerId} value={p.playerId}>
                        {p.displayName}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="h-36 overflow-y-auto p-2.5 space-y-1.5 text-xs">
                {filteredMessages.length === 0 ? (
                  <div className="text-[11px] text-zinc-500 italic">
                    No messages yet in {channel} chat.
                  </div>
                ) : (
                  filteredMessages.slice(-40).map((m) => {
                    const isMine = m.fromPlayerId === account.playerId;
                    const isMuted = mutedPlayerIds.includes(m.fromPlayerId);
                    return (
                      <div key={m.id} className="group flex items-start justify-between gap-1.5 leading-snug">
                        <div className="min-w-0 break-words">
                          <span className="text-[10px] font-mono text-zinc-500 mr-1">
                            {formatClock(m.ts)}
                          </span>
                          <span
                            className={`font-semibold mr-1 ${
                              m.channel === 'convoy'
                                ? 'text-cyan-300'
                                : m.channel === 'direct'
                                  ? 'text-amber-300'
                                  : isMine
                                    ? 'text-orange-300'
                                    : 'text-zinc-200'
                            }`}
                          >
                            {m.fromDisplayName}
                            {m.channel === 'direct' && m.toDisplayName ? ` → ${m.toDisplayName}` : ''}:
                          </span>
                          <span className="text-zinc-200">{m.text}</span>
                        </div>
                        {!isMine && (
                          <div className="opacity-0 group-hover:opacity-100 flex items-center gap-0.5 shrink-0 transition-opacity">
                            <button
                              type="button"
                              onClick={() => toggleMutePlayer(m.fromPlayerId)}
                              title={isMuted ? 'Unmute' : 'Mute'}
                              className="p-0.5 text-zinc-500 hover:text-amber-400"
                            >
                              <VolumeX className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void multiplayerClient.blockPlayer(m.fromPlayerId)}
                              title="Block player"
                              className="p-0.5 text-zinc-500 hover:text-red-400"
                            >
                              <Ban className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              <form onSubmit={handleSendChat} className="flex items-center gap-1 p-1.5 border-t border-zinc-800 bg-zinc-900/70">
                <input
                  type="text"
                  maxLength={220}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={`Message ${channel}...`}
                  className="flex-1 bg-zinc-950 border border-zinc-700 rounded px-2.5 py-1 text-xs text-white focus:border-orange-500 focus:outline-none"
                />
                <button
                  type="submit"
                  className="p-1.5 rounded bg-orange-500 hover:bg-orange-400 text-zinc-950"
                  aria-label="Send chat message"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
