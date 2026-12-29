import { CircleHelp } from "lucide-react";

import GuideProse from "@/components/app/guide-prose";
import { Button } from "@/components/ui/button";
import {
  Credenza,
  CredenzaBody,
  CredenzaClose,
  CredenzaContent,
  CredenzaDescription,
  CredenzaFooter,
  CredenzaHeader,
  CredenzaTitle,
  CredenzaTrigger,
} from "@/components/ui/credenza";
import { siteConfig } from "@/config/site";
import Summary from "@/content/blog/snippets/verification-summary.mdx";

const VerifyTreeInfo = () => {
  return (
    <Credenza>
      <CredenzaTrigger asChild>
        <Button type="button" variant="outline" size="sm">
          <CircleHelp className="h-4 w-4" aria-hidden="true" />
          Verification Guide
        </Button>
      </CredenzaTrigger>
      <CredenzaContent className="sm:max-w-2xl">
        <CredenzaHeader>
          <CredenzaTitle>
            {siteConfig.name} Tree Verification Guide
          </CredenzaTitle>
          <CredenzaDescription>
            Step-by-step nearby check rules, photo requirements, and rewards.
          </CredenzaDescription>
        </CredenzaHeader>
        <CredenzaBody>
          <GuideProse>
            <Summary />
          </GuideProse>
        </CredenzaBody>
        <CredenzaFooter>
          <CredenzaClose asChild>
            <Button
              type="button"
              variant="outline"
              className="min-h-11 w-full sm:w-auto"
            >
              Close
            </Button>
          </CredenzaClose>
        </CredenzaFooter>
      </CredenzaContent>
    </Credenza>
  );
};

export default VerifyTreeInfo;
