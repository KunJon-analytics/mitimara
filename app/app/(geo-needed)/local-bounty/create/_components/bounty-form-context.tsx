"use client";

import {
  createContext,
  Dispatch,
  ReactNode,
  SetStateAction,
  useContext,
  useMemo,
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
  } = useCurrentLocation();
  const { accessToken } = useCurrentSession();
  const hasLocation = latitude !== null && longitude !== null;

  const [formStep, setFormStep] = useState<FormStep>("location");
  const [formState, setFormState] = useState<CreateBountySchema>(() => ({
    ...getCreateDefaultValues(),
    centerLatitude: latitude ?? 0,
    centerLongitude: longitude ?? 0,
    accessToken,
  }));

  const effectiveFormState = useMemo(() => {
    const nextLatitude = latitude !== null ? latitude : formState.centerLatitude;
    const nextLongitude =
      longitude !== null ? longitude : formState.centerLongitude;

    if (
      nextLatitude === formState.centerLatitude &&
      nextLongitude === formState.centerLongitude &&
      accessToken === formState.accessToken
    ) {
      return formState;
    }

    return {
      ...formState,
      centerLatitude: nextLatitude,
      centerLongitude: nextLongitude,
      accessToken,
    };
  }, [formState, latitude, longitude, accessToken]);

  const value = useMemo(
    () => ({
      formState: effectiveFormState,
      setFormState,
      formStep,
      setFormStep,
      hasLocation,
    }),
    [effectiveFormState, formStep, hasLocation],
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
