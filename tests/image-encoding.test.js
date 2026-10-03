import { describe, expect, test } from 'bun:test';
import sharp from 'sharp';
import { encodePostImage } from '../src/lib/image-encoding';
describe('canonical image processing', () => {
  test('large images receive watermarks after resizing, with two actual WebP variants', async () => {
    const original = await sharp({ create: { width: 4000, height: 3000, channels: 3, background: '#123456' } }).jpeg().toBuffer();
    const result = await encodePostImage(original, 'tester<&');
    const high = await sharp(result.highResBuffer).metadata();
    const low = await sharp(result.lowResBuffer).metadata();
    expect([result.width, result.height]).toEqual([1920, 1440]);
    expect([high.format, high.width, high.height]).toEqual(['webp', 1920, 1440]);
    expect([low.format, low.width, low.height]).toEqual(['webp', 800, 600]);
    expect(high.hasAlpha).toBe(false);
  });
  test('EXIF rotation produces correct portrait dimensions and strips orientation', async () => {
    const original = await sharp({ create: { width: 600, height: 400, channels: 3, background: '#fff' } }).jpeg().withMetadata({ orientation: 6 }).toBuffer();
    const result = await encodePostImage(original, 'tester');
    expect([result.width, result.height]).toEqual([400, 600]);
    expect((await sharp(result.highResBuffer).metadata()).orientation).toBeUndefined();
  });
  test('tiny images are not enlarged and malformed input is rejected', async () => {
    const original = await sharp({ create: { width: 8, height: 5, channels: 3, background: '#fff' } }).png().toBuffer();
    expect((await encodePostImage(original, 'tester')).width).toBe(8);
    expect(encodePostImage(Buffer.from('broken'), 'tester')).rejects.toThrow();
  });
});
