import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  makeDraft,
  parseDraftList,
  removeDraft,
  upsertDraft,
  type DraftInput,
  type PostDraft,
} from './draft-model';

const queues = new Map<string, Promise<unknown>>();

export function draftsStorageKey(userId: string) {
  return `otkr.drafts.v1:${userId}`;
}

function enqueue<T>(userId: string, task: () => Promise<T>): Promise<T> {
  const previous = queues.get(userId) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(task);
  queues.set(userId, next.catch(() => undefined));
  return next;
}

export async function loadDrafts(userId: string): Promise<PostDraft[]> {
  if (!userId) return [];
  try {
    return parseDraftList(await AsyncStorage.getItem(draftsStorageKey(userId)));
  } catch {
    return [];
  }
}

async function writeDrafts(userId: string, drafts: PostDraft[]): Promise<void> {
  await AsyncStorage.setItem(draftsStorageKey(userId), JSON.stringify(drafts));
}

export function saveDraft(
  userId: string,
  input: DraftInput,
  existing?: Pick<PostDraft, 'id' | 'createdAt'> | null,
): Promise<PostDraft> {
  return enqueue(userId, async () => {
    const drafts = await loadDrafts(userId);
    const draft = makeDraft(input, existing);
    await writeDrafts(userId, upsertDraft(drafts, draft));
    return draft;
  });
}

export function deleteDraftById(userId: string, id: string): Promise<PostDraft[]> {
  return enqueue(userId, async () => {
    const drafts = await loadDrafts(userId);
    const next = removeDraft(drafts, id);
    await writeDrafts(userId, next);
    return next;
  });
}
