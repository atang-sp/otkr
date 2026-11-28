import { useCallback, useRef, useState } from 'react';
import * as Location from 'expo-location';
import { Platform } from 'react-native';

export interface Coords {
  latitude: number;
  longitude: number;
}

export type LocationStatus = 'idle' | 'granted' | 'denied' | 'unavailable';

export interface LocationResult {
  status: Exclude<LocationStatus, 'idle'>;
  coords: Coords | null;
}

async function requestCurrentLocation(): Promise<LocationResult> {
  if (Platform.OS === 'web') {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      return { status: 'unavailable', coords: null };
    }
    return new Promise(resolve => {
      navigator.geolocation.getCurrentPosition(
        ({ coords }) => resolve({
          status: 'granted',
          coords: { latitude: coords.latitude, longitude: coords.longitude },
        }),
        error => resolve({
          status: error.code === 1 ? 'denied' : 'unavailable',
          coords: null,
        }),
        { enableHighAccuracy: false, timeout: 10000 },
      );
    });
  }

  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== 'granted') return { status: 'denied', coords: null };
  try {
    const { coords } = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });
    return { status: 'granted', coords: { latitude: coords.latitude, longitude: coords.longitude } };
  } catch {
    return { status: 'unavailable', coords: null };
  }
}

export function useLocation() {
  const [status, setStatus] = useState<LocationStatus>('idle');
  const pending = useRef<Promise<LocationResult> | null>(null);

  const refresh = useCallback(() => {
    if (pending.current) return pending.current;

    pending.current = requestCurrentLocation()
      .catch((): LocationResult => ({ status: 'unavailable', coords: null }))
      .then(result => {
        setStatus(result.status);
        return result;
      })
      .finally(() => { pending.current = null; });

    return pending.current;
  }, []);

  return { status, denied: status === 'denied', refresh };
}
