import * as $Enums from "@/generated/prisma/enums";

export const getTreeStageColor = (treeStatus: $Enums.TreeStatus) => {
  switch (treeStatus) {
    case "PLANTED":
      return "default";
    case "LISTED":
      return "secondary";
    case "VERIFYING":
      return "outline";

    default:
      return "success";
  }
};

export { isTreeVerificationEnded } from "@/lib/trees/rules";

export const getUIStatus = (treeStatus: $Enums.TreeStatus) => {
  return treeStatus.split("_").join(" ");
};
