export interface ImageStorage {
  upload(key: string, body: Buffer): Promise<string>;
  deleteKeys(keys: string[]): Promise<void>;
  keyFromPublicUrl(url: string): string | null;
}
