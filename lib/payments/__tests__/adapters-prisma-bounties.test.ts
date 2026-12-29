import { describe, expect, it } from "vitest";

import { NOW, setupStores } from "./fixtures";

const DAY_MS = 24 * 60 * 60 * 1000;

describe("createPrismaPaymentStores — bounties", () => {
  it("reads deposit state, reads matching deposit record, and sets location", async () => {
    const { stores, prisma } = setupStores();

    const endDate = new Date("2026-12-31T00:00:00.000Z");
    prisma.localBounty.findUnique.mockResolvedValueOnce({
      id: "bounty-1",
      totalBounty: 10,
      paymentId: "pay-1",
      creatorId: "creator-1",
      endDate,
    });
    await expect(stores.bounties.getDepositState("bounty-1")).resolves.toEqual({
      id: "bounty-1",
      totalBounty: 10,
      paymentId: "pay-1",
      creatorId: "creator-1",
      endDate,
    });
    expect(prisma.localBounty.findUnique).toHaveBeenCalledWith({
      where: { id: "bounty-1" },
      select: {
        id: true,
        totalBounty: true,
        paymentId: true,
        creatorId: true,
        endDate: true,
      },
    });

    const record = {
      id: "bounty-1",
      title: "Trees",
      totalBounty: 10,
      centerLatitude: -1.2,
      centerLongitude: 36.8,
      radius: 5,
      location: null,
      paymentId: "pay-1",
    };
    prisma.localBounty.findUnique.mockResolvedValueOnce(record);
    await expect(
      stores.bounties.getForDeposit("bounty-1", "pay-1"),
    ).resolves.toEqual(record);

    prisma.localBounty.findUnique.mockResolvedValueOnce({
      ...record,
      paymentId: "other-pay",
    });
    await expect(
      stores.bounties.getForDeposit("bounty-1", "pay-1"),
    ).resolves.toBeNull();

    prisma.localBounty.findUnique.mockResolvedValueOnce({
      ...record,
      paymentId: null,
    });
    await expect(
      stores.bounties.getForDeposit("bounty-1", "pay-1"),
    ).resolves.toBeNull();

    prisma.localBounty.updateMany.mockResolvedValueOnce({ count: 1 });
    await stores.bounties.setLocation("bounty-1", "Nairobi");
    expect(prisma.localBounty.updateMany).toHaveBeenCalledWith({
      where: { id: "bounty-1" },
      data: { location: "Nairobi" },
    });

    prisma.localBounty.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(
      stores.bounties.setLocation("missing", "Nairobi"),
    ).rejects.toMatchObject({ port: "store", reason: "not_found" });
  });

  it("refunds the exact minCreatorPoints creator stake on LOCAL_BOUNTY completion", async () => {
    const { stores, prisma } = setupStores(undefined, { now: () => NOW });
    prisma.payment.updateMany.mockResolvedValueOnce({ count: 1 });
    prisma.payment.findUnique.mockResolvedValueOnce({
      type: "LOCAL_BOUNTY",
      purposeId: "bounty-1",
      amount: 10,
    });
    prisma.localBounty.findUnique.mockResolvedValueOnce({
      totalBounty: 10,
      creatorId: "creator-1",
      paymentId: null,
      endDate: new Date(NOW.getTime() + DAY_MS),
    });
    prisma.localBounty.updateMany.mockResolvedValueOnce({ count: 1 });

    await stores.payments.completeU2A({
      paymentId: "pay-1",
      txid: "tx-1",
    });

    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: { id: "creator-1" },
      data: { points: { increment: 5 } },
    });
  });

  it("completes and funds when the bounty endDate has passed", async () => {
    const { stores, prisma } = setupStores(undefined, { now: () => NOW });
    prisma.payment.updateMany.mockResolvedValueOnce({ count: 1 });
    prisma.payment.findUnique.mockResolvedValueOnce({
      type: "LOCAL_BOUNTY",
      purposeId: "bounty-1",
      amount: 10,
    });
    prisma.localBounty.findUnique.mockResolvedValueOnce({
      totalBounty: 10,
      creatorId: "creator-1",
      paymentId: null,
      endDate: NOW,
    });
    prisma.localBounty.updateMany.mockResolvedValueOnce({ count: 1 });

    await expect(
      stores.payments.completeU2A({ paymentId: "pay-1", txid: "tx-1" }),
    ).resolves.toEqual({
      transitioned: true,
      type: "LOCAL_BOUNTY",
      purposeId: "bounty-1",
      amount: 10,
    });
    expect(prisma.localBounty.updateMany).toHaveBeenCalledWith({
      where: { id: "bounty-1", paymentId: null },
      data: {
        paymentId: "pay-1",
        bountyClaimed: { increment: 1 },
      },
    });
    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: { id: "creator-1" },
      data: { points: { increment: 5 } },
    });
  });
});
