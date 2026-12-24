import { parseIncompletePaymentBody, withAnonymousPayment } from "@/lib/payments";

export const POST = withAnonymousPayment(
  async (_request, _context, body, settlement) => {
    const paymentId = parseIncompletePaymentBody(body);
    return settlement.recoverIncomplete(paymentId);
  },
);
