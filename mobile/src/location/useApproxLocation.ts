import * as Location from 'expo-location';
import { useCallback, useEffect, useState } from 'react';
import { Linking } from 'react-native';

export type ApproxCoords = { lat: number; lng: number };

/** 'unknown' until checked; 'ask' = we may ask; 'denied' = only Settings can turn it on. */
export type LocationStatus = 'unknown' | 'ask' | 'granted' | 'denied';

/** About 1 km: enough to sort gyms by distance, without pinpointing anyone. */
const round = (n: number) => Math.round(n * 100) / 100;

async function readPosition(): Promise<ApproxCoords | null> {
  const last = await Location.getLastKnownPositionAsync({ maxAge: 30 * 60_000 }).catch(() => null);
  const pos = last ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(() => null));
  return pos ? { lat: round(pos.coords.latitude), lng: round(pos.coords.longitude) } : null;
}

/**
 * Where the person roughly is (rounded to ~1 km), for "gyms near you". Reads it only
 * if location is already allowed; request() asks for it (or opens Settings when the
 * person said no for good). Nothing is kept: it's sent with the gym list request only.
 */
export function useApproxLocation() {
  const [status, setStatus] = useState<LocationStatus>('unknown');
  const [coords, setCoords] = useState<ApproxCoords | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const perm = await Location.getForegroundPermissionsAsync();
        if (!alive) return;
        if (perm.granted) {
          setStatus('granted');
          const c = await readPosition();
          if (alive) setCoords(c);
        } else {
          setStatus(perm.canAskAgain ? 'ask' : 'denied');
        }
      } catch {
        if (alive) setStatus('denied');
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const request = useCallback(async () => {
    if (status === 'denied') {
      Linking.openSettings().catch(() => undefined);
      return;
    }
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) {
        setStatus(perm.canAskAgain ? 'ask' : 'denied');
        return;
      }
      setStatus('granted');
      setCoords(await readPosition());
    } catch {
      setStatus('denied');
    }
  }, [status]);

  return { status, coords, request };
}

/** The phone's precise position right now (for staff placing their gym), or null. */
export async function currentPrecisePosition(): Promise<ApproxCoords | null> {
  const perm = await Location.requestForegroundPermissionsAsync();
  if (!perm.granted) return null;
  const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
  return { lat: pos.coords.latitude, lng: pos.coords.longitude };
}

/** Coordinates for a street address, using the phone's geocoder (null if not found). */
export async function geocodeAddress(address: string): Promise<ApproxCoords | null> {
  try {
    const [hit] = await Location.geocodeAsync(address);
    return hit ? { lat: hit.latitude, lng: hit.longitude } : null;
  } catch {
    // Not available (web) or no match.
    return null;
  }
}
