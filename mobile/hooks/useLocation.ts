import { useCallback, useRef, useState } from 'react';
import * as Location from 'expo-location';
import { Platform } from 'react-native';

export interface Coords {
  latitude: number;
  longitude: number;
}

async function requestCurrentLocation(): Promise<Coords | null> {
  if (Platform.OS === 'web') {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return null;
    return new Promise(resolve => {
      navigator.geolocation.getCurrentPosition(
        ({ coords }) => resolve({ latitude: coords.latitude, longitude: coords.longitude }),
        () => resolve(null),
        { enableHighAccuracy: false, timeout: 10000 },
      );
    });
  }

  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== 'granted') return null;
  const { coords } = await Location.getCurrentPositionAsync({
    accuracy: Location.Accuracy.Balanced,
  });
  return { latitude: coords.latitude, longitude: coords.longitude };
}

export function useLocation() {
  const [denied, setDenied] = useState(false);
  const pending = useRef<Promise<Coords | null> | null>(null);

  const refresh = useCallback(() => {
    if (pending.current) return pending.current;

    pending.current = requestCurrentLocation()
      .catch(() => null)
      .then(coords => {
        setDenied(coords === null);
        return coords;
      })
      .finally(() => { pending.current = null; });

    return pending.current;
  }, []);

  return { denied, refresh };
}
