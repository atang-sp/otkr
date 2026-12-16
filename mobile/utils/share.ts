import { Platform, Share } from 'react-native';
import * as Clipboard from 'expo-clipboard';

export type ShareOutcome = 'shared' | 'copied' | 'cancelled' | 'failed';

export async function copyShareLink(link: string): Promise<boolean> {
  try {
    await Clipboard.setStringAsync(link);
    return true;
  } catch {
    return false;
  }
}

export async function shareContent(options: { title: string; message: string; url?: string }): Promise<ShareOutcome> {
  if (Platform.OS === 'web') {
    const navigator = (globalThis as {
      navigator?: { share?: (data: { title?: string; text?: string; url?: string }) => Promise<void> };
    }).navigator;
    if (typeof navigator?.share === 'function') {
      try {
        await navigator.share({ title: options.title, text: options.message, url: options.url });
        return 'shared';
      } catch (error) {
        if ((error as { name?: string } | null)?.name === 'AbortError') return 'cancelled';
      }
    }
    return (await copyShareLink(options.message)) ? 'copied' : 'failed';
  }
  try {
    const result = await Share.share({ title: options.title, message: options.message });
    return result?.action === Share.dismissedAction ? 'cancelled' : 'shared';
  } catch {
    return (await copyShareLink(options.message)) ? 'copied' : 'failed';
  }
}
