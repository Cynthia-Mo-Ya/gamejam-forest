// Both the live server and the offline cache serve one inclusive byte range.
// The player probes the start of the audio and can resume at any offset.
export function byteRange(header: string, size: number) {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(header);
  if (!match || size <= 0 || (!match[1] && !match[2])) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  if (start > end) return null;
  return {start, end, length:end-start+1, contentRange:`bytes ${start}-${end}/${size}`};
}
