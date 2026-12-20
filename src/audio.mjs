export const formats = {
  mp3: ["audio/mpeg", "libmp3lame", "320k"],
  m4a: ["audio/mp4", "aac", "320k"],
  flac: ["audio/flac", "flac"],
  wav: ["audio/wav", "pcm_s16le"],
  ogg: ["audio/ogg", "libvorbis", "192k"],
  opus: ["audio/ogg", "libopus", "192k"],
  aac: ["audio/aac", "aac", "256k"],
};
export const extension = (name) => name.split(".").pop().toLowerCase();
export const lengthOf = (blocks) =>
  blocks.reduce((n, b) => n + b.end - b.start, 0);
export const block = (start, end) => ({ start, end, in: 0, out: 0 });
// The closest position to v that lies inside a kept block.
export function nearest(blocks, v) {
  let best = blocks[0].start;
  for (const b of blocks) {
    const c = Math.min(b.end, Math.max(b.start, v));
    if (Math.abs(c - v) < Math.abs(best - v)) best = c;
  }
  return best;
}
// The next multiple of step above (dir 1) or below (dir -1) v: 3.24 + 0.25 gives 3.25, then 3.5.
export function stepped(v, step, dir) {
  const n = v / step;
  const k = dir > 0 ? Math.floor(n + 1e-9) + 1 : Math.ceil(n - 1e-9) - 1;
  return +(k * step).toFixed(9);
}
export function bound(b) {
  const duration = b.end - b.start;
  return { ...b, in: Math.min(b.in, duration), out: Math.min(b.out, duration) };
}
export function edit(blocks, i, a, z, action) {
  let b = blocks[i];
  if (a < b.start || z > b.end || z - a < 0.01)
    throw Error("Select at least 0.01 seconds within this block");
  const parts =
    action === "trim"
      ? [bound({ ...b, start: a, end: z })]
      : [
          { ...b, end: a, out: 0 },
          { ...b, start: action === "split" ? a : z, in: 0 },
        ]
          .filter((p) => p.end - p.start >= 0.01)
          .map(bound);
  if (action === "split" && parts.length !== 2)
    throw Error("Place the start marker inside the block");
  const next = blocks.toSpliced(i, 1, ...parts);
  if (!next.length) throw Error("Keep some audio in your track");
  return next;
}
export function renderArgs(input, output, blocks, ext) {
  if (
    !Object.hasOwn(formats, ext) ||
    !Array.isArray(blocks) ||
    !blocks.length ||
    blocks.length > 100
  )
    throw Error("Invalid format or block count");
  const [, codec, rate] = formats[ext];
  let last = 0;
  const filters = blocks.map((b, i) => {
    const d = b.end - b.start;
    if (
      ![b.start, b.end, b.in, b.out].every(
        (x) => Number.isFinite(x) && x >= 0 && x <= 86400,
      ) ||
      b.start < last ||
      d < 0.009 ||
      b.in > d ||
      b.out > d
    )
      throw Error("Invalid block");
    last = b.end;
    return (
      "[0:a:0]atrim=start=" +
      b.start +
      ":end=" +
      b.end +
      ",asetpts=PTS-STARTPTS" +
      (b.in ? ",afade=t=in:d=" + b.in : "") +
      (b.out
        ? ",afade=t=out:st=" + Math.max(0, d - b.out).toFixed(6) + ":d=" + b.out
        : "") +
      "[b" +
      i +
      "]"
    );
  });
  const graph =
    filters.join(";") +
    ";" +
    blocks.map((_, i) => "[b" + i + "]").join("") +
    "concat=n=" +
    blocks.length +
    ":v=0:a=1[edited]";
  return [
    "-y",
    "-protocol_whitelist",
    "file",
    "-format_whitelist",
    "aac,flac,mp3,mov,mp4,m4a,3gp,3g2,mj2,ogg,wav",
    "-i",
    input,
    "-filter_complex",
    graph,
    "-map",
    "[edited]",
    "-map_metadata",
    "0",
    "-map_chapters",
    "-1",
    "-c:a",
    codec,
    ...(rate ? ["-b:a", rate] : []),
    output,
  ];
}
