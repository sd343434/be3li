import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isMp4, mp4DurationSeconds } from './video';

const fixture = (name: string) => readFileSync(join(__dirname, '../../test/fixtures', name));

describe('mp4 inspection', () => {
  it('recognises an MP4 and reads its duration from the movie header', () => {
    const short = fixture('short.mp4');
    expect(isMp4(short)).toBe(true);
    expect(mp4DurationSeconds(short)).toBeCloseTo(2, 1);
    expect(mp4DurationSeconds(fixture('almost.mp4'))).toBeCloseTo(119, 0);
    expect(mp4DurationSeconds(fixture('long.mp4'))).toBeCloseTo(125, 0);
  });

  it('rejects other files and survives broken ones', () => {
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);
    expect(isMp4(png)).toBe(false);
    expect(isMp4(Buffer.from('ftyp'))).toBe(false);
    // Starts like an MP4 but has no movie header: no duration, no crash.
    const headerOnly = fixture('short.mp4').subarray(0, 32);
    expect(isMp4(headerOnly)).toBe(true);
    expect(mp4DurationSeconds(headerOnly)).toBeNull();
    expect(mp4DurationSeconds(Buffer.alloc(0))).toBeNull();
    // A box that claims to be larger than the file is ignored rather than read past the end.
    const lying = Buffer.concat([Buffer.from([0xff, 0xff, 0xff, 0xff]), Buffer.from('moov'), Buffer.alloc(16)]);
    expect(mp4DurationSeconds(lying)).toBeNull();
  });
});
