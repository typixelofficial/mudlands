/**
 * Official YouTube IFrame Player API loader, strict Video ID validator,
 * and playback continuity / single-instance coordinator for the MUDLANDS
 * in-vehicle dashboard media player.
 *
 * Uses only the permitted official YouTube IFrame Player API
 * (https://www.youtube.com/iframe_api). Never scrapes or bypasses DRM/embedding restrictions.
 */

export interface YTPlayerInstance {
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  mute: () => void;
  unMute: () => void;
  isMuted: () => boolean;
  setVolume: (vol: number) => void;
  getVolume: () => number;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  loadVideoById: (opts: { videoId: string; startSeconds?: number }) => void;
  cueVideoById: (opts: { videoId: string; startSeconds?: number }) => void;
  destroy: () => void;
}

export interface YTNamespace {
  Player: new (
    element: HTMLElement | string,
    config: {
      videoId: string;
      width?: string | number;
      height?: string | number;
      host?: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (event: { target: YTPlayerInstance }) => void;
        onStateChange?: (event: { target: YTPlayerInstance; data: number }) => void;
        onError?: (event: { target: YTPlayerInstance; data: number }) => void;
      };
    }
  ) => YTPlayerInstance;
  PlayerState?: {
    UNSTARTED: number;
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
    BUFFERING: number;
    CUED: number;
  };
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

/**
 * Strictly extracts a valid 11-character YouTube video ID from a URL or raw ID.
 * Rejects non-YouTube domains and javascript: / data: schemes.
 */
export function extractValidYoutubeVideoId(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (VIDEO_ID_RE.test(trimmed)) return trimmed;

  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const url = new URL(withProto);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    const host = url.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');

    if (host === 'youtu.be') {
      const seg = url.pathname.split('/').filter(Boolean)[0] ?? '';
      return VIDEO_ID_RE.test(seg) ? seg : null;
    }

    if (host === 'youtube.com' || host === 'youtube-nocookie.com' || host === 'music.youtube.com') {
      const v = url.searchParams.get('v');
      if (v && VIDEO_ID_RE.test(v)) return v;
      const parts = url.pathname.split('/').filter(Boolean);
      if (
        (parts[0] === 'embed' || parts[0] === 'shorts' || parts[0] === 'live') &&
        parts[1] &&
        VIDEO_ID_RE.test(parts[1])
      ) {
        return parts[1];
      }
    }
  } catch {
    return null;
  }
  return null;
}

export function describeYoutubeError(code: number): string {
  switch (code) {
    case 2:
      return 'Invalid YouTube video ID or parameters.';
    case 5:
      return 'HTML5 player error — this video cannot play in the current browser.';
    case 100:
      return 'Video not found or has been removed / set to private.';
    case 101:
    case 150:
      return 'The video owner disabled embedded playback outside YouTube. Try another video.';
    default:
      return `YouTube playback error (code ${code}). This video may not allow embedding.`;
  }
}

let apiLoadPromise: Promise<YTNamespace> | null = null;

/**
 * Loads the official YouTube IFrame Player API once and resolves with window.YT.
 */
export function loadYouTubeIframeAPI(): Promise<YTNamespace> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('YouTube API requires a browser environment.'));
  }
  if (window.YT && typeof window.YT.Player === 'function') {
    return Promise.resolve(window.YT);
  }
  if (apiLoadPromise) return apiLoadPromise;

  apiLoadPromise = new Promise<YTNamespace>((resolve, reject) => {
    const prevCallback = window.onYouTubeIframeAPIReady;
    const timeoutId = window.setTimeout(() => {
      apiLoadPromise = null;
      reject(new Error('YouTube IFrame API timed out while loading. Check network access.'));
    }, 12_000);

    window.onYouTubeIframeAPIReady = () => {
      window.clearTimeout(timeoutId);
      if (typeof prevCallback === 'function') {
        try {
          prevCallback();
        } catch {
          // ignore third-party callback errors
        }
      }
      if (window.YT && typeof window.YT.Player === 'function') {
        resolve(window.YT);
      } else {
        apiLoadPromise = null;
        reject(new Error('YouTube IFrame API loaded without YT.Player.'));
      }
    };

    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://www.youtube.com/iframe_api"]'
    );
    if (!existing) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => {
        window.clearTimeout(timeoutId);
        apiLoadPromise = null;
        reject(new Error('Unable to load YouTube IFrame API script (blocked or offline).'));
      };
      document.head.appendChild(script);
    }
  });

  return apiLoadPromise;
}

/**
 * Coordinates single-instance playback position across transitions between
 * the 3D cockpit dashboard screen and the expanded infotainment modal.
 */
class YoutubePlaybackBridge {
  private lastPositionByVideo = new Map<string, number>();
  private activeOwnerId: string | null = null;
  private activePlayer: YTPlayerInstance | null = null;

  public registerOwner(ownerId: string, player: YTPlayerInstance): void {
    if (this.activePlayer && this.activeOwnerId && this.activeOwnerId !== ownerId) {
      try {
        this.activePlayer.pauseVideo();
      } catch {
        // ignore
      }
    }
    this.activeOwnerId = ownerId;
    this.activePlayer = player;
  }

  public unregisterOwner(ownerId: string, videoId: string | null): void {
    if (this.activeOwnerId === ownerId) {
      if (this.activePlayer && videoId) {
        try {
          const t = this.activePlayer.getCurrentTime();
          if (Number.isFinite(t) && t > 0) {
            this.lastPositionByVideo.set(videoId, Math.floor(t));
          }
        } catch {
          // ignore
        }
      }
      this.activeOwnerId = null;
      this.activePlayer = null;
    }
  }

  public saveResumeTime(videoId: string, sec: number): void {
    if (Number.isFinite(sec) && sec >= 0) {
      this.lastPositionByVideo.set(videoId, Math.floor(sec));
    }
  }

  public getResumeTime(videoId: string): number {
    return this.lastPositionByVideo.get(videoId) ?? 0;
  }

  public clearResumeTime(videoId?: string | null): void {
    if (videoId) {
      this.lastPositionByVideo.delete(videoId);
    } else {
      this.lastPositionByVideo.clear();
    }
  }

  public pauseActive(): void {
    if (!this.activePlayer) return;
    try {
      this.activePlayer.pauseVideo();
    } catch {
      // ignore
    }
  }
}

export const youtubeBridge = new YoutubePlaybackBridge();
