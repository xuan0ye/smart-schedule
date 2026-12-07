import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_WALLPAPER, MAX_WALLPAPER_DATA_URL_BYTES, processWallpaperFile, saveWallpaperConfig } from './wallpaper';

const prefix = 'data:image/jpeg;base64,';

function mockImageCanvas(encode: (width: number, quality: number) => string) {
  vi.stubGlobal('FileReader', class {
    result = 'data:image/png;base64,fixture';
    onload?: () => void;
    readAsDataURL() { this.onload?.(); }
  });
  vi.stubGlobal('Image', class {
    naturalWidth = 3200;
    naturalHeight = 2400;
    onload?: () => void;
    set src(_value: string) { this.onload?.(); }
  });
  vi.stubGlobal('document', {
    createElement: () => ({
      width: 0,
      height: 0,
      getContext: () => ({
        fillRect: vi.fn(),
        drawImage: vi.fn(),
        getImageData: () => ({ data: new Uint8ClampedArray([0, 0, 0, 255]) }),
      }),
      toDataURL(_type: string, quality: number) { return encode(this.width, quality); },
    }),
  });
}

describe('wallpaper storage budget', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('shrinks dimensions when quality adjustments alone exceed 420 KB', async () => {
    const encode = vi.fn((width: number) => prefix + 'a'.repeat(width > 1100 ? 600_000 : 400_000));
    mockImageCanvas(encode);
    const result = await processWallpaperFile(new File([], 'fixture.png'));
    expect(result.dataUrl.length).toBeLessThanOrEqual(MAX_WALLPAPER_DATA_URL_BYTES);
    expect(encode.mock.calls.map(([width]) => width)).toEqual([1440, 1440, 1440, 1440, 1080]);
  });

  it('rejects a canvas encoding failure instead of storing the original image', async () => {
    mockImageCanvas(() => 'data:,');
    await expect(processWallpaperFile(new File([], 'fixture.png'))).rejects.toThrow('420 KB');
  });

  it('reports storage quota failures to its caller', () => {
    vi.stubGlobal('localStorage', {
      setItem: () => { throw new DOMException('Storage full', 'QuotaExceededError'); },
    });
    expect(saveWallpaperConfig({ ...DEFAULT_WALLPAPER, dataUrl: prefix + 'fixture' })).toBe(false);
  });
});
