export type GeolocationStatusKind =
  | "loading"
  | "permission-denied"
  | "position-unavailable"
  | "timeout"
  | "unsupported"
  | "ready";

export type GeolocationStatusMeta = {
  status: GeolocationStatusKind;
  title: string;
  description: string;
  retryable: boolean;
};

export type GeolocationStatusInput = {
  loading?: boolean;
  latitude?: number | null;
  longitude?: number | null;
  error?: {
    code?: number;
    message?: string;
    name?: string;
  } | null;
  supported?: boolean;
};

const STATUS_META: Record<
  GeolocationStatusKind,
  Pick<GeolocationStatusMeta, "title" | "description" | "retryable">
> = {
  loading: {
    title: "Acquiring your location",
    description:
      "Allow location access in Pi Browser so MitiMara can center the map and find nearby Trees.",
    retryable: false,
  },
  "permission-denied": {
    title: "Location access is blocked",
    description:
      "Allow location access for MitiMara in Pi Browser settings, then try again.",
    retryable: true,
  },
  "position-unavailable": {
    title: "Location is unavailable",
    description:
      "Turn on location services in Pi Browser and on your device, then try again.",
    retryable: true,
  },
  timeout: {
    title: "Location request timed out",
    description:
      "Move to an open area with a clearer signal in Pi Browser, then try again.",
    retryable: true,
  },
  unsupported: {
    title: "Location is not supported",
    description:
      "Open MitiMara in Pi Browser on a device with location services enabled.",
    retryable: false,
  },
  ready: {
    title: "Location ready",
    description:
      "Your location is ready to center the map and check nearby Trees.",
    retryable: false,
  },
};

function isFiniteCoordinate(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

export function getGeolocationStatus(
  input: GeolocationStatusInput,
): GeolocationStatusMeta {
  let status: GeolocationStatusKind;

  if (
    input.supported === false ||
    input.error?.name === "NotSupportedError" ||
    input.error?.code === 0
  ) {
    status = "unsupported";
  } else if (input.error) {
    switch (input.error.code) {
      case 1:
        status = "permission-denied";
        break;
      case 3:
        status = "timeout";
        break;
      case 2:
      default:
        status = "position-unavailable";
        break;
    }
  } else if (input.loading === true) {
    status = "loading";
  } else if (
    isFiniteCoordinate(input.latitude) &&
    isFiniteCoordinate(input.longitude)
  ) {
    status = "ready";
  } else {
    status = "loading";
  }

  return { status, ...STATUS_META[status] };
}
