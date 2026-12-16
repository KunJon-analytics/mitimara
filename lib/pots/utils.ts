import * as $Enums from "@/generated/prisma/enums";

export const getTGPaymentType = (type: $Enums.PiTransactionType) => {
  switch (type) {
    case "DONATE":
      return "Donation";

    case "SUBSCRIBE":
      return "Subscription";

    case "LOCAL_BOUNTY":
      return "Local Bounty Hunt Deposit";

    case "CLAIM_REWARD":
      return "Reward Claim";

    default:
      return "Donation";
  }
};
