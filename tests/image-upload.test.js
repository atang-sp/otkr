import { expect, test } from 'bun:test';
import { uploadImageVariants } from '../src/lib/image-upload';
test('a delayed successful parallel upload cannot recreate an orphan after failure cleanup', async () => {
  const events = [], live = new Set();
  let second = false;
  const storage = { upload: async key => {
    if (!second) { second = true; events.push('first failed'); throw new Error('upload failed'); }
    await new Promise(resolve => setTimeout(resolve, 10)); live.add(key); events.push('late success'); return 'https://storage.example/'+key;
  }, deleteKeys: async keys => { events.push('cleanup'); keys.forEach(key => live.delete(key)); }, keyFromPublicUrl: () => null };
  await expect(uploadImageVariants(storage, 'owner', Buffer.from('high'), Buffer.from('low'))).rejects.toThrow('upload failed');
  expect(events).toEqual(['first failed','late success','cleanup']); expect(live.size).toBe(0);
});
test('cleanup failure is explicitly distinguishable from a cleaned upload failure', async () => {
  const storage = { upload: async () => { throw new Error('failed'); }, deleteKeys: async () => { throw new Error('cleanup failed'); }, keyFromPublicUrl: () => null };
  await expect(uploadImageVariants(storage, 'owner', Buffer.from('high'), Buffer.from('low'))).rejects.toThrow('cleanup could not finish');
});
