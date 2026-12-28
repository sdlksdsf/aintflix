"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Preferences, Title } from "@/lib/types";
import { previewStreamFor } from "@/lib/catalog";
import { fmtTime } from "./ui";

const CAPTIONS = [
  "[♪ cinematic music playing ♪]",
  "Every story begins with a single step…",
  "— You came back. I knew you would.",
  "[wind howls in the distance]",
  "This is only the beginning.",
  "— Then let's finish what we started.",
  "[♪ theme swells ♪]",
];

interface Props {
  title: Title;
  episodeLabel?: string;
  resumeSec: number;
  prefs: Preferences;
  onClose: () => void;
  onProgress: (titleId: string, positionSec: number, durationSec: number, episodeLabel?: string) => void;
  toast: (msg: string) => void;
}

export default function Player({ title, episodeLabel, resumeSec, prefs, onClose, onProgress, toast }: Props) {
  const stream = previewStreamFor(title.id + (episodeLabel ?? ""));
  const videoRef = useRef<HTMLVideoElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const audioRef = useRef<{ ctx: AudioContext; low: BiquadFilterNode; high: BiquadFilterNode } | null>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.9);
  const [muted, setMuted] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [subs, setSubs] = useState(true);
  const [quality, setQuality] = useState(prefs.quality);
  const [spatial, setSpatial] = useState(prefs.spatialAudio);
  const [spatialFailed, setSpatialFailed] = useState(false);
  const [showUi, setShowUi] = useState(true);
  const [note, setNote] = useState<string | null>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSave = useRef(0);

  const save = useCallback(() => {
    const v = videoRef.current;
    if (v && v.duration > 0) onProgress(title.id, v.currentTime, v.duration, episodeLabel);
  }, [onProgress, title.id, episodeLabel]);

  const poke = useCallback(() => {
    setShowUi(true);
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setShowUi(false), 3200);
  }, []);

  useEffect(() => {
    poke();
    const onKey = (e: KeyboardEvent) => {
      const v = videoRef.current;
      if (e.key === "Escape") {
        save();
        onClose();
      } else if (e.key === " " && v) {
        e.preventDefault();
        if (v.paused) void v.play();
        else v.pause();
      } else if (e.key === "ArrowRight" && v) v.currentTime = Math.min(v.duration || 0, v.currentTime + 10);
      else if (e.key === "ArrowLeft" && v) v.currentTime = Math.max(0, v.currentTime - 10);
      else if (e.key.toLowerCase() === "f") toggleFullscreen();
      poke();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      save();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Spatial enhancement via Web Audio (only where the stream allows CORS).
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (spatial && !spatialFailed) {
      try {
        if (!audioRef.current) {
          const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          const ctx = new Ctx();
          const source = ctx.createMediaElementSource(v);
          const low = ctx.createBiquadFilter();
          low.type = "lowshelf";
          low.frequency.value = 180;
          const high = ctx.createBiquadFilter();
          high.type = "highshelf";
          high.frequency.value = 5200;
          const comp = ctx.createDynamicsCompressor();
          source.connect(low).connect(high).connect(comp).connect(ctx.destination);
          audioRef.current = { ctx, low, high };
        }
        audioRef.current.low.gain.value = 5.5;
        audioRef.current.high.gain.value = 4;
        void audioRef.current.ctx.resume();
      } catch {
        setSpatialFailed(true);
        setNote("Spatial enhancement isn't available for this preview stream on this device.");
      }
    } else if (audioRef.current) {
      audioRef.current.low.gain.value = 0;
      audioRef.current.high.gain.value = 0;
    }
  }, [spatial, spatialFailed]);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void wrapRef.current?.requestFullscreen?.().catch(() => toast("Fullscreen is not available here."));
  };

  const caption = CAPTIONS[Math.floor(time / 6) % CAPTIONS.length];

  return (
    <div
      ref={wrapRef}
      className={`player-wrap${showUi ? "" : " hide-ui"}`}
      onMouseMove={poke}
      onTouchStart={poke}
      role="dialog"
      aria-label={`Player: ${title.name}`}
    >
      <video
        key={`${stream.url}-${spatial && !spatialFailed ? "cors" : "plain"}`}
        ref={videoRef}
        src={stream.url}
        crossOrigin={spatial && !spatialFailed ? "anonymous" : undefined}
        autoPlay
        playsInline
        onLoadedMetadata={(e) => {
          const v = e.currentTarget;
          setDuration(v.duration || 0);
          if (resumeSec > 8 && resumeSec < (v.duration || 0) - 12) {
            v.currentTime = resumeSec;
            setNote(`Resumed from ${fmtTime(resumeSec)} — welcome back.`);
            setTimeout(() => setNote(null), 3600);
          }
          v.volume = volume;
          v.playbackRate = speed;
        }}
        onTimeUpdate={(e) => {
          const v = e.currentTarget;
          setTime(v.currentTime);
          if (Math.abs(v.currentTime - lastSave.current) >= 5) {
            lastSave.current = v.currentTime;
            onProgress(title.id, v.currentTime, v.duration || 0, episodeLabel);
          }
        }}
        onPlay={() => setPlaying(true)}
        onPause={() => {
          setPlaying(false);
          save();
        }}
        onEnded={() => {
          save();
          toast(`Finished preview of ${title.name}. Connect a licensed source in Settings for full playback.`);
        }}
        onError={() => {
          if (spatial && !spatialFailed) {
            setSpatialFailed(true);
            setSpatial(false);
            setNote("This preview stream doesn't allow spatial processing — playing standard audio.");
          } else {
            setNote("Preview stream could not load. Check your connection and try again.");
          }
        }}
        onClick={() => {
          const v = videoRef.current;
          if (!v) return;
          if (v.paused) void v.play();
          else v.pause();
        }}
      />

      <div className="player-top">
        <button
          className="p-btn"
          aria-label="Back"
          onClick={() => {
            save();
            onClose();
          }}
        >
          ←
        </button>
        <div style={{ flex: 1 }}>
          <h2>
            {title.name}
            {episodeLabel ? ` · ${episodeLabel}` : ""}
          </h2>
          <p>
            Preview stream — open-license sample ({stream.label}). Full playback needs a licensed source connected in
            Settings.
          </p>
        </div>
        <span className="preview-badge">◉ Preview</span>
      </div>

      {note && <div className="player-note">{note}</div>}
      {subs && playing && <div className={`caption-line ${prefs.subtitleSize}`}>{caption}</div>}

      <div className="player-bottom">
        <input
          className="seek"
          type="range"
          min={0}
          max={duration || 0}
          step={0.1}
          value={time}
          aria-label="Seek"
          onChange={(e) => {
            const v = videoRef.current;
            if (v) v.currentTime = Number(e.target.value);
            setTime(Number(e.target.value));
          }}
        />
        <div className="player-controls">
          <button
            className="p-btn"
            aria-label={playing ? "Pause" : "Play"}
            onClick={() => {
              const v = videoRef.current;
              if (!v) return;
              if (v.paused) void v.play();
              else v.pause();
            }}
          >
            {playing ? "⏸" : "▶"}
          </button>
          <button
            className="p-btn"
            aria-label="Back 10 seconds"
            onClick={() => videoRef.current && (videoRef.current.currentTime = Math.max(0, time - 10))}
          >
            ↺
          </button>
          <button
            className="p-btn"
            aria-label="Forward 10 seconds"
            onClick={() => videoRef.current && (videoRef.current.currentTime = Math.min(duration, time + 10))}
          >
            ↻
          </button>
          <button
            className="p-btn"
            aria-label={muted ? "Unmute" : "Mute"}
            onClick={() => {
              const v = videoRef.current;
              if (v) v.muted = !muted;
              setMuted(!muted);
            }}
          >
            {muted || volume === 0 ? "🔇" : "🔊"}
          </button>
          <input
            className="volume"
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={muted ? 0 : volume}
            aria-label="Volume"
            onChange={(e) => {
              const val = Number(e.target.value);
              setVolume(val);
              setMuted(val === 0);
              if (videoRef.current) {
                videoRef.current.volume = val;
                videoRef.current.muted = val === 0;
              }
            }}
          />
          <span className="p-time">
            {fmtTime(time)} / {fmtTime(duration)}
          </span>
          <span className="p-spacer" />
          <button
            className={`p-btn small${subs ? " on" : ""}`}
            onClick={() => setSubs(!subs)}
            aria-pressed={subs}
            title={`Subtitles (${prefs.subtitleLanguage.toUpperCase()})`}
          >
            CC
          </button>
          <button
            className={`p-btn small${spatial ? " on" : ""}`}
            aria-pressed={spatial}
            title="Dolby Atmos / spatial audio enhancement. True Atmos passthrough depends on your device and licensed Atmos content."
            onClick={() => {
              setSpatial(!spatial);
              setNote(
                !spatial
                  ? "Spatial enhancement on. True Dolby Atmos passthrough depends on your device + licensed Atmos content."
                  : "Spatial enhancement off.",
              );
              setTimeout(() => setNote(null), 4200);
            }}
          >
            Atmos
          </button>
          <select
            className="select"
            style={{ background: "rgba(0,0,0,.6)", color: "#fff", padding: "7px 10px" }}
            value={speed}
            aria-label="Playback speed"
            onChange={(e) => {
              const val = Number(e.target.value);
              setSpeed(val);
              if (videoRef.current) videoRef.current.playbackRate = val;
            }}
          >
            {[0.5, 0.75, 1, 1.25, 1.5, 2].map((s) => (
              <option key={s} value={s}>
                {s}×
              </option>
            ))}
          </select>
          <select
            className="select"
            style={{ background: "rgba(0,0,0,.6)", color: "#fff", padding: "7px 10px" }}
            value={quality}
            aria-label="Quality"
            onChange={(e) => {
              setQuality(e.target.value as Preferences["quality"]);
              toast("Quality preference saved. Preview streams play at their source quality.");
            }}
          >
            {["auto", "480p", "720p", "1080p", "4K"].map((q) => (
              <option key={q} value={q}>
                {q === "auto" ? "Auto" : q}
              </option>
            ))}
          </select>
          <button className="p-btn" aria-label="Fullscreen" onClick={toggleFullscreen}>
            ⛶
          </button>
        </div>
      </div>
    </div>
  );
}
