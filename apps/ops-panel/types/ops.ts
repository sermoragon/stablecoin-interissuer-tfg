export type PaymentStatus =
  | 'CREATED'
  | 'ISO_OUTBOUND_BUILT'
  | 'ISO_SENT'
  | 'ISO_INBOUND_RECEIVED'
  | 'ISO_ACK_ACCEPTED'
  | 'ISO_ACK_REJECTED'
  | 'XRPL_SETTLEMENT_REQUESTED'
  | 'XRPL_SETTLEMENT_CONFIRMED'
  | 'XRPL_SETTLEMENT_FAILED'
  | 'SETTLED'
  | 'FAILED';

export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };

export interface RecentPaymentItem {
  id: string;
  correlationId: string;
  instructionId: string;
  endToEndId: string;
  senderIssuer: string;
  receiverIssuer: string;
  amount: string;
  currency: string;
  status: PaymentStatus | string;
  createdAt: string;
  updatedAt: string;
  counts: {
    isoMessages: number;
    events: number;
    outboxMessages: number;
    ledgerTransactions: number;
  };
}

export interface RecentPaymentsResponse {
  count: number;
  items: RecentPaymentItem[];
}

export interface CreateSimulatedPaymentRequest {
  instructionId: string;
  endToEndId: string;
  correlationId: string;
  amount: string;
  currency: string;
  settlementDate: string;
  debtorName: string;
  creditorName: string;
  debtorBic: string;
  creditorBic: string;
  remittanceInfo?: string;
}

export type SimulatedPaymentResponse =
  | {
      paymentId: string;
      messageId: string;
      correlationId: string;
      ackStatus: string;
    }
  | {
      paymentId: string;
      messageId: string;
      correlationId: string;
      deliveryStatus: 'QUEUED';
      outboxMessageId: string;
    };

export interface SettlePaymentRequest {
  destinationAmount?: string;
  sendMax?: string;
}

export interface SettlementResponse {
  paymentId: string;
  status: PaymentStatus | string;
  alreadySettled?: boolean;
  xrpl?: JsonValue;
  ledger?: {
    transactionId: string;
    status: string;
  };
}

export interface PaymentSummary {
  id: string;
  correlationId: string;
  instructionId: string;
  endToEndId: string;
  senderIssuer: string;
  receiverIssuer: string;
  amount: string;
  currency: string;
  debtorName: string;
  creditorName: string;
  debtorBic: string;
  creditorBic: string;
  remittanceInfo: string | null;
  status: PaymentStatus | string;
  createdAt: string;
  updatedAt: string;
}

export interface TimelineEvent {
  id: string;
  type: string;
  payload: JsonValue;
  createdAt: string;
}

export interface IsoMessage {
  id: string;
  direction: string;
  messageType: string;
  messageId: string;
  relatedMessageId: string | null;
  correlationId: string;
  sender: string;
  receiver: string;
  rawXml: string;
  parsedJson: JsonValue;
  createdAt: string;
}

export interface XrplSummary {
  status: string;
  settlementMode: string;
  route: string;
  requested: TimelineEvent | null;
  confirmed: TimelineEvent | null;
  failed: TimelineEvent | null;
  txHash: string | null;
  ledgerIndex: number | string | null;
  engineResult: string | null;
  validated: boolean | null;
  from: string | null;
  to: string | null;
  sourceAmount: JsonValue | null;
  destinationAmount: JsonValue | null;
  sendMax: JsonValue | null;
  deliveredAmount: JsonValue | null;
  paths: JsonValue | null;
  error: JsonValue | null;
}

export interface OutboxMessage {
  id: string;
  messageId: string;
  correlationId: string;
  messageType: string;
  httpMethod: string;
  targetPath: string;
  contentType: string;
  issuerId: string;
  status: string;
  attemptCount: number;
  maxAttempts: number;
  nextAttemptAt: string | null;
  lastAttemptAt: string | null;
  deliveredAt: string | null;
  lastHttpStatus: number | null;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LedgerBalance {
  currency: string;
  debit: string;
  credit: string;
  balanced: boolean;
}

export interface LedgerEntry {
  id: string;
  accountCode: string;
  accountName: string;
  side: 'DEBIT' | 'CREDIT' | string;
  amount: string;
  currency: string;
  createdAt: string;
}

export interface LedgerTransaction {
  id: string;
  type: string;
  status: string;
  amount: string;
  currency: string;
  reference: string;
  description: string;
  postedAt: string | null;
  reversedAt: string | null;
  createdAt: string;
  updatedAt: string;
  balanced: boolean;
  balance: LedgerBalance[];
  entries: LedgerEntry[];
}

export interface PaymentDetailResponse {
  payment: PaymentSummary;
  timeline: TimelineEvent[];
  isoMessages: IsoMessage[];
  xrpl: XrplSummary;
  outboxMessages: OutboxMessage[];
  ledger: {
    ledgerTransactions: LedgerTransaction[];
    aggregateBalance: LedgerBalance[];
  };
  counts: {
    isoMessages: number;
    events: number;
    outboxMessages: number;
    ledgerTransactions: number;
  };
}

export interface ObservabilityMetricsSummary {
  generatedAt: string;

  totalPayments: number;
  settledPayments: number;
  failedPayments: number;
  completedPayments: number;
  inProgressPayments: number;
  successRate: number;
  failureRate: number;
  completedSuccessRate: number;
  completedFailureRate: number;
  paymentStatusCounts: Record<string, number>;

  paymentToAckLatencySampleCount: number;
  averagePaymentToAckLatencyMs: number | null;

  isoAckLatencySampleCount: number;
  averageIsoAckLatencyMs: number | null;

  postAckToSettlementRequestLatencySampleCount: number;
  averagePostAckToSettlementRequestLatencyMs: number | null;

  xrplSettlementLatencySampleCount: number;
  averageXrplSettlementLatencyMs: number | null;
  minXrplSettlementLatencyMs: number | null;
  maxXrplSettlementLatencyMs: number | null;

  ledgerPostingLatencySampleCount: number;
  averageLedgerPostingLatencyMs: number | null;

  ledgerReversalLatencySampleCount: number;
  averageLedgerReversalLatencyMs: number | null;

  settlementCompletionLatencySampleCount: number;
  averageSettlementCompletionLatencyMs: number | null;

  completedPaymentsMeasured: number;
  averageEndToEndLatencyMs: number | null;
  minEndToEndLatencyMs: number | null;
  maxEndToEndLatencyMs: number | null;

  totalOutboxMessages: number;
  outboxDeliveredCount: number;
  outboxFailedCount: number;
  outboxPendingCount: number;
  outboxProcessingCount: number;
  totalOutboxAttempts: number;
  averageOutboxAttempts: number | null;

  totalLedgerTransactions: number;
  ledgerProvisionalCount: number;
  ledgerPostedCount: number;
  ledgerReversedCount: number;
}