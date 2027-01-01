import {
  countPiDeliveredLast24h,
  createNotification,
  createNotificationsBatch,
  markPiDelivered,
  type BatchNotificationRecord,
  type CreateNotificationInput,
  type NotificationDb,
  type NotificationRecord,
} from "./store";
import type {
  PiNotificationCenterPort,
  PiNotificationSendResult,
} from "./pi-center";
import { validateNotificationSubroute } from "./validation";

export type NotifyInput = CreateNotificationInput;

export type NotifyResult = {
  readonly notification: NotificationRecord;
  readonly created: boolean;
  readonly piResult: PiNotificationSendResult | null;
};

export type NotifyManyResult = {
  readonly notifications: BatchNotificationRecord[];
  readonly created: number;
  readonly piResult: PiNotificationSendResult | null;
  readonly deliveredIds: string[];
};

export type NotificationCoreDeps = {
  readonly db: NotificationDb;
  readonly piCenter: PiNotificationCenterPort;
  readonly now?: () => Date;
  readonly onLayer2Error?: (error: unknown) => void;
};

export type NotificationCore = {
  notify(input: NotifyInput): Promise<NotifyResult>;
  notifyMany(inputs: readonly NotifyInput[]): Promise<NotifyManyResult>;
};

type Layer2Delivery = {
  readonly id: string;
  readonly title: string;
  readonly body: string;
  readonly subroute: string;
  readonly userUid: string;
};

function stripCreated(
  result: NotificationRecord & { readonly created?: boolean },
): NotificationRecord {
  return {
    id: result.id,
    userId: result.userId,
    type: result.type,
    dedupeKey: result.dedupeKey,
    title: result.title,
    body: result.body,
    subroute: result.subroute,
    readAt: result.readAt,
    metadata: result.metadata,
    piDeliveredAt: result.piDeliveredAt,
    createdAt: result.createdAt,
  };
}

async function dispatchLayer2(
  deps: NotificationCoreDeps,
  deliveries: readonly Layer2Delivery[],
  deliveredCounts24h: Map<string, number>,
  now: Date,
): Promise<{ piResult: PiNotificationSendResult | null; deliveredIds: string[] }> {
  if (deliveries.length === 0) {
    return { piResult: null, deliveredIds: [] };
  }

  let piResult: PiNotificationSendResult;
  try {
    piResult = await deps.piCenter.send(deliveries, { deliveredCounts24h });
  } catch (error) {
    reportLayer2Error(deps, error);
    return { piResult: null, deliveredIds: [] };
  }

  const deliveryIds = new Set(deliveries.map((delivery) => delivery.id));
  const deliveredIds = [
    ...new Set(
      piResult.sentNotificationIds.filter((id) => deliveryIds.has(id)),
    ),
  ];

  if (deliveredIds.length > 0) {
    try {
      await markPiDelivered(deps.db, deliveredIds, now);
    } catch (error) {
      reportLayer2Error(deps, error);
    }
  }

  return { piResult, deliveredIds };
}

function reportLayer2Error(deps: NotificationCoreDeps, error: unknown): void {
  if (deps.onLayer2Error) {
    deps.onLayer2Error(error);
    return;
  }
  console.warn("[notifications] Layer 2 Pi notification dispatch failed", error);
}

export function createNotificationCore(
  deps: NotificationCoreDeps,
): NotificationCore {
  const now = () => (deps.now ? deps.now() : new Date());

  return {
    async notify(input: NotifyInput): Promise<NotifyResult> {
      const subroute = validateNotificationSubroute(input.subroute);
      const currentTime = now();
      const created = await createNotification(deps.db, { ...input, subroute });
      const notification = stripCreated(created);

      if (!created.created || !deps.piCenter.enabled) {
        return { notification, created: created.created, piResult: null };
      }

      const user = await deps.db.user.findUnique({
        where: { id: input.userId },
        select: { uid: true, piNotificationsEnabled: true },
      });
      if (!user || !user.piNotificationsEnabled) {
        return { notification, created: true, piResult: null };
      }

      const countsByUserId = await countPiDeliveredLast24h(
        deps.db,
        [input.userId],
        currentTime,
      );
      const deliveredCounts24h = new Map<string, number>([
        [user.uid, countsByUserId.get(input.userId) ?? 0],
      ]);

      const dispatch = await dispatchLayer2(
        deps,
        [
          {
            id: notification.id,
            title: notification.title,
            body: notification.body,
            subroute: notification.subroute,
            userUid: user.uid,
          },
        ],
        deliveredCounts24h,
        currentTime,
      );

      if (dispatch.deliveredIds.includes(notification.id)) {
        return {
          notification: { ...notification, piDeliveredAt: currentTime },
          created: true,
          piResult: dispatch.piResult,
        };
      }

      return {
        notification,
        created: true,
        piResult: dispatch.piResult,
      };
    },

    async notifyMany(
      inputs: readonly NotifyInput[],
    ): Promise<NotifyManyResult> {
      if (inputs.length === 0) {
        return {
          notifications: [],
          created: 0,
          piResult: null,
          deliveredIds: [],
        };
      }

      const normalized = inputs.map((input) => ({
        ...input,
        subroute: validateNotificationSubroute(input.subroute),
      }));
      const currentTime = now();
      const rows = await createNotificationsBatch(deps.db, normalized);

      if (rows.length === 0) {
        return {
          notifications: [],
          created: 0,
          piResult: null,
          deliveredIds: [],
        };
      }

      let piResult: PiNotificationSendResult | null = null;
      let deliveredIds: string[] = [];

      if (deps.piCenter.enabled) {
        const eligible = rows.filter(
          (row) => row.user.piNotificationsEnabled,
        );
        if (eligible.length > 0) {
          const userIds = [...new Set(eligible.map((row) => row.userId))];
          const countsByUserId = await countPiDeliveredLast24h(
            deps.db,
            userIds,
            currentTime,
          );
          const deliveredCounts24h = new Map<string, number>();
          for (const row of eligible) {
            deliveredCounts24h.set(
              row.user.uid,
              countsByUserId.get(row.userId) ?? 0,
            );
          }

          const dispatch = await dispatchLayer2(
            deps,
            eligible.map((row) => ({
              id: row.id,
              title: row.title,
              body: row.body,
              subroute: row.subroute,
              userUid: row.user.uid,
            })),
            deliveredCounts24h,
            currentTime,
          );
          piResult = dispatch.piResult;
          deliveredIds = dispatch.deliveredIds;
        }
      }

      const deliveredSet = new Set(deliveredIds);
      const notifications = rows.map((row) =>
        deliveredSet.has(row.id)
          ? { ...row, piDeliveredAt: currentTime }
          : row,
      );

      return {
        notifications,
        created: rows.length,
        piResult,
        deliveredIds,
      };
    },
  };
}
