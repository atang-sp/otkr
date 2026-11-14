import { useState, useCallback, useRef } from 'react';
import * as Location from 'expo-location';
import { Platform } from 'react-native';

export interface Coords {
  latitude: number;
  longitude: number;
}

export interface UseLocationResult {
  coords: Coords | null;
  loading: boolean;
  denied: boolean;
  refresh: () => Promise<Coords | null>;
}

/**
 * Request foreground location permission and return the device's current
 * coordinates. Returns null (and sets `denied`) when the user declines.
 *
 * The hook fetches location once on first call to `refresh()`. Subsequent
 * calls re-fetch. On web this is a no-op that always returns null.
 */
export function useLocation(): UseLocationResult {
  const [coords, setCoords] = useState<Coords | null>(null);
  const [loading, setLoading] = useState(false);
  const [denied, setDenied] = useState(false);
  const fetching = useRef(false);

  const refresh = useCallback(async (): Promise<Coords | null> => {
    if (Platform.OS === 'web') return null;
    if (fetching.current) return coords;
    fetching.current = true;
    setLoading(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setDenied(true);
        setCoords(null);
        return null;
      }
      setDenied(false);
      const loc = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      const result: Coords = {
        latitude: loc.coords.latitude,
        longitude: loc.coords.longitude,
      };
      setCoords(result);
      return result;
    } catch {
      return coords;
    } finally {
      setLoading(false);
      fetching.current = false;
    }
  }, [coords]);

  return { coords, loading, denied, refresh };
}
