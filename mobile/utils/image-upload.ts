import { Platform } from 'react-native';
import type { ImagePickerAsset } from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { BusinessError } from '@otkr/api';

/** Transport compression only; the server generates all canonical WebP variants. */
export async function appendPickedImage(form: FormData, field: 'image' | 'avatar', asset: ImagePickerAsset) {
  const maxInput = (field === 'avatar' ? 5 : 20) * 1024 * 1024;
  if (asset.fileSize && asset.fileSize > maxInput) throw new BusinessError('validation', `Image must be less than ${field === 'avatar' ? 5 : 20}MB.`);
  const context = ImageManipulator.manipulate(asset.uri);
  const dimension = field === 'avatar' ? 800 : 1920;
  if (Math.max(asset.width, asset.height) > dimension) context.resize(asset.width >= asset.height ? { width: dimension, height: null } : { height: dimension, width: null });
  const rendered = await context.renderAsync();
  try {
    for (const compress of [0.85, 0.7, 0.55]) {
      const image = await rendered.saveAsync({ format: SaveFormat.JPEG, compress, base64: true });
      if (!image.base64 || image.base64.length * 3 / 4 > 3_500_000) continue;
      if (Platform.OS === 'web') {
        form.append(field, await (await fetch(image.uri)).blob(), `${field}.jpg`);
      } else {
        // React Native multipart uses file URIs rather than browser File objects.
        form.append(field, { uri: image.uri, name: `${field}.jpg`, type: 'image/jpeg' } as unknown as Blob);
      }
      return;
    }
    throw new BusinessError('validation', 'Image is too large after compression. Please choose a smaller image.');
  } finally {
    rendered.release();
    context.release();
  }
}
