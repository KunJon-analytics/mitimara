import { parsePaymentIdBody, withPayment } from "@/lib/payments";

export const POST = withPayment(
  async (_request, caller, _context, body, settlement) => {
    const paymentId = parsePaymentIdBody(body);
    return settlement.cancelU2A(caller, paymentId);
  },
);
