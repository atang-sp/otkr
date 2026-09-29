import sharp from 'sharp';
import fs from 'fs';
import path from 'path';

const generateIcon = async (size) => {
  const svg = `
    <svg width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg">
      <rect width="100%" height="100%" fill="#000000" />
      <text x="50%" y="50%" font-family="Arial" font-size="${size/4}px" fill="#ffffff" dominant-baseline="middle" text-anchor="middle">Otkr</text>
    </svg>
  `;
  
  const buffer = Buffer.from(svg);
  
  await sharp(buffer)
    .png()
    .toFile(path.join(process.cwd(), 'public', `icon-${size}x${size}.png`));
  
  console.log(`Generated icon-${size}x${size}.png`);
};

const run = async () => {
  await generateIcon(192);
  await generateIcon(512);
};

run().catch(console.error);
