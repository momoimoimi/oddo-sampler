/** Peak per bin (0..1), max over all channels. */
export function computePeaks(buffer: AudioBuffer, bins = 96): number[] {
  const len = buffer.length;
  const per = Math.max(1, Math.floor(len / bins));
  const peaks = new Array<number>(bins).fill(0);
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch);
    for (let b = 0; b < bins; b++) {
      let max = 0;
      const start = b * per;
      const end = Math.min(len, start + per);
      // stride for speed on long files
      const stride = Math.max(1, Math.floor(per / 400));
      for (let i = start; i < end; i += stride) {
        const v = Math.abs(data[i]);
        if (v > max) max = v;
      }
      if (max > peaks[b]) peaks[b] = max;
    }
  }
  return peaks.map((p) => Math.round(Math.min(1, p) * 1000) / 1000);
}
