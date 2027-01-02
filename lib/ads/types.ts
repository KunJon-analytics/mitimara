export type AdRewardType = "OPERATIONAL_POINTS" | "FREE_AI_REC";

export type RewardedAdMediatorAckStatus = "granted" | "revoked" | "failed" | null;

export type RewardedAdStatusDTO = {
  readonly identifier: string;
  readonly mediator_ack_status: RewardedAdMediatorAckStatus;
  readonly mediator_granted_at: string | null;
  readonly mediator_revoked_at: string | null;
};

export type VerifyRewardedAdInput = {
  readonly adId: string;
  readonly rewardType: AdRewardType;
};

export type AdsFailureCode =
  | "ADS_DISABLED"
  | "INVALID_INPUT"
  | "VERIFICATION_UNAVAILABLE"
  | "AD_REWARD_REVOKED"
  | "AD_REWARD_FAILED"
  | "AD_REWARD_PENDING"
  | "AD_ID_MISMATCH"
  | "AD_ALREADY_CLAIMED"
  | "DAILY_AD_LIMIT_REACHED"
  | "POINTS_SOFT_CAP_REACHED"
  | "USER_NOT_FOUND";

export type VerifyRewardedAdFailure = {
  readonly ok: false;
  readonly code: AdsFailureCode;
  readonly status: 400 | 404 | 409 | 422 | 429 | 502 | 503;
  readonly message: string;
};

export type VerifyRewardedAdSuccess = {
  readonly ok: true;
  readonly adId: string;
  readonly rewardType: AdRewardType;
  readonly pointsCredited: number;
  readonly freeAiRecsCredited: number;
  readonly newPoints: number;
  readonly newFreeAiRecsRemaining: number;
  readonly usedToday: number;
  readonly maxPerDay: number;
  readonly remainingToday: number;
  readonly message: string;
};

export type VerifyRewardedAdResult =
  | VerifyRewardedAdSuccess
  | VerifyRewardedAdFailure;

export type DailyAdStatus = {
  readonly enabled: boolean;
  readonly usedToday: number;
  readonly maxPerDay: number;
  readonly remainingToday: number;
};

export type PiAdsPlatformFailureReason = "http" | "network" | "malformed";

export type PiAdsPlatformResult =
  | { readonly ok: true; readonly dto: RewardedAdStatusDTO }
  | {
      readonly ok: false;
      readonly reason: PiAdsPlatformFailureReason;
      readonly status?: number;
      readonly message: string;
    };

export type PiAdsPlatformClient = {
  getRewardedAdStatus(adId: string): Promise<PiAdsPlatformResult>;
};

export type AdRewardLedgerSnapshot = {
  readonly adId: string;
  readonly userId: string;
  readonly rewardType: AdRewardType;
};

export type GrantRewardedAdInput = {
  readonly adId: string;
  readonly userId: string;
  readonly rewardType: AdRewardType;
  readonly mediatorAckStatus: "granted";
  readonly mediatorGrantedAt: string | null;
  readonly maxPerDay: number;
  readonly dayStart: Date;
  readonly dayEnd: Date;
  readonly pointsPerAd: number;
  readonly freeAiRecsPerAd: number;
  readonly pointsSoftCap: number;
};

export type GrantRewardedAdResult =
  | {
      readonly status: "granted";
      readonly pointsCredited: number;
      readonly freeAiRecsCredited: number;
      readonly newPoints: number;
      readonly newFreeAiRecsRemaining: number;
      readonly remainingToday: number;
    }
  | { readonly status: "replay" }
  | { readonly status: "daily_cap_reached" }
  | { readonly status: "soft_cap_reached" }
  | { readonly status: "user_not_found" };

export type AdRewardStore = {
  findByAdId(adId: string): Promise<AdRewardLedgerSnapshot | null>;
  countGrantedInWindow(
    userId: string,
    start: Date,
    end: Date,
  ): Promise<number>;
  getUserPoints(userId: string): Promise<number | null>;
  grantRewardedAdAtomic(
    input: GrantRewardedAdInput,
  ): Promise<GrantRewardedAdResult>;
};

export type AdsCaller = Readonly<{ id: string }>;

export type AdsService = {
  verifyAndGrantRewardedAd(
    caller: AdsCaller,
    input: unknown,
  ): Promise<VerifyRewardedAdResult>;
  getDailyAdStatus(userId: string): Promise<DailyAdStatus>;
};
