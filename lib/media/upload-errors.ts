export function formatGeolocationError(error: unknown): string {
  const rawCode =
    typeof error === "object" && error !== null && "code" in error
      ? (error as { code?: unknown }).code
      : undefined;
  const code =
    typeof rawCode === "number"
      ? rawCode
      : typeof rawCode === "string" && rawCode.trim().length > 0
        ? Number(rawCode)
        : Number.NaN;

  if (code === 1) {
    return "Location permission was denied. Allow location access for this site in your browser settings, then try again.";
  }
  if (code === 2) {
    return "Your location is currently unavailable. Turn on GPS or location services and move to an open area, then try again.";
  }
  if (code === 3) {
    return "Location lookup timed out. Check your GPS signal and connection, then try again.";
  }
  return "Could not determine your location. Enable location access and GPS, then try again.";
}

export function formatSignUploadError(
  status: number,
  serverError?: string | null,
): string {
  switch (status) {
    case 401:
      return "Your session expired. Refresh the page and sign in again before uploading.";
    case 403:
      return "You do not have permission to upload this photo. Check that you are signed in as the right account.";
    case 409:
      return "This upload conflicts with an existing submission. Refresh the page and try again.";
    case 429:
      return "Too many upload attempts. Wait a minute, then try again.";
    case 503:
      return "Photo upload is temporarily unavailable. Wait a moment, then try again.";
    default: {
      const detail = serverError?.trim();
      return detail
        ? `${detail} Check your connection, then try again.`
        : "Could not start the photo upload. Check your connection, then try again.";
    }
  }
}

export function formatCaptureServerError(input: {
  failure?: string | null;
  message?: string | null;
}): string {
  switch (input.failure) {
    case "stale_photo":
      return "This photo is older than the allowed capture window. Take a fresh photo now and submit it.";
    case "capture_timestamp_invalid":
      return "This photo's capture time is invalid or in the future. Check your device date and time, then retake the photo.";
    case "exif_location_mismatch":
      return "This photo's GPS location does not match the tree. Capture a new photo at the tree with location services on.";
    case "duplicate_evidence":
      return "This photo matches evidence already submitted. Capture a new photo from a different angle.";
    case "outside_physical_radius":
      return "You are too far from the tree. Move within 50 m (up to 100 m with lower GPS accuracy) and capture a new photo on site.";
    case "verifier_photo_not_distinct":
      return "This photo is too similar to the planter's evidence. Capture a different view of the tree.";
    default: {
      const detail = input.message?.trim();
      return detail
        ? `${detail} Retake the photo and try again.`
        : "Photo could not be submitted. Retake the photo on site and try again.";
    }
  }
}
