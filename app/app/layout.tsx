import type { Metadata } from "next";
import React from "react";

import AppLayoutContainer from "./_components/app-layout-container";

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  },
};

const AppLayout = ({ children }: { children: React.ReactNode }) => {
  return <AppLayoutContainer>{children}</AppLayoutContainer>;
};

export default AppLayout;
