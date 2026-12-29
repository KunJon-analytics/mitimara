import { EPOCH_POOL_POT_NAME } from "../core";
import { EPOCH_POOLS } from "../types";

export const EPOCH_POT_NAMES = EPOCH_POOLS.map(
  (pool) => EPOCH_POOL_POT_NAME[pool],
);
