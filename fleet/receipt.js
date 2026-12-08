import { createHash, randomUUID } from "node:crypto";

function canonicalJson(value) {
  if (Array.isArray(value)) {
    return "[" + value.map(canonicalJson).join(",") + "]";
  }
  if (value && typeof value === "object") {
    const keys = Object.keys(value).sort();
    return "{" + keys.map((k) => JSON.stringify(k) + ":" + canonicalJson(value[k])).join(",") + "}";
  }
  return JSON.stringify(value);
}

function receiptHash(receipt) {
  const body = Object.fromEntries(
    Object.entries(receipt).filter(([key]) => key !== "hash" && key !== "sig"),
  );
  return createHash("sha256").update(canonicalJson(body), "utf8").digest("hex");
}

export class ReceiptLedger {
  constructor() {
    this._receipts = [];
    this._lastHash = "";
  }

  get last_hash() {
    return this._lastHash;
  }

  emit({
    subject,
    act_chain = [],
    action,
    resource,
    decision,
    reason_code = "",
    input_digest = "",
    metadata = {},
  } = {}) {
    const receipt = {
      id: randomUUID(),
      ts: new Date().toISOString(),
      subject,
      act_chain,
      action,
      resource,
      decision,
      reason_code,
      input_digest,
      metadata,
      prev_hash: this._lastHash,
    };
    receipt.hash = receiptHash(receipt);
    receipt.sig = "";
    this._lastHash = receipt.hash;
    this._receipts.push(receipt);
    return receipt;
  }

  verify(receipt) {
    return Boolean(receipt) && receipt.hash === receiptHash(receipt);
  }

  chain_valid(receipts = this._receipts) {
    let prev = "";
    for (const item of receipts) {
      if (item.prev_hash !== prev) return false;
      if (!this.verify(item)) return false;
      prev = item.hash;
    }
    return true;
  }

  all() {
    return this._receipts.map((receipt) => ({ ...receipt }));
  }
}

export function verify(receipt) {
  return Boolean(receipt) && receipt.hash === receiptHash(receipt);
}

export function chain_valid(receipts) {
  let prev = "";
  for (const item of receipts) {
    if (item.prev_hash !== prev) return false;
    if (!verify(item)) return false;
    prev = item.hash;
  }
  return true;
}
