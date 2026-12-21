import * as $Enums from "@/generated/prisma/enums";

import { getPaymentDisplayLabel } from "@/lib/payments/rules";

export const getTGPaymentType = (type: $Enums.PiTransactionType) =>
  getPaymentDisplayLabel(type);
