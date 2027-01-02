import { Inngest } from "inngest";

import type { TreeRecommendationDebitKind } from "@/lib/ai/types";
import type { MediaDeleteEventData } from "@/lib/media/types";
import type { TelegramEventType } from "@/lib/notifications/telegram";
import type { UserNotifyEventData } from "@/lib/notifications/triggers";
import { siteConfig } from "@/config/site";
import * as $Enums from "@/generated/prisma/enums";

type UserCreated = {
  data: {
    userId: string;
  };
};

type EvidenceAdded = {
  data: {
    evidenceId: string;
  };
};

type TreePlanted = {
  data: {
    treeId: string;
  };
};

type AppToUser = {
  data: {
    memo: string;
    amount: number;
    purpose: string;
    uid: string;
    type: $Enums.PiTransactionType;
  };
};

type TreeVerified = {
  data: {
    verificationId: string;
  };
};

type PaymentReceived = {
  data: {
    amount: number;
    paymentId?: string;
  };
};

type CompletedPayment = {
  data: {
    paymentId: string;
  };
};

type DeleteCloudFile = {
  data: {
    fileHandle: string;
  };
};

type DeleteMediaFile = {
  data: MediaDeleteEventData;
};

type TelegramEvent = {
  data: {
    message: string;
    type: TelegramEventType;
  };
};

type UserNotify = {
  data: UserNotifyEventData;
};

type HuntBountyDeposited = {
  data: {
    localHuntId: string;
    paymentId: string;
  };
};

type RewardTestnet = {
  data: {
    purpose: string;
    uid: string;
  };
};

type ExchangeCreated = {
  data: {
    id: string;
  };
};

type TreeReported = {
  data: {
    treeId: string;
    report: string;
    reporterId: string;
    reportId?: string;
    reporterUsername?: string;
    treeIsAuthentic?: boolean;
  };
};

type ReportResolved = {
  data: {
    reportId: string;
    notes: string;
    treeId?: string;
    resolution?: "AGREED" | "DECLINED";
    resolver?: string;
    treeWasAuthentic?: boolean;
  };
};

type TreeRecommendationRequested = {
  data: {
    latitude: number;
    longitude: number;
    requestId: string;
    debitKind?: TreeRecommendationDebitKind;
  };
};

type TreeMilestoneScreen = {
  data: {
    milestoneId: string;
    mediaId: string;
    attempt?: number;
    recoveryKey?: string;
  };
};

type H3CellStatsRefresh = {
  data: {
    treeId?: string;
    localBountyId?: string;
    cells?: { h3Index: string; resolution: 6 | 7 | 8 | 9 }[];
  };
};
// type TreeRecommendationCompleted = {
//   data: {
//     requestId: string;
//     treeId: string;
//   };
// };
// type TreeRecommendationFailed = {
//   data: {
//     requestId: string;
//     error: string;
//   };
// };

export type Events = {
  "notifications/telegram.post": TelegramEvent;
  "notifications/user.notify": UserNotify;
  "auth/user.created": UserCreated;
  "tree/evidence.added": EvidenceAdded;
  "tree/tree.planted": TreePlanted;
  "tree/info.updated": TreePlanted;
  "tree/verification.added": TreeVerified;
  "payments/app-to-user": AppToUser;
  "tree/verification.completed": TreePlanted;
  "uploadthing/file.delete": DeleteCloudFile;
  "cloudinary/file.delete": DeleteCloudFile;
  "media/file.delete": DeleteMediaFile;
  "payments/payment-completed": CompletedPayment;
  "pots/balance-updated": PaymentReceived;
  "payments/bounty-deposited": HuntBountyDeposited;
  "payments/reward-testnet": RewardTestnet;
  "points/exchange.added": ExchangeCreated;
  "tree/tree.reported": TreeReported;
  "tree/report.resolved": ReportResolved;
  "tree.recommendation.requested": TreeRecommendationRequested;
  "tree/milestone.screen": TreeMilestoneScreen;
  "h3/cell-stats.refresh": H3CellStatsRefresh;
  // "tree.recommendation.completed": TreeRecommendationCompleted;
  // "tree.recommendation.failed": TreeRecommendationFailed;
};

// Create a client to send and receive events
export const inngest = new Inngest({
  id: siteConfig.name,
});
