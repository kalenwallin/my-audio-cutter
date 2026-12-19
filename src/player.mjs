// All positions on the waveform refer to the original recording.
export function play(ctx, buffer, blocks, from, onTime, onEnd) {
  const start = ctx.currentTime + 0.035;
  let offset = 0,
    frame;
  const clips = [];
  for (const b of blocks) {
    const at = Math.max(from, b.start);
    if (at >= b.end) continue;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const fadeIn = ctx.createGain(),
      fadeOut = ctx.createGain();
    source.connect(fadeIn).connect(fadeOut).connect(ctx.destination);
    const when = start + offset,
      d = b.end - at;
    if (b.in) {
      fadeIn.gain.setValueAtTime(Math.min(1, (at - b.start) / b.in), when);
      if (at < b.start + b.in)
        fadeIn.gain.linearRampToValueAtTime(1, when + b.start + b.in - at);
    }
    if (b.out) {
      fadeOut.gain.setValueAtTime(
        Math.min(1, d / b.out),
        when + Math.max(0, d - b.out),
      );
      fadeOut.gain.linearRampToValueAtTime(0, when + d);
    }
    source.start(when, at, d);
    clips.push({ source, at, offset, d });
    offset += d;
  }
  function tick() {
    const elapsed = Math.max(0, ctx.currentTime - start);
    const c = clips.find((c) => elapsed < c.offset + c.d);
    if (!c) {
      onEnd();
      return;
    }
    onTime(c.at + elapsed - c.offset);
    frame = requestAnimationFrame(tick);
  }
  frame = requestAnimationFrame(tick);
  return () => {
    cancelAnimationFrame(frame);
    clips.forEach((c) => c.source.stop());
  };
}
export function peaks(buffer) {
  const data = Array.from({ length: buffer.numberOfChannels }, (_, i) =>
    buffer.getChannelData(i),
  );
  const step = Math.max(1, Math.ceil(buffer.length / 2400));
  const values = [];
  for (let i = 0; i < buffer.length; i += step) {
    let peak = 0;
    for (const channel of data)
      for (let j = i; j < Math.min(buffer.length, i + step); j += 3)
        peak = Math.max(peak, Math.abs(channel[j]));
    values.push(peak);
  }
  const max = Math.max(0.001, ...values);
  return values.map((v) => v / max);
}
