import { AppState, Platform } from 'react-native';

// Android's notification drawer can blur the activity without changing
// AppState. Expo Web also needs actual document focus before read writes.
export function observeForeground(onActive: () => void) {
  let focused = AppState.currentState === 'active';
  const visible = () => focused && AppState.currentState === 'active'
    && (Platform.OS !== 'web' || (typeof document !== 'undefined' && document.visibilityState === 'visible' && document.hasFocus()));
  const change = AppState.addEventListener('change', state => { focused = state === 'active'; if (visible()) onActive(); });
  const blur = Platform.OS === 'android' ? AppState.addEventListener('blur', () => { focused = false; }) : null;
  const focus = Platform.OS === 'android' ? AppState.addEventListener('focus', () => { focused = true; if (visible()) onActive(); }) : null;
  const webFocus = () => { if (visible()) onActive(); };
  if (Platform.OS === 'web') window.addEventListener('focus', webFocus);
  return { visible, remove: () => { change.remove(); blur?.remove(); focus?.remove(); if (Platform.OS === 'web') window.removeEventListener('focus', webFocus); } };
}
