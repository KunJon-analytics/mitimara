"use client";

import {
  createContext,
  Dispatch,
  ReactNode,
  SetStateAction,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import useCurrentLocation from "@/components/providers/location-provider";
import useCurrentSession from "@/components/providers/session-provider";
import {
  CreateBountySchema,
  FormStep,
  getCreateDefaultValues,
} from "@/lib/validations/local-bounty/create";

type BountyFormContextType = {
  formState: CreateBountySchema;
  setFormState: Dispatch<SetStateAction<CreateBountySchema>>;
  formStep: FormStep;
  setFormStep: Dispatch<SetStateAction<FormStep>>;
  hasLocation: boolean;
  refreshCenterFromGps: () => void;
  isRefining: boolean;
};

type BountyFormProviderProps = {
  children: ReactNode;
};

export const BountyFormContext = createContext<BountyFormContextType | null>(
  null,
);

export function BountyFormProvider({ children }: BountyFormProviderProps) {
  const {
    state: { latitude, longitude },
    isRefining,
    requestCurrentLocation,
  } = useCurrentLocation();
  const { accessToken } = useCurrentSession();
  const hasLocation = latitude !== null && longitude !== null;

  const [formStep, setFormStep] = useState<FormStep>("location");
  const [formState, setFormState] = useState<CreateBountySchema>(() => ({
    ...getCreateDefaultValues(),
    centerLatitude: 0,
    centerLongitude: 0,
    accessToken,
    sweepEmptyTranchesToGlobal: false,
  }));

  const hasLatchedRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (hasLatchedRef.current) return;
    if (latitude === null || longitude === null) return;

    hasLatchedRef.current = true;
    const initialLatitude = latitude;
    const initialLongitude = longitude;
    queueMicrotask(() => {
      if (!mountedRef.current) return;
      setFormState((previous) => ({
        ...previous,
        centerLatitude: initialLatitude,
        centerLongitude: initialLongitude,
      }));
    });
  }, [latitude, longitude]);

  const refreshCenterFromGps = useCallback(() => {
    void requestCurrentLocation("precise")
      .then((coords) => {
        if (!mountedRef.current) return;
        hasLatchedRef.current = true;
        setFormState((previous) => ({
          ...previous,
          centerLatitude: coords.latitude,
          centerLongitude: coords.longitude,
        }));
      })
      .catch(() => {
        // Keep the previously latched center when GPS refresh fails.
      });
  }, [requestCurrentLocation]);

  const effectiveFormState = useMemo(() => {
    if (accessToken === formState.accessToken) {
      return formState;
    }

    return {
      ...formState,
      accessToken,
    };
  }, [formState, accessToken]);

  const value = useMemo(
    () => ({
      formState: effectiveFormState,
      setFormState,
      formStep,
      setFormStep,
      hasLocation,
      refreshCenterFromGps,
      isRefining,
    }),
    [
      effectiveFormState,
      formStep,
      hasLocation,
      refreshCenterFromGps,
      isRefining,
    ],
  );

  return (
    <BountyFormContext.Provider value={value}>
      {children}
    </BountyFormContext.Provider>
  );
}

const useBountyForm = () => {
  const bountyFormContext = useContext(BountyFormContext);

  if (!bountyFormContext) {
    throw new Error(
      "useClient has to be used within <BountyFormContext.Provider>",
    );
  }

  return bountyFormContext;
};

export default useBountyForm;
