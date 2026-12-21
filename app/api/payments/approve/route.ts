import { parsePaymentIdBody, withPayment } from "@/lib/payments";

export const POST = withPayment(
  async (_request, caller, _context, body, settlement) => {
    const paymentId = parsePaymentIdBody(body);
    return settlement.approveU2A(caller, paymentId);
  },
);
