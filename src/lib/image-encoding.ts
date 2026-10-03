import sharp from 'sharp';
const MAX_INPUT_PIXELS = 40_000_000;
function xml(value: string) { return value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[character]!)); }
export async function encodePostImage(buffer: Buffer, username?: string) {
  async function variant(maxWidth: number, quality: number) {
    // Resize and EXIF rotation must finish before sizing the overlay.
    const { data, info } = await sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS }).rotate()
      .resize({ width: maxWidth, withoutEnlargement: true }).toBuffer({ resolveWithObject: true });
    let pipeline = sharp(data);
    if (username) {
      const size = Math.min(info.width, info.height);
      const padding = Math.max(1, Math.min(20, Math.floor(size / 10)));
      const font = Math.max(1, Math.min(36, Math.floor(size * 0.035)));
      const watermark = `<svg width="${info.width}" height="${info.height}"><text x="${padding}" y="${info.height - padding}" font-family="sans-serif" font-weight="bold" font-size="${font}" fill="#fff" fill-opacity="0.65" stroke="#000" stroke-opacity="0.6" stroke-width="1">@${xml(username)}</text></svg>`;
      pipeline = pipeline.composite([{ input: Buffer.from(watermark) }]);
    }
    return { buffer: await pipeline.webp({ quality, effort: 4 }).toBuffer(), width: info.width, height: info.height };
  }
  const [high, low] = await Promise.all([variant(1920, 85), variant(800, 60)]);
  return { highResBuffer: high.buffer, lowResBuffer: low.buffer, width: high.width, height: high.height };
}
