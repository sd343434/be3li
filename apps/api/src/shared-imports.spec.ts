import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { GOVERNORATES as SHARED_GOVERNORATES, UPLOAD_MAX_BYTES as SHARED_LIMIT, VIDEO_MAX_BYTES as SHARED_VIDEO_BYTES, VIDEO_MAX_SECONDS as SHARED_VIDEO_SECONDS } from '@be3li/shared';
import { DEFAULT_REGIONS } from './common/governorates';
import { UPLOAD_MAX_BYTES, VIDEO_MAX_BYTES, VIDEO_MAX_SECONDS } from './uploads/sniff';

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? sources(join(dir, e.name)) : e.name.endsWith('.ts') && !e.name.endsWith('.spec.ts') ? [join(dir, e.name)] : [],
  );
}

describe('@be3li/shared in the API', () => {
  // The shared package ships TypeScript source, which the compiled server
  // cannot load at run time. Types are erased by the compiler; values are not.
  it('is imported for types only', () => {
    const offenders = sources(__dirname).filter((file) =>
      /^import (?!type )[^;]*from '@be3li\/shared'/m.test(readFileSync(file, 'utf8')),
    );
    expect(offenders).toEqual([]);
  });

  it('agrees with the apps on the upload size limit', () => {
    expect(UPLOAD_MAX_BYTES).toBe(SHARED_LIMIT);
    expect(VIDEO_MAX_BYTES).toBe(SHARED_VIDEO_BYTES);
    expect(VIDEO_MAX_SECONDS).toBe(SHARED_VIDEO_SECONDS);
  });

  it('agrees with the apps on the list of governorates', () => {
    expect(DEFAULT_REGIONS).toEqual(SHARED_GOVERNORATES.map((g) => ({ ...g })));
  });
});
