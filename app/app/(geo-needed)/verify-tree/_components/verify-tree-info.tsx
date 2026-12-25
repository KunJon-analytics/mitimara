import { CircleHelp } from "lucide-react";

import ContentContainer from "@/components/content/content-container";
import { Button } from "@/components/ui/button";
import {
  Credenza,
  CredenzaBody,
  CredenzaContent,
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
      <CredenzaContent>
        <CredenzaHeader>
          <CredenzaTitle>
            {siteConfig.name} Tree Verification Guide
          </CredenzaTitle>
        </CredenzaHeader>
        <CredenzaBody>
          <ContentContainer>
            <Summary />
          </ContentContainer>
        </CredenzaBody>
      </CredenzaContent>
    </Credenza>
  );
};

export default VerifyTreeInfo;
