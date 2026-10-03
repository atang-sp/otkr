import type { ImageStorage } from './storage/types';
/** Wait for every write before cleanup, including a success after a failure. */
export async function uploadImageVariants(storage: ImageStorage, userId: string, high: Buffer, low: Buffer) {
  const keys = [`${userId}/posts/${crypto.randomUUID()}-hd.webp`, `${userId}/posts/${crypto.randomUUID()}-sd.webp`];
  const writes = await Promise.allSettled([storage.upload(keys[0], high), storage.upload(keys[1], low)]);
  const failure = writes.find(result => result.status === 'rejected');
  if (failure?.status === 'rejected') {
    try { await storage.deleteKeys(keys); }
    catch { throw new Error('Upload failed. Temporary image cleanup could not finish.'); }
    throw failure.reason;
  }
  return { originalUrl: (writes[0] as PromiseFulfilledResult<string>).value, compressedUrl: (writes[1] as PromiseFulfilledResult<string>).value };
}
