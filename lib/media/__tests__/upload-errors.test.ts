import { describe, expect, it } from "vitest";

import {
  formatCaptureServerError,
  formatGeolocationError,
  formatSignUploadError,
} from "@/lib/media/upload-errors";

describe("formatGeolocationError", () => {
  it("maps PERMISSION_DENIED (1) to browser settings guidance", () => {
    expect(formatGeolocationError({ code: 1 })).toBe(
      "Location permission was denied. Allow location access for this site in your browser settings, then try again.",
    );
  });

  it("maps POSITION_UNAVAILABLE (2) to GPS and open-sky guidance", () => {
    expect(formatGeolocationError({ code: 2 })).toBe(
      "Your location is currently unavailable. Turn on GPS or location services and move to an open area, then try again.",
    );
  });

  it("maps TIMEOUT (3) to signal and connection guidance", () => {
    expect(formatGeolocationError({ code: 3 })).toBe(
      "Location lookup timed out. Check your GPS signal and connection, then try again.",
    );
  });

  it("supports numeric string codes and falls back cleanly for unknown errors", () => {
    expect(formatGeolocationError({ code: "2" })).toContain(
      "location is currently unavailable",
    );
    expect(formatGeolocationError(undefined)).toBe(
      "Could not determine your location. Enable location access and GPS, then try again.",
    );
    expect(formatGeolocationError(new Error("unknown"))).toBe(
      "Could not determine your location. Enable location access and GPS, then try again.",
    );
    expect(formatGeolocationError({ code: 99 })).toBe(
      "Could not determine your location. Enable location access and GPS, then try again.",
    );
  });
});

describe("formatSignUploadError", () => {
  it("maps auth and rate-limit statuses to actionable recovery steps", () => {
    expect(formatSignUploadError(401)).toBe(
      "Your session expired. Refresh the page and sign in again before uploading.",
    );
    expect(formatSignUploadError(403)).toBe(
      "You do not have permission to upload this photo. Check that you are signed in as the right account.",
    );
    expect(formatSignUploadError(409)).toBe(
      "This upload conflicts with an existing submission. Refresh the page and try again.",
    );
    expect(formatSignUploadError(429)).toBe(
      "Too many upload attempts. Wait a minute, then try again.",
    );
    expect(formatSignUploadError(503)).toBe(
      "Photo upload is temporarily unavailable. Wait a moment, then try again.",
    );
  });

  it("falls back to server detail or generic connection guidance", () => {
    expect(formatSignUploadError(400, "  Invalid upload parameters  ")).toBe(
      "Invalid upload parameters Check your connection, then try again.",
    );
    expect(formatSignUploadError(500, "   ")).toBe(
      "Could not start the photo upload. Check your connection, then try again.",
    );
    expect(formatSignUploadError(500, null)).toBe(
      "Could not start the photo upload. Check your connection, then try again.",
    );
  });
});

describe("formatCaptureServerError", () => {
  it("maps every known capture failure code to a clear next step", () => {
    expect(formatCaptureServerError({ failure: "stale_photo" })).toBe(
      "This photo is older than the allowed capture window. Take a fresh photo now and submit it.",
    );
    expect(
      formatCaptureServerError({ failure: "capture_timestamp_invalid" }),
    ).toBe(
      "This photo's capture time is invalid or in the future. Check your device date and time, then retake the photo.",
    );
    expect(formatCaptureServerError({ failure: "exif_location_mismatch" })).toBe(
      "This photo's GPS location does not match the tree. Capture a new photo at the tree with location services on.",
    );
    expect(formatCaptureServerError({ failure: "duplicate_evidence" })).toBe(
      "This photo matches evidence already submitted. Capture a new photo from a different angle.",
    );
    expect(
      formatCaptureServerError({ failure: "outside_physical_radius" }),
    ).toBe(
      "You are too far from the tree. Move within 50 m (up to 100 m with lower GPS accuracy) and capture a new photo on site.",
    );
    expect(
      formatCaptureServerError({ failure: "verifier_photo_not_distinct" }),
    ).toBe(
      "This photo is too similar to the planter's evidence. Capture a different view of the tree.",
    );
  });

  it("falls back to the server message with retry guidance or a generic prompt", () => {
    expect(
      formatCaptureServerError({
        failure: "invalid_media",
        message: "  Photo was uploaded to an unexpected folder  ",
      }),
    ).toBe(
      "Photo was uploaded to an unexpected folder Retake the photo and try again.",
    );
    expect(
      formatCaptureServerError({ failure: null, message: "   " }),
    ).toBe(
      "Photo could not be submitted. Retake the photo on site and try again.",
    );
    expect(formatCaptureServerError({})).toBe(
      "Photo could not be submitted. Retake the photo on site and try again.",
    );
  });
});
