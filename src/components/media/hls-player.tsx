"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { requestMediaAccess } from "@/lib/api/movies";
import { describeError } from "@/lib/gateway/errors";
import { Icon } from "@/components/ui/icons";

export type RoomPlayback = {
  status: "PLAYING" | "PAUSED";
  position: number;
  updatedAt: string;
  version: number;
};

type Props = {
  movieId: string;
  /** Room mode: the player follows the room clock and shows no native controls. */
  roomPlayback?: RoomPlayback;
  roomSynced?: boolean;
  /** Called with true while the browser blocks autoplay and a tap is needed. */
  onNeedsGesture?: (needed: boolean) => void;
  /** Called once the film's length is known from the media itself. */
  onDuration?: (seconds: number) => void;
};

/** Room clock: anchor position plus time elapsed since the anchor while playing. */
export function livePosition(playback: Pick<RoomPlayback, "status" | "position" | "updatedAt">, now = Date.now()) {
  if (playback.status !== "PLAYING") return playback.position;
  const since = now - Date.parse(playback.updatedAt);
  return playback.position + (Number.isFinite(since) ? Math.max(0, since) / 1000 : 0);
}

const DRIFT_TOLERANCE_S = 1;

/**
 * HLS (hls.js, or native HLS on Safari) behind short-lived media access.
 * - Access is renewed 30 s before it expires; position and play state survive.
 * - Fatal network/media errors get one automatic recovery, then a Reload action.
 * - Everything (hls instance, timers, video src) is released on unmount.
 */
export function HlsPlayer({ movieId, roomPlayback, roomSynced, onNeedsGesture, onDuration }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [needsGesture, setNeedsGestureState] = useState(false);
  const [accessRevision, setAccessRevision] = useState(0);
  const resumeRef = useRef<{ movieId: string; position: number; playing: boolean } | null>(null);
  const playbackRef = useRef(roomPlayback);
  playbackRef.current = roomPlayback;
  const gestureRef = useRef(onNeedsGesture);
  gestureRef.current = onNeedsGesture;
  const inRoom = Boolean(roomPlayback);

  const setNeedsGesture = useCallback((value: boolean) => {
    setNeedsGestureState(value);
    gestureRef.current?.(value);
  }, []);

  const applyRoomPlayback = useCallback(() => {
    const video = videoRef.current;
    const playback = playbackRef.current;
    if (!video || !playback) return;
    if (!roomSynced) {
      video.pause();
      return;
    }
    const target = livePosition(playback);
    if (video.readyState >= 1 && Math.abs(video.currentTime - target) > DRIFT_TOLERANCE_S) {
      video.currentTime = target;
    }
    if (playback.status === "PAUSED") {
      video.pause();
      setNeedsGesture(false);
    } else if (video.paused) {
      void video
        .play()
        .then(() => setNeedsGesture(false))
        .catch((err: unknown) => {
          // NotAllowedError = autoplay policy; AbortError = superseded by a newer call.
          if (err instanceof DOMException && err.name === "NotAllowedError") setNeedsGesture(true);
        });
    }
  }, [roomSynced, setNeedsGesture]);

  useEffect(() => {
    applyRoomPlayback();
  }, [applyRoomPlayback, roomPlayback?.version, roomPlayback?.status, roomPlayback?.position, roomPlayback?.updatedAt, roomSynced]);

  useEffect(() => {
    const video = videoRef.current;
    let destroyed = false;
    let renewal: ReturnType<typeof setTimeout> | undefined;
    let destroyHls: (() => void) | undefined;
    setLoading(true);
    setError(null);

    void (async () => {
      try {
        const access = await requestMediaAccess(movieId);
        const el = videoRef.current;
        if (!el || destroyed) return;
        if (access.expiresAt) {
          const delay = Date.parse(access.expiresAt) - Date.now() - 30_000;
          if (!Number.isFinite(delay) || delay <= 0) throw new Error("Media access expired before playback started.");
          renewal = setTimeout(() => setAccessRevision((v) => v + 1), delay);
        }
        if (access.url.includes(".m3u8")) {
          const { default: Hls } = await import("hls.js");
          if (destroyed) return;
          if (Hls.isSupported()) {
            const hls = new Hls();
            let recovered = false;
            hls.on(Hls.Events.ERROR, (_event, data) => {
              if (!data.fatal || destroyed) return;
              if (!recovered && data.type === Hls.ErrorTypes.NETWORK_ERROR) {
                recovered = true;
                hls.startLoad();
                return;
              }
              if (!recovered && data.type === Hls.ErrorTypes.MEDIA_ERROR) {
                recovered = true;
                hls.recoverMediaError();
                return;
              }
              clearTimeout(renewal);
              hls.destroy();
              destroyHls = undefined;
              el.pause();
              el.removeAttribute("src");
              el.load();
              setError("The film didn't load");
            });
            hls.loadSource(access.url);
            hls.attachMedia(el);
            destroyHls = () => hls.destroy();
            return;
          }
        }
        el.src = access.url;
      } catch (err) {
        if (!destroyed) setError(describeError(err, "The film didn't load"));
      } finally {
        if (!destroyed) setLoading(false);
      }
    })();

    return () => {
      destroyed = true;
      clearTimeout(renewal);
      if (video && video.currentSrc) {
        resumeRef.current = { movieId, position: video.currentTime, playing: !video.paused };
      }
      destroyHls?.();
      if (video) {
        video.pause();
        video.removeAttribute("src");
        video.load();
      }
    };
  }, [movieId, accessRevision]);

  function onLoadedMetadata() {
    const duration = videoRef.current?.duration;
    if (duration && Number.isFinite(duration)) onDuration?.(duration);
    if (inRoom) {
      applyRoomPlayback();
      return;
    }
    const video = videoRef.current;
    const resume = resumeRef.current;
    if (video && resume?.movieId === movieId) {
      video.currentTime = resume.position;
      if (resume.playing) void video.play().catch(() => undefined);
    }
  }

  const reload = () => {
    setError(null);
    setAccessRevision((v) => v + 1);
  };

  if (inRoom) {
    return (
      <>
        <video ref={videoRef} className="video" playsInline onLoadedMetadata={onLoadedMetadata} />
        {error ? (
          <div className="centered">
            <div className="in">
              <Icon name="film" />
              <h2>{error}</h2>
              <p>The room keeps going. Reload to catch up.</p>
              <button type="button" className="btn btn-primary" onClick={reload}>
                <Icon name="retry" />
                Reload film
              </button>
            </div>
          </div>
        ) : needsGesture && roomSynced ? (
          <div className="centered">
            <div className="in">
              <Icon name="play" />
              <h2>Tap to join playback</h2>
              <button type="button" className="btn btn-primary btn-lg" onClick={applyRoomPlayback}>
                <Icon name="play" />
                Join
              </button>
            </div>
          </div>
        ) : null}
      </>
    );
  }

  return (
    <div className="solo-box">
      {error ? (
        <div className="notice err" role="alert">
          <Icon name="film" />
          <div>
            <b>{error}</b>
            <div className="acts">
              <button type="button" className="btn btn-ghost btn-sm" onClick={reload}>
                <Icon name="retry" />
                Reload
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {loading && !error ? (
        <p className="meta" role="status">
          Getting the film ready…
        </p>
      ) : null}
      <video
        ref={videoRef}
        controls
        playsInline
        aria-label="Film"
        hidden={Boolean(error)}
        onLoadedMetadata={onLoadedMetadata}
      />
    </div>
  );
}
