import { describe, expect, it } from "vitest";

import { getGeolocationStatus } from "@/lib/location/status";

describe("getGeolocationStatus", () => {
  it("reports loading while the location request is in flight", () => {
    const result = getGeolocationStatus({
      loading: true,
      latitude: null,
      longitude: null,
      error: null,
    });

    expect(result.status).toBe("loading");
    expect(result.retryable).toBe(false);
    expect(result.title).toMatch(/location/i);
    expect(result.description).toMatch(/Pi Browser/);
  });

  it("reports ready when valid coordinates are available", () => {
    const result = getGeolocationStatus({
      loading: false,
      latitude: 6.5244,
      longitude: 3.3792,
      error: null,
    });

    expect(result.status).toBe("ready");
    expect(result.retryable).toBe(false);
    expect(result.title.length).toBeGreaterThan(0);
    expect(result.description.length).toBeGreaterThan(0);
  });

  it("treats zero coordinates as a valid ready position", () => {
    const result = getGeolocationStatus({
      loading: false,
      latitude: 0,
      longitude: 0,
      error: null,
    });

    expect(result.status).toBe("ready");
  });

  it("treats missing coordinates without an error as still loading", () => {
    const result = getGeolocationStatus({
      loading: false,
      latitude: null,
      longitude: null,
      error: null,
    });

    expect(result.status).toBe("loading");
  });

  it("classifies permission denied errors as retryable with Pi Browser guidance", () => {
    const result = getGeolocationStatus({
      loading: false,
      latitude: null,
      longitude: null,
      error: { code: 1, message: "User denied geolocation" },
    });

    expect(result.status).toBe("permission-denied");
    expect(result.retryable).toBe(true);
    expect(result.title).toMatch(/location/i);
    expect(result.description).toMatch(/Pi Browser/);
  });

  it("classifies position unavailable errors as retryable", () => {
    const result = getGeolocationStatus({
      loading: false,
      latitude: null,
      longitude: null,
      error: { code: 2, message: "Position unavailable" },
    });

    expect(result.status).toBe("position-unavailable");
    expect(result.retryable).toBe(true);
    expect(result.description).toMatch(/location services/i);
  });

  it("classifies timeout errors as retryable", () => {
    const result = getGeolocationStatus({
      loading: false,
      latitude: null,
      longitude: null,
      error: { code: 3, message: "Timeout" },
    });

    expect(result.status).toBe("timeout");
    expect(result.retryable).toBe(true);
    expect(result.description).toMatch(/try again/i);
  });

  it("classifies unknown error codes safely as position unavailable", () => {
    const result = getGeolocationStatus({
      loading: false,
      latitude: null,
      longitude: null,
      error: { code: 99, message: "Unknown" },
    });

    expect(result.status).toBe("position-unavailable");
    expect(result.retryable).toBe(true);
  });

  it("classifies unsupported environments explicitly", () => {
    const byFlag = getGeolocationStatus({ supported: false });
    const byErrorCode = getGeolocationStatus({
      loading: false,
      error: { code: 0, message: "Not supported" },
    });

    expect(byFlag.status).toBe("unsupported");
    expect(byFlag.retryable).toBe(false);
    expect(byFlag.description).toMatch(/Pi Browser/);
    expect(byErrorCode.status).toBe("unsupported");
  });

  it("prioritizes an error even if coordinates are still present", () => {
    const result = getGeolocationStatus({
      loading: false,
      latitude: 6.5244,
      longitude: 3.3792,
      error: { code: 1, message: "Denied" },
    });

    expect(result.status).toBe("permission-denied");
  });
});
