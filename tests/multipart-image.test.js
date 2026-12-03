import { expect, test } from 'bun:test';
import { base64ToUint8Array, createNativeImagePart, createXhrFetcher, isExpoFetch } from '../mobile/utils/multipart-image';
import { validateImage } from '../packages/api/rules';
import { convertFormDataAsync } from '../node_modules/expo/src/winter/fetch/convertFormData';

test('base64ToUint8Array decodes binary payloads accurately without Buffer', () => {
  const samples = [
    Buffer.alloc(0),
    Buffer.from([0xff]),
    Buffer.from([0xff, 0xd8]),
    Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]),
    Buffer.from('OTKr JPEG binary payload 1234567890!@#'),
  ];
  for (const sample of samples) {
    const decoded = base64ToUint8Array(sample.toString('base64'));
    expect(Buffer.from(decoded)).toEqual(sample);
  }
  expect(() => base64ToUint8Array('abc')).toThrow('Invalid base64');
});

test('isExpoFetch detects Expo WinterCG builtin fetch vs RN fetch', () => {
  const expoFetch = Object.assign(() => {}, { [Symbol.for('expo.builtin')]: true });
  const rnFetch = () => {};
  expect(isExpoFetch(expoFetch)).toBe(true);
  expect(isExpoFetch(rnFetch)).toBe(false);
  expect(isExpoFetch(undefined)).toBe(false);
});

test('createNativeImagePart builds expo/fetch-compatible multipart body accepted by Next.js formData', async () => {
  const payload = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
  const part = createNativeImagePart(
    { uri: 'file:///cache/compressed.jpg', base64: payload.toString('base64') },
    'image',
    true,
  );
  // Simulate Expo WinterCG FormData (which preserves non-Blob objects with .bytes(), unlike DOM FormData).
  const expoForm = {
    _entries: [['caption', 'hello'], ['image', part]],
    entries() { return this._entries.values(); },
  };

  const { body, boundary } = await convertFormDataAsync(expoForm);
  const parsed = await new Response(body, {
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
  }).formData();

  expect(parsed.get('caption')).toBe('hello');
  const file = parsed.get('image');
  expect(file).toBeInstanceOf(File);
  expect(file.name).toBe('image.jpg');
  expect(file.type).toBe('image/jpeg');
  expect(file.size).toBe(payload.length);
  expect(Buffer.from(await file.arrayBuffer())).toEqual(payload);
  expect(() => validateImage(file, 'post')).not.toThrow();
});

test('createNativeImagePart defaults to RN streaming file URI part for FormData', () => {
  const part = createNativeImagePart(
    { uri: 'file:///cache/avatar.jpg', base64: 'AQID' },
    'avatar',
  );
  expect(part).toEqual({
    uri: 'file:///cache/avatar.jpg',
    name: 'avatar.jpg',
    type: 'image/jpeg',
  });
});

test('createXhrFetcher sends headers without overriding multipart Content-Type and supports AbortSignal', async () => {
  const sentRequests = [];
  class MockXhr {
    open(method, url) {
      this.method = method;
      this.url = url;
      this.headers = {};
    }
    setRequestHeader(key, value) {
      this.headers[key] = value;
    }
    send(body) {
      this.body = body;
      sentRequests.push(this);
      this.status = 200;
      this.responseText = JSON.stringify({ data: { ok: true } });
      this.onload?.();
    }
    abort() {
      this.aborted = true;
      this.onabort?.();
    }
  }

  const xhrFetch = createXhrFetcher(MockXhr);
  const body = new FormData();
  body.append('caption', 'test');
  const res = await xhrFetch('https://app.example/api/posts/media', {
    method: 'POST',
    headers: { Authorization: 'Bearer token-123', 'Content-Type': 'should-be-skipped' },
    body,
  });

  expect(res.ok).toBe(true);
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ data: { ok: true } });
  expect(sentRequests[0].method).toBe('POST');
  expect(sentRequests[0].headers).toEqual({ Authorization: 'Bearer token-123' });

  const abortedController = new AbortController();
  abortedController.abort();
  await expect(xhrFetch('https://app.example/api/posts/media', { signal: abortedController.signal })).rejects.toThrow('Aborted');
});
