import { z } from "zod";

// Draft API agreement 11.15. These messages are closed within each version.
const id = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,63}$/);
const uuid = z
  .string()
  .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
export const evidenceRef = z.string().regex(/^[A-Za-z0-9_-]{32,128}$/);

const release = {
  version: z.literal(1),
  event_id: id,
  release_id: id,
};
const operation = { ...release, operation_id: uuid };

function itemIds(min: number) {
  return z
    .array(id)
    .min(min)
    .max(100)
    .refine((ids) => new Set(ids).size === ids.length, "item IDs must be distinct")
    .meta({ uniqueItems: true });
}

export const memoryGrantRequest = z.strictObject({
  ...operation,
  evidence_ref: evidenceRef,
  grant: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("activate"), item_ids: itemIds(0) }),
    z.strictObject({ type: z.literal("award"), item_ids: itemIds(1) }),
  ]),
});

export const memoryGrantReceipt = z.strictObject({
  ...operation,
  receipt_id: uuid,
});

export const releaseManifest = z
  .strictObject({
    ...release,
    viewer_version: z.literal(1),
    assets: z
      .array(
        z.strictObject({
          asset_id: id,
          sha256: z.string().regex(/^[0-9a-f]{64}$/),
          bytes: z.int().positive(),
        }),
      )
      .min(1),
    items: z.array(z.strictObject({ item_id: id, asset_id: id })),
  })
  .superRefine(({ assets, items }, ctx) => {
    const assetIds = new Set<string>();
    const itemIds = new Set<string>();
    for (const [i, asset] of assets.entries()) {
      if (assetIds.has(asset.asset_id)) {
        ctx.addIssue({
          code: "custom",
          path: ["assets", i, "asset_id"],
          message: "duplicate asset ID",
        });
      }
      assetIds.add(asset.asset_id);
    }
    for (const [i, item] of items.entries()) {
      if (itemIds.has(item.item_id)) {
        ctx.addIssue({
          code: "custom",
          path: ["items", i, "item_id"],
          message: "duplicate item ID",
        });
      }
      itemIds.add(item.item_id);
      if (!assetIds.has(item.asset_id)) {
        ctx.addIssue({
          code: "custom",
          path: ["items", i, "asset_id"],
          message: "unknown asset in this release",
        });
      }
    }
  });

export type MemoryGrantRequest = z.infer<typeof memoryGrantRequest>;
export type MemoryGrantReceipt = z.infer<typeof memoryGrantReceipt>;
export type ReleaseManifest = z.infer<typeof releaseManifest>;

/** For new operations only, after the service selects a published release. */
export function memoryGrantForRelease(manifest: ReleaseManifest) {
  const items = new Set(manifest.items.map((item) => item.item_id));
  return memoryGrantRequest.refine(
    (request) =>
      request.event_id === manifest.event_id &&
      request.release_id === manifest.release_id &&
      request.grant.item_ids.every((id) => items.has(id)),
    "grant must name this event, release and only its items",
  );
}

export function memoryGrantReceiptMatching(request: MemoryGrantRequest) {
  return memoryGrantReceipt.refine(
    (receipt) =>
      receipt.event_id === request.event_id &&
      receipt.release_id === request.release_id &&
      receipt.operation_id === request.operation_id,
    "receipt must echo the request identifiers",
  );
}

/** Compare parsed wire values. The service separately verifies scope and the bound account. */
export function sameMemoryGrant(a: MemoryGrantRequest, b: MemoryGrantRequest): boolean {
  return (
    a.version === b.version &&
    a.event_id === b.event_id &&
    a.release_id === b.release_id &&
    a.operation_id === b.operation_id &&
    a.evidence_ref === b.evidence_ref &&
    a.grant.type === b.grant.type &&
    a.grant.item_ids.length === b.grant.item_ids.length &&
    a.grant.item_ids.every((id, i) => id === b.grant.item_ids[i])
  );
}
