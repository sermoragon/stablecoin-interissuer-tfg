export interface PaymentTimings {
  paymentId: string;
  correlationId: string;
  instructionId: string;
  endToEndId: string;
  status: string;
  eventCount: number;

  paymentCreatedAt: string | null;
  isoBuiltAt: string | null;
  isoReceivedAt: string | null;
  ackSentAt: string | null;
  ackReceivedAt: string | null;
  xrplRequestedAt: string | null;
  xrplConfirmedAt: string | null;
  xrplFailedAt: string | null;
  ledgerProvisionalAt: string | null;
  ledgerPostedAt: string | null;
  ledgerReversedAt: string | null;
  finalStateAt: string | null;

  paymentToAckLatencyMs: number | null;
  isoAckLatencyMs: number | null;
  postAckToSettlementRequestLatencyMs: number | null;
  xrplSettlementLatencyMs: number | null;
  ledgerPostingLatencyMs: number | null;
  ledgerReversalLatencyMs: number | null;
  settlementCompletionLatencyMs: number | null;
  endToEndLatencyMs: number | null;
}