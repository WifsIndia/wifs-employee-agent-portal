export interface Coords {
  latitude: number;
  longitude: number;
  accuracy: number;
}

export function distanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const R = 6371000;
  const toRad = (v: number) => (v * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.asin(Math.sqrt(a));
}

export function getCurrentPosition(maxAccuracy?: number): Promise<Coords> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      reject(new Error("GPS_UNAVAILABLE"));
      return;
    }
    let watch: number | undefined;
    let best: Coords | undefined;
    let settled = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (watch !== undefined) navigator.geolocation.clearWatch(watch);
      if (error) reject(error);
      else if (best) resolve(best);
      else reject(new Error("GPS_TIMEOUT"));
    };
    // An independent deadline also covers browsers that never invoke either callback.
    const timer = setTimeout(() => finish(), 20000);
    try {
      watch = navigator.geolocation.watchPosition(
      (pos) => {
        const coords = {
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
        };
        if (!Number.isFinite(coords.latitude) || !Number.isFinite(coords.longitude) ||
            !Number.isFinite(coords.accuracy) || coords.accuracy < 0) {
          finish(new Error("INVALID_LOCATION"));
          return;
        }
        if (!best || coords.accuracy < best.accuracy) best = coords;
        if (maxAccuracy === undefined || coords.accuracy <= maxAccuracy) finish();
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) finish(new Error("PERMISSION_DENIED"));
        else if (best) finish();
        else if (err.code === err.TIMEOUT) finish(new Error("GPS_TIMEOUT"));
        else finish(new Error("GPS_UNAVAILABLE"));
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
      );
      if (settled) navigator.geolocation.clearWatch(watch);
    } catch (error) {
      finish(error instanceof Error ? error : new Error("GPS_UNAVAILABLE"));
    }
  });
}

const MESSAGES: Record<string, string> = {
  PERMISSION_DENIED:
    "Location permission was denied. Please allow location access in your browser settings and try again.",
  GPS_UNAVAILABLE: "We could not read your location. Please switch on GPS and try again.",
  GPS_TIMEOUT: "Getting your location took too long. Please move to an open area and try again.",
  OUTSIDE_OFFICE:
    "You are outside the WiFS office attendance area. Please move inside the office location and try again.",
  NO_AUTHORIZED_LOCATION:
    "You have not been assigned an office location for attendance. Please ask your administrator.",
  OFFICE_NOT_CONFIGURED:
    "The office location has not been configured yet. Please ask your administrator to set it up.",
  POOR_ACCURACY:
    "Your location accuracy is too low right now. Please move near a window or outdoors and try again.",
  ALREADY_CHECKED_IN: "You have already checked in today.",
  ALREADY_CHECKED_OUT: "You have already checked out today.",
  NOT_CHECKED_IN: "You need to check in before checking out.",
  INACTIVE_EMPLOYEE: "Your account is inactive. Please contact HR.",
  LOCATION_REQUIRED: "Location is required to record attendance.",
  INVALID_LOCATION: "The location reading is invalid. Please enable GPS and try again.",
  REQUEST_TIMEOUT: "The attendance request took too long. Its result could not be confirmed. Check your connection; attendance will refresh before you try again.",
  NOT_AUTHENTICATED: "Your session has expired. Please sign in again.",
};

export function friendlyError(message: string): string {
  for (const [key, text] of Object.entries(MESSAGES)) {
    if (message.includes(key)) return text;
  }
  return "Something went wrong. Please check your connection and try again.";
}
