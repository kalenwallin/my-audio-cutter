import React, { useState, useRef, useEffect } from "react";
import {
  FolderOpen,
  Smartphone,
  Scissors,
  Play,
  Pause,
  SkipBack,
  Undo2,
  Redo2,
  Save,
  Plus,
  Minus,
  X,
  Check,
  Trash2,
  Square,
  FileMusic,
  ChevronRight,
  ChevronDown,
  SplitSquareHorizontal,
} from "lucide-react";
import {
  block,
  edit,
  bound,
  lengthOf,
  formats,
  extension,
  nearest,
  stepped,
} from "./audio.mjs";
import { play, peaks } from "./player.mjs";
import {
  openFile,
  listPhone,
  saveFile,
  findDraft,
  keepWebAudio,
  saveDraft,
} from "./files.mjs";
const time = (v) => {
  let cs = Math.round(v * 100);
  return (
    Math.floor(cs / 6000) +
    ":" +
    String(Math.floor(cs / 100) % 60).padStart(2, "0") +
    "." +
    String(cs % 100).padStart(2, "0")
  );
};
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const presets = [60, 10, 1, 0.25, 0.05, 0.01];
function Numeric({ label, value, onChange, clock = false }) {
  const [draft, set] = useState(null),
    [size, setSize] = useState(0.25);
  // Step from the value as shown, so a hidden 3.2499 moves on from 3.25.
  const shown = clock ? Math.round(value * 100) / 100 : +value.toFixed(3);
  function commit() {
    const bits = draft?.trim().split(":").map(Number);
    if (bits?.length <= 2 && bits.every(Number.isFinite))
      onChange(bits.length === 2 ? bits[0] * 60 + bits[1] : bits[0]);
    set(null);
  }
  return (
    <div className="numeric">
      <label>
        {label}
        <input
          aria-label={label}
          inputMode={clock ? "text" : "decimal"}
          value={draft ?? (clock ? time(value) : shown)}
          onChange={(e) => set(e.target.value)}
          onFocus={(e) => e.target.select()}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.target.blur();
          }}
        />
      </label>
      <div className="step">
        <button
          aria-label={"Decrease " + label}
          onClick={() => onChange(stepped(shown, size, -1))}
        >
          <Minus />
        </button>
        <span className="size">
          {size} s
          <ChevronDown />
          <select
            aria-label={label + " step"}
            value={size}
            onChange={(e) => setSize(+e.target.value)}
          >
            {presets.map((s) => (
              <option key={s} value={s}>
                {s} {s === 1 ? "second" : "seconds"}
              </option>
            ))}
          </select>
        </span>
        <button
          aria-label={"Increase " + label}
          onClick={() => onChange(stepped(shown, size, 1))}
        >
          <Plus />
        </button>
      </div>
    </div>
  );
}
function Wave({ track, blocks, i, range, setEdge, pos, scrub, cut, begin }) {
  const ref = useRef(),
    drag = useRef(),
    [speed, setSpeed] = useState(0);
  const duration = track.buffer.duration,
    pct = (v) => (100 * v) / duration + "%";
  useEffect(() => {
    const canvas = ref.current;
    const draw = () => {
      const w = (canvas.width = canvas.clientWidth * 2),
        h = (canvas.height = canvas.clientHeight * 2),
        c = canvas.getContext("2d");
      const data = track.peaks;
      for (let x = 0; x < w; x += 5) {
        const t = (x / w) * duration;
        const b = blocks.find((b) => b.start <= t && b.end >= t);
        const excluded = cut && t >= range[0] && t <= range[1];
        const amp = b
          ? Math.min(1, (t - b.start) / (b.in || 1e-9)) *
            Math.min(1, (b.end - t) / (b.out || 1e-9))
          : 1;
        const y = Math.max(
          3,
          amp *
            h *
            0.88 *
            Math.max(
              ...data.slice(
                Math.floor((x / w) * data.length),
                Math.ceil(((x + 5) / w) * data.length),
              ),
            ),
        );
        c.fillStyle = excluded
          ? "#ff9c88"
          : !b
            ? "#535957"
            : b === blocks[i]
              ? "#54e897"
              : "#368861";
        c.fillRect(x, (h - y) / 2, 3.6, y);
      }
    };
    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    draw();
    return () => observer.disconnect();
  }, [track, blocks, i, range[0], range[1], cut]);
  function at(e) {
    const r = ref.current.getBoundingClientRect();
    return clamp((e.clientX - r.left) / r.width, 0, 1) * duration;
  }
  // A handle knob or the playhead thumb always picks that control. Otherwise
  // the closest line within reach wins, so the playhead can be grabbed right
  // beside a handle. Anywhere else seeks there and keeps scrubbing.
  function down(e) {
    if (drag.current || e.button > 0) return;
    const r = ref.current.getBoundingClientRect();
    const gap = (v) => Math.abs(e.clientX - r.left - (v / duration) * r.width);
    const knob = e.target.dataset.edge;
    const n = knob != null ? +knob : +(gap(range[1]) < gap(range[0]));
    const thumb =
      e.target.classList.contains("thumb") ||
      (knob == null &&
        gap(pos) <= (e.pointerType === "mouse" ? 13 : 22) &&
        gap(pos) < gap(range[n]));
    e.currentTarget.setPointerCapture(e.pointerId);
    if (!thumb && (knob != null || gap(range[n]) <= 13)) {
      begin();
      drag.current = { edge: n };
    } else {
      const v = thumb ? pos : at(e);
      drag.current = { v, x: e.clientX, x0: e.clientX };
      scrub.start(v);
    }
  }
  // The playhead follows the finger's movement rather than jumping to it.
  // Sliding the finger above or below the waveform slows it down.
  function move(e) {
    const d = drag.current;
    if (!d) return;
    if (d.edge != null) return setEdge(d.edge, at(e), true);
    const r = ref.current.getBoundingClientRect();
    const away = Math.max(0, r.top - e.clientY, e.clientY - r.bottom);
    const rate = away < 48 ? 1 : away < 128 ? 1 / 4 : 1 / 16;
    d.v = clamp(
      d.v + ((e.clientX - d.x) / r.width) * duration * rate,
      0,
      duration,
    );
    d.x = e.clientX;
    if (rate < 1 || Math.abs(e.clientX - d.x0) > 4) setSpeed(rate);
    scrub.move(d.v);
  }
  function up() {
    const d = drag.current;
    drag.current = null;
    setSpeed(0);
    if (d && d.edge == null) scrub.end(d.v);
  }
  return (
    <>
      <div
        className={"wave " + (cut ? "cut" : "")}
        onPointerDown={down}
        onPointerMove={move}
        onLostPointerCapture={up}
      >
        <canvas ref={ref} />
        <div
          className="selection"
          style={{ left: pct(range[0]), width: pct(range[1] - range[0]) }}
        />
        {[0, 1].map((n) => (
          <div
            key={n}
            className={"handle h" + n}
            style={{ left: pct(range[n]) }}
          >
            <i data-edge={n} />
          </div>
        ))}
        <div className="playhead" style={{ left: pct(pos) }} />
        <div className="thumb" style={{ left: pct(pos) }} />
        {speed > 0 && (
          <div className="scrub">
            <b>{time(pos)}</b>
            {speed === 1
              ? "Slide down to fine-tune"
              : speed === 1 / 4
                ? "¼ speed"
                : "1/16 speed"}
          </div>
        )}
      </div>
      <div className="ticks">
        {[0, 0.25, 0.5, 0.75, 1].map((n) => (
          <span key={n}>{time(duration * n).slice(0, -3)}</span>
        ))}
      </div>
    </>
  );
}
export default function Editor({ mobile = false }) {
  const [track, T] = useState(),
    [blocks, B] = useState([]),
    [i, I] = useState(0),
    [cut, C] = useState(null),
    [pos, P] = useState(0),
    [playing, A] = useState(false),
    [busy, W] = useState(""),
    [notice, N] = useState(""),
    [modal, M] = useState(""),
    [rows, R] = useState([]),
    [query, Q] = useState(""),
    [ext, E] = useState("mp3");
  const ctx = useRef(),
    stopper = useRef(),
    undo = useRef([]),
    redo = useRef([]),
    ready = useRef(false),
    latest = useRef(null);
  const b = blocks[i],
    range = cut || [b?.start, b?.end];
  function stop() {
    stopper.current?.();
    stopper.current = null;
    A(false);
  }
  useEffect(
    () => () => {
      stopper.current?.();
      ctx.current?.close();
    },
    [],
  );
  function listen(start) {
    stop();
    ctx.current.resume();
    A(true);
    stopper.current = play(ctx.current, track.buffer, blocks, start, P, () => {
      A(false);
      P(blocks[0].start);
      stopper.current = null;
    });
  }
  function seek(v) {
    const start = nearest(blocks, v);
    P(start);
    if (playing) listen(start);
  }
  // Playback pauses while the playhead is dragged and resumes from where it
  // is released.
  const resume = useRef(false);
  const scrub = {
    start(v) {
      resume.current = playing;
      stop();
      P(nearest(blocks, v));
    },
    move: (v) => P(nearest(blocks, v)),
    end(v) {
      if (resume.current) listen(nearest(blocks, v));
      resume.current = false;
    },
  };
  function remember() {
    stop();
    undo.current = [...undo.current.slice(-79), { blocks, i }];
    redo.current = [];
    N("");
  }
  function change(next, index = i, drag = false) {
    if (!drag) remember();
    B(next);
    I(index);
    P(next[0].start);
    C(null);
  }
  function history(a, z) {
    if (!a.current.length) return;
    z.current.push({ blocks, i });
    const last = a.current.pop();
    stop();
    change(last.blocks, last.i, true);
  }
  function edge(n, v, drag) {
    const next = [...range];
    const gap = Math.min(0.02, range[1] - range[0]);
    const low = cut ? b.start : (blocks[i - 1]?.end ?? 0),
      high = cut ? b.end : (blocks[i + 1]?.start ?? track.buffer.duration);
    next[n] = n ? clamp(v, next[0] + gap, high) : clamp(v, low, next[1] - gap);
    if (cut) C(next);
    else
      change(
        blocks.with(i, bound({ ...b, start: next[0], end: next[1] })),
        i,
        drag,
      );
  }
  function apply(action) {
    try {
      const next = edit(blocks, i, ...(cut || [pos, b.end]), action);
      if (next.length > 100) throw Error("Maximum 100 blocks");
      change(next, Math.min(next.length - 1, i));
    } catch (e) {
      N(e.message);
    }
  }
  async function run(msg, fn) {
    stop();
    N("");
    W(msg);
    try {
      await fn();
    } catch (e) {
      if (e.name !== "AbortError")
        N(e.message || "Could not process this track");
    } finally {
      W("");
    }
  }
  useEffect(() => {
    if (notice && !modal) window.scrollTo({ top: 0, behavior: "smooth" });
  }, [notice, modal]);
  async function load(file, draft) {
    ctx.current ??= new AudioContext();
    window.scrollTo(0, 0);
    M("");
    if (mobile) {
      T(null);
      B([]);
    }
    // Decoding detaches its input. Keep the original bytes for web storage.
    const store = !mobile && !draft;
    const buffer = await ctx.current.decodeAudioData(
      store ? file.data.slice(0) : file.data,
    );
    if (buffer.duration < 0.05) throw Error("Track too short");
    if (store) {
      try {
        await keepWebAudio(file);
      } catch {
        file.draftId = null;
        saveDraft(false, null);
        N("Browser storage unavailable. This edit won't survive a refresh.");
      }
    }
    const fits =
      draft?.blocks?.[draft.i] &&
      draft.blocks.every(
        (x) => x.start >= 0 && x.start < x.end && x.end <= buffer.duration,
      );
    const d = fits ? draft : null;
    T({ ...file, data: null, buffer, peaks: peaks(buffer) });
    B(d?.blocks ?? [block(0, buffer.duration)]);
    I(d?.i ?? 0);
    C(d?.cut ?? null);
    P(d?.pos ?? 0);
    undo.current = d?.undo ?? [];
    redo.current = d?.redo ?? [];
    E(
      d?.ext ??
        (Object.hasOwn(formats, extension(file.name))
          ? extension(file.name)
          : "mp3"),
    );
  }
  function open(row) {
    run("Opening audio…", async () => {
      ctx.current ??= new AudioContext();
      const file = await openFile(mobile, row);
      if (file) await load(file);
    });
  }
  // The open track is kept as a draft, so leaving the app, even when Android
  // closes it, or refreshing the page returns to the same edit.
  latest.current = track && {
    draftId: track.draftId,
    name: track.name,
    size: track.size,
    blocks,
    i,
    cut,
    pos,
    ext,
    undo: undo.current,
    redo: redo.current,
  };
  function persist() {
    const draft = latest.current;
    if (!ready.current || (!mobile && !draft?.draftId)) return;
    if (saveDraft(mobile, draft) === false)
      N("Could not save the draft. Check your browser storage.");
  }
  useEffect(() => {
    let cancelled = false;
    findDraft(mobile).then(async (saved) => {
      if (cancelled) return;
      if (saved)
        await run("Restoring your draft…", async () => {
          try {
            await load(
              { ...saved.file, data: await saved.data() },
              saved.draft,
            );
          } catch (e) {
            saveDraft(mobile, null);
            throw e;
          }
        });
      ready.current = true;
    });
    const leave = persist;
    const hidden = () => document.hidden && leave();
    document.addEventListener("visibilitychange", hidden);
    if (!mobile) window.addEventListener("pagehide", leave);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", leave);
    };
  }, []);
  useEffect(() => {
    if (!ready.current) return;
    const t = setTimeout(persist, 300);
    return () => clearTimeout(t);
  }, [track, blocks, i, cut, ext]);
  function phone() {
    run("Looking for audio…", async () => {
      R(await listPhone());
      Q("");
      M("phone");
    });
  }
  function save(replace) {
    run("Rendering audio…", async () => {
      const message = await saveFile(mobile, track, blocks, ext, replace);
      if (message) {
        M("");
        N(message);
        if (replace) {
          if (!mobile) saveDraft(false, null);
          T(null);
          B([]);
        }
      }
    });
  }
  const actions = (
    <div className="actions">
      <button className={!track ? "green" : ""} onClick={() => open()}>
        <FolderOpen />
        {track ? "Open" : mobile ? "Open audio" : "Open Mac file"}
      </button>
      {!mobile && (
        <button onClick={phone}>
          <Smartphone />
          {track ? "Phone" : "Browse phone"}
        </button>
      )}
    </div>
  );
  return (
    <main>
      <header>
        <svg className="logo" viewBox="0 0 108 108" aria-hidden="true">
          <path
            fill="#65ffac"
            d="M108 54C108 92.3 92.3 108 54 108S0 92.3 0 54 15.7 0 54 0s54 15.7 54 54Z"
          />
          <path
            stroke="#151719"
            strokeWidth="6"
            strokeLinecap="round"
            d="M27 50v8M38 39v30M49 28v52M60 44v20M71 35v38M82 49v10"
          />
        </svg>
        <strong>MyAudioCutter</strong>
        {track && actions}
      </header>
      {notice && (
        <aside role="status">
          {notice}
          <button onClick={() => N("")}>
            <X />
          </button>
        </aside>
      )}
      {!track ? (
        <section className="empty">
          <div className="graphic">
            {Array.from({ length: 77 }, (_, i) => (
              <i
                key={i}
                style={{
                  height:
                    Math.round(
                      (6 +
                        Math.abs(Math.sin(i * 31) * Math.cos(i * 0.21)) * 88) *
                        Math.sin((Math.PI * (i + 1)) / 78),
                    ) + "%",
                }}
              />
            ))}
            <span>
              <Scissors />
            </span>
          </div>
          <h1>Cut your audio</h1>
          <p>Trim a track, remove sections, and fade each block.</p>
          {actions}
          <small>MP3 · M4A · WAV · FLAC · OGG · AAC · OPUS</small>
        </section>
      ) : (
        <>
          <div className="title">
            <FileMusic />
            <div>
              <h2>{track.name}</h2>
              <small>
                {track.model || (mobile ? "Android" : "Mac")} ·{" "}
                {time(track.buffer.duration)} original
              </small>
            </div>
            <button
              aria-label="Undo"
              disabled={!undo.current.length}
              onClick={() => history(undo, redo)}
            >
              <Undo2 />
            </button>
            <button
              aria-label="Redo"
              disabled={!redo.current.length}
              onClick={() => history(redo, undo)}
            >
              <Redo2 />
            </button>
          </div>
          <section className="panel">
            <Wave
              {...{ track, blocks, i, range, pos, scrub, cut }}
              begin={() => (cut ? stop() : remember())}
              setEdge={edge}
            />
            <div className="transport">
              <button aria-label="Restart" onClick={() => seek(0)}>
                <SkipBack />
              </button>
              <button
                className="green round"
                aria-label={playing ? "Pause" : "Play"}
                onClick={() =>
                  playing
                    ? stop()
                    : listen(pos < blocks.at(-1).end ? pos : blocks[0].start)
                }
              >
                {playing ? <Pause /> : <Play fill="currentColor" />}
              </button>
              <button
                aria-label="Stop"
                onClick={() => {
                  stop();
                  P(blocks[0].start);
                }}
              >
                <Square />
              </button>
              <output>{time(pos)}</output>
            </div>
          </section>
          <div className="workspace">
            <section>
              <div className="row">
                <h3>{cut ? "Remove range" : "Trim block " + (i + 1)}</h3>
                {cut ? (
                  <>
                    <button onClick={() => C(null)}>Cancel</button>
                    <button className="danger" onClick={() => apply("cut")}>
                      <Scissors />
                      Cut
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      onClick={() => apply("split")}
                      disabled={pos <= b.start || pos >= b.end}
                    >
                      <SplitSquareHorizontal />
                      Split
                    </button>
                    <button
                      onClick={() => {
                        stop();
                        C([
                          b.start + (b.end - b.start) / 3,
                          b.end - (b.end - b.start) / 3,
                        ]);
                      }}
                    >
                      <Scissors />
                      Cut out
                    </button>
                  </>
                )}
              </div>
              <div className="pair">
                {["Start", "End"].map((label, n) => (
                  <Numeric
                    key={label}
                    label={label}
                    clock
                    value={range[n]}
                    onChange={(v) => edge(n, v)}
                  />
                ))}
              </div>
              {!cut && (
                <div className="pair">
                  {["in", "out"].map((k) => (
                    <Numeric
                      key={k}
                      label={"Fade " + k + " (s)"}
                      value={b[k]}
                      onChange={(v) =>
                        change(
                          blocks.with(i, bound({ ...b, [k]: Math.max(0, v) })),
                        )
                      }
                    />
                  ))}
                </div>
              )}
            </section>
            <section>
              <div className="row">
                <h3>Kept blocks</h3>
                <small>{time(lengthOf(blocks))} total</small>
              </div>
              <div className="blocks">
                {blocks.map((x, j) => (
                  <div key={j} className={j === i ? "active" : ""}>
                    <button
                      disabled={!!cut}
                      onClick={() => {
                        stop();
                        I(j);
                        P(x.start);
                      }}
                    >
                      <b>{j + 1}</b>
                      {time(x.start)} – {time(x.end)}
                      <ChevronRight />
                    </button>
                    {blocks.length > 1 && (
                      <button
                        aria-label={"Remove block " + (j + 1)}
                        disabled={!!cut}
                        onClick={() => change(blocks.toSpliced(j, 1), 0)}
                      >
                        <Trash2 />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              <button
                className="green full"
                disabled={!!cut}
                onClick={() => {
                  stop();
                  N("");
                  M("save");
                }}
              >
                <Save />
                Save audio
              </button>
            </section>
          </div>
        </>
      )}
      {modal && (
        <div className="shade">
          <section className="dialog">
            <div className="row">
              <h3>
                {modal === "phone"
                  ? "Phone audio"
                  : modal === "confirm"
                    ? "Replace original?"
                    : "Save audio"}
              </h3>
              <button aria-label="Close" onClick={() => M("")}>
                <X />
              </button>
            </div>
            {modal === "phone" ? (
              <>
                <input
                  type="search"
                  value={query}
                  placeholder="Search phone files"
                  onChange={(e) => Q(e.target.value)}
                />
                {!rows.length && (
                  <p>No audio found in the phone’s media folders.</p>
                )}
                {rows
                  .filter((r) =>
                    r.path.toLowerCase().includes(query.toLowerCase()),
                  )
                  .map((r) => (
                    <button className="file" key={r.id} onClick={() => open(r)}>
                      {r.model} · {r.path}
                    </button>
                  ))}
              </>
            ) : modal === "confirm" ? (
              <>
                <p>
                  This overwrites {track.name} with the edited audio. This
                  cannot be undone. Artwork and some tags may be lost.
                </p>
                <button className="danger full" onClick={() => save(true)}>
                  Replace original
                </button>
              </>
            ) : (
              <>
                <p>
                  {time(lengthOf(blocks))} · {blocks.length} kept{" "}
                  {blocks.length === 1 ? "block" : "blocks"}
                </p>
                <label>
                  Format
                  <select value={ext} onChange={(e) => E(e.target.value)}>
                    {Object.entries(formats).map(([key, f]) => (
                      <option key={key} value={key}>
                        {key.toUpperCase()} · {f[2] ? f[2] + "bps" : "Lossless"}
                      </option>
                    ))}
                  </select>
                </label>
                <button className="green full" onClick={() => save(false)}>
                  <Save />
                  Save as new
                </button>
                <button
                  className="full"
                  disabled={!track.replace || ext !== extension(track.name)}
                  onClick={() => M("confirm")}
                >
                  Replace original
                </button>
                {!track.replace ? (
                  <small>Use Chrome or Edge for in-place editing.</small>
                ) : (
                  ext !== extension(track.name) && (
                    <small>Match the original format to replace.</small>
                  )
                )}
              </>
            )}
            {notice && <p>{notice}</p>}
          </section>
        </div>
      )}
      {busy && (
        <div className="shade">
          <strong>{busy}</strong>
        </div>
      )}
    </main>
  );
}
