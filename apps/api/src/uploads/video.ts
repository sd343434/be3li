/**
 * Reads what we need from an MP4 / MOV file without decoding it: that it is
 * one, and how long it runs. Both come from the container's own boxes.
 */

interface Box {
  type: string;
  start: number;
  end: number;
}

/** Top-level or nested boxes between two offsets. */
function boxes(data: Buffer, from: number, to: number): Box[] {
  const found: Box[] = [];
  let offset = from;
  while (offset + 8 <= to) {
    let size = data.readUInt32BE(offset);
    const type = data.toString('latin1', offset + 4, offset + 8);
    let header = 8;
    if (size === 1) {
      // 64-bit size follows the type.
      if (offset + 16 > to) break;
      size = Number(data.readBigUInt64BE(offset + 8));
      header = 16;
    } else if (size === 0) {
      size = to - offset; // box runs to the end
    }
    if (size < header || offset + size > to) break;
    found.push({ type, start: offset + header, end: offset + size });
    offset += size;
  }
  return found;
}

/** True for files that start like an MP4 / MOV (an `ftyp` box first). */
export function isMp4(data: Buffer): boolean {
  return data.length >= 12 && data.toString('latin1', 4, 8) === 'ftyp';
}

/** Duration in seconds from the movie header, or null when it cannot be read. */
export function mp4DurationSeconds(data: Buffer): number | null {
  const moov = boxes(data, 0, data.length).find((b) => b.type === 'moov');
  if (!moov) return null;
  const mvhd = boxes(data, moov.start, moov.end).find((b) => b.type === 'mvhd');
  if (!mvhd || mvhd.end - mvhd.start < 20) return null;
  const version = data.readUInt8(mvhd.start);
  // version 0: 32-bit times; version 1: 64-bit times.
  const timescale = data.readUInt32BE(mvhd.start + (version === 1 ? 20 : 12));
  const duration = version === 1 ? Number(data.readBigUInt64BE(mvhd.start + 24)) : data.readUInt32BE(mvhd.start + 16);
  if (!timescale || !Number.isFinite(duration)) return null;
  return duration / timescale;
}
