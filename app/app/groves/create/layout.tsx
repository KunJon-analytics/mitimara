import type { ReactNode } from "react";

import { LocationProvider } from "@/components/providers/location-provider";

export default function CreateGroveLayout({ children }: { children: ReactNode }) {
  return <LocationProvider>{children}</LocationProvider>;
}
