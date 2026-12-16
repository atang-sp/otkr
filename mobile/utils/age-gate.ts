import AsyncStorage from '@react-native-async-storage/async-storage';

export const AGE_GATE_STORAGE_KEY = 'otkr.ageGate.v1';
export const AGE_GATE_CONFIRMED = 'confirmed';

export async function hasConfirmedAge(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(AGE_GATE_STORAGE_KEY)) === AGE_GATE_CONFIRMED;
  } catch {
    return false;
  }
}

export async function confirmAge(): Promise<void> {
  await AsyncStorage.setItem(AGE_GATE_STORAGE_KEY, AGE_GATE_CONFIRMED);
}
