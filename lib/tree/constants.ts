import * as $Enums from "@/generated/prisma/enums";
import { EDITABLE_TREE_STATUSES } from "@/lib/trees/rules";

export const verificationNotStartedStatus: $Enums.TreeStatus[] = [
  ...EDITABLE_TREE_STATUSES,
];
