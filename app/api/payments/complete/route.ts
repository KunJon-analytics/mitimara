import { parseCompletePaymentBody, withPayment } from "@/lib/payments";

export const POST = withPayment(
  async (_request, caller, _context, body, settlement) => {
    const input = parseCompletePaymentBody(body);
    return settlement.completeU2A(caller, input);
  },
);
