import { Platform } from 'react-native';
import type { ImagePickerAsset } from 'expo-image-picker';
import { ImageManipulator, ImageRef, SaveFormat } from 'expo-image-manipulator';
import { BusinessError } from '@otkr/api';
import { createNativeImagePart } from './multipart-image';

const MAX_PROCESSED_BYTES = 3_500_000;
const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

function resizeOptionForDimensions(width: number, height: number, dimension: number) {
  if (!(width > 0 && height > 0) || Math.max(width, height) <= dimension) return null;
  return width >= height ? { width: dimension } : { height: dimension };
}

async function readNativeByteLength(uri: string): Promise<number | null> {
  try {
    const response = await fetch(uri);
    const headerLength = Number(response.headers.get('content-length'));
    if (Number.isFinite(headerLength) && headerLength > 0) return headerLength;
    const buffer = await response.arrayBuffer();
    return buffer.byteLength;
  } catch {
    return null;
  }
}

function resolveDirectImagePart(asset: ImagePickerAsset, field: 'image' | 'avatar') {
  const mime = asset.mimeType?.toLowerCase() ?? (
    /\.png(?:$|\?)/i.test(asset.uri)
      ? 'image/png'
      : /\.webp(?:$|\?)/i.test(asset.uri)
        ? 'image/webp'
        : 'image/jpeg'
  );
  const ext = MIME_TO_EXT[mime];
  if (!ext) return null;
  return {
    uri: asset.uri,
    name: `${field}.${ext}`,
    type: mime === 'image/jpg' ? 'image/jpeg' : mime,
  };
}

/** Transport compression only; the server generates all canonical WebP variants. */
export async function appendPickedImage(form: FormData, field: 'image' | 'avatar', asset: ImagePickerAsset) {
  const maxInput = (field === 'avatar' ? 5 : 20) * 1024 * 1024;
  if (asset.fileSize && asset.fileSize > maxInput) {
    throw new BusinessError('validation', `Image must be less than ${field === 'avatar' ? 5 : 20}MB.`);
  }
  const dimension = field === 'avatar' ? 800 : 1920;

  let context = ImageManipulator.manipulate(asset.uri);
  let rendered: ImageRef | null = null;
  try {
    const knownResize = resizeOptionForDimensions(asset.width, asset.height, dimension);
    if (knownResize) context.resize(knownResize);
    rendered = await context.renderAsync();

    // Re-scale when the asset picker omitted intrinsic pixel dimensions.
    if (!knownResize) {
      const actualResize = resizeOptionForDimensions(rendered.width, rendered.height, dimension);
      if (actualResize) {
        rendered.release();
        rendered = null;
        context.release();
        context = ImageManipulator.manipulate(asset.uri);
        context.resize(actualResize);
        rendered = await context.renderAsync();
      }
    }

    for (const compress of [0.85, 0.7, 0.55]) {
      const image = await rendered.saveAsync({ format: SaveFormat.JPEG, compress });
      if (Platform.OS === 'web') {
        const blob = await (await fetch(image.uri)).blob();
        if (blob.size <= 0 || blob.size > MAX_PROCESSED_BYTES) continue;
        form.append(field, blob, `${field}.jpg`);
        return;
      }

      const byteLength = await readNativeByteLength(image.uri);
      if (byteLength !== null && (byteLength <= 0 || byteLength > MAX_PROCESSED_BYTES)) continue;
      form.append(field, createNativeImagePart({ uri: image.uri }, field, false) as unknown as Blob);
      return;
    }
    throw new BusinessError('validation', 'Image is too large after compression. Please choose a smaller image.');
  } catch (error) {
    if (error instanceof BusinessError) throw error;

    // Fallback to the picked local image on native only if it already satisfies format and size limits.
    if (Platform.OS !== 'web') {
      const directPart = resolveDirectImagePart(asset, field);
      const byteLength = asset.fileSize && asset.fileSize > 0
        ? asset.fileSize
        : await readNativeByteLength(asset.uri);
      if (directPart && byteLength && byteLength > 0 && byteLength <= MAX_PROCESSED_BYTES) {
        form.append(field, directPart as unknown as Blob);
        return;
      }
    }
    throw new BusinessError('validation', 'Could not read the selected image.');
  } finally {
    rendered?.release();
    context.release();
  }
}
