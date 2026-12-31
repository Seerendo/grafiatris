import { createHash } from "node:crypto";
import type { BatchOp } from "@grafenodb/client";

/** Deterministic UUID (version 8) of something of ours. */
export function nodeId(key: string): string {
  const bytes = createHash("sha256").update(key).digest().subarray(0, 16);
  bytes[6] = (bytes[6]! & 0x0f) | 0x80;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Groups that go whole, in batches of about so many. */
export function chunkOps(groups: BatchOp[][], max = 400): BatchOp[][] {
  const out: BatchOp[][] = [];
  let current: BatchOp[] = [];
  for (const group of groups) {
    if (current.length > 0 && current.length + group.length > max) {
      out.push(current);
      current = [];
    }
    current.push(...group);
  }
  if (current.length > 0) out.push(current);
  return out;
}
