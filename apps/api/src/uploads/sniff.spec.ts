import { sniffMime } from './sniff';

const pad = (head: number[] | string) =>
  Buffer.concat([typeof head === 'string' ? Buffer.from(head, 'latin1') : Buffer.from(head), Buffer.alloc(16)]);

describe('sniffMime', () => {
  it('recognises the accepted file types from their first bytes', () => {
    expect(sniffMime(pad([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(sniffMime(pad([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe('image/png');
    expect(sniffMime(pad('RIFF\0\0\0\0WEBP'))).toBe('image/webp');
    expect(sniffMime(pad('%PDF-1.7'))).toBe('application/pdf');
  });

  it('rejects everything else, whatever it is called', () => {
    expect(sniffMime(pad('<html><script>'))).toBeNull();
    expect(sniffMime(pad('MZ'))).toBeNull();
    expect(sniffMime(pad('<svg xmlns='))).toBeNull();
    expect(sniffMime(Buffer.from([0xff, 0xd8]))).toBeNull();
  });
});
