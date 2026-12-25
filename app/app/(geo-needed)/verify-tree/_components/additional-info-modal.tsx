"use client";

import { Info } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Credenza,
  CredenzaContent,
  CredenzaDescription,
  CredenzaHeader,
  CredenzaTitle,
  CredenzaTrigger,
} from "@/components/ui/credenza";
import type { NearbyTreeReturnType } from "@/lib/validations/tree";

type AdditionalInfoModalProps = {
  nearbyTree: NearbyTreeReturnType;
};

export function AdditionalInfoModal({ nearbyTree }: AdditionalInfoModalProps) {
  if (!nearbyTree) {
    return null;
  }

  return (
    <Credenza>
      <CredenzaTrigger asChild>
        <Button type="button" variant="outline" size="sm">
          <Info className="h-4 w-4" aria-hidden="true" />
          Additional Notes
        </Button>
      </CredenzaTrigger>
      <CredenzaContent className="p-4">
        <CredenzaHeader>
          <CredenzaTitle>Additional Notes</CredenzaTitle>
          <CredenzaDescription>
            {nearbyTree.additionalInfo?.trim()
              ? nearbyTree.additionalInfo
              : "No additional notes provided by the planter."}
          </CredenzaDescription>
        </CredenzaHeader>
      </CredenzaContent>
    </Credenza>
  );
}
