// Single-scheduler cutover and rollback state machine (Task 4.3 dry-run rehearsal).
// Enforces single active writer via monotonic writerEpoch, provider reconciliation before handoff,
// and safe rollback to the latest verified ledger without recreating ambiguous posts.
import { createHash } from "node:crypto";
import { reconcileAmbiguousPost } from "./prepublish-guard.mjs";

const sha = (v) => createHash("sha256").update(JSON.stringify(v)).digest("hex");

export function createSchedulerCutoverState({
  activeWriter = "local-mac-scheduler",
  ledger = [],
  now = Date.now(),
} = {}) {
  return {
    schemaVersion: 1,
    mode: "steady",
    activeWriter,
    pendingWriter: null,
    writerEpoch: 1,
    fencedWriters: [],
    ledgerDigest: sha(ledger),
    updatedAt: new Date(now).toISOString(),
    history: [],
    liveMigrationExecuted: false,
  };
}

/**
 * Guard called before any scheduler write: rejects fenced/stale writers fail-closed.
 */
export function assertActiveSchedulerWriter(state, { writerId, writerEpoch }) {
  if (state.mode !== "steady") {
    throw Error(`scheduler_cutover_in_progress:${state.mode}`);
  }
  if (state.activeWriter !== writerId || state.writerEpoch !== writerEpoch) {
    throw Error(`fenced_stale_writer:${writerId}@${writerEpoch}`);
  }
  return true;
}

/**
 * Step 1 of cutover: fence outgoing writer, reconcile queue & ambiguous provider posts.
 */
export function beginSchedulerCutover(
  state,
  {
    incomingWriter,
    ledger = [],
    ambiguousAttempts = [],
    providerReadbacks = {},
    now = Date.now(),
  } = {},
) {
  if (state.mode !== "steady") throw Error("cutover_already_active");
  if (!incomingWriter || incomingWriter === state.activeWriter) {
    throw Error("invalid_incoming_writer");
  }
  const outgoingWriter = state.activeWriter;
  const reconciled = ambiguousAttempts.map((attempt) => ({
    key:
      attempt.key ??
      `${attempt.platform}:${attempt.accountId}:${attempt.providerPostId ?? attempt.externalId}`,
    result: reconcileAmbiguousPost({
      attempt,
      providerReadback: providerReadbacks[attempt.key] ?? null,
    }),
  }));
  const unresolved = reconciled.filter(
    (r) => r.result.status === "unresolved-ambiguous",
  );
  if (unresolved.length > 0) {
    return {
      ok: false,
      reason: "unresolved_ambiguous_posts_block_cutover",
      unresolved,
      state: {
        ...state,
        // Outgoing writer remains active; no transfer happened.
        updatedAt: new Date(now).toISOString(),
      },
    };
  }
  const nextEpoch = state.writerEpoch + 1;
  return {
    ok: true,
    reconciled,
    state: {
      ...state,
      mode: "cutover-draining",
      activeWriter: null,
      pendingWriter: incomingWriter,
      writerEpoch: nextEpoch,
      fencedWriters: [
        ...state.fencedWriters,
        {
          writerId: outgoingWriter,
          fencedAtEpoch: state.writerEpoch,
          at: new Date(now).toISOString(),
        },
      ],
      ledgerDigest: sha(ledger),
      updatedAt: new Date(now).toISOString(),
      history: [
        ...state.history,
        {
          action: "begin-cutover",
          from: outgoingWriter,
          to: incomingWriter,
          epoch: nextEpoch,
        },
      ],
    },
  };
}

/**
 * Step 2 of cutover: verify ledger digest matches post-drain snapshot and grant lease to single incoming writer.
 */
export function completeSchedulerCutover(
  state,
  { expectedLedger = [], now = Date.now() } = {},
) {
  if (state.mode !== "cutover-draining" || !state.pendingWriter) {
    throw Error("cutover_not_draining");
  }
  if (sha(expectedLedger) !== state.ledgerDigest) {
    throw Error("ledger_changed_during_cutover");
  }
  const activated = state.pendingWriter;
  const nextEpoch = state.writerEpoch + 1;
  return {
    ok: true,
    activeWriter: activated,
    writerEpoch: nextEpoch,
    state: {
      ...state,
      mode: "steady",
      activeWriter: activated,
      pendingWriter: null,
      writerEpoch: nextEpoch,
      updatedAt: new Date(now).toISOString(),
      history: [
        ...state.history,
        { action: "complete-cutover", active: activated, epoch: nextEpoch },
      ],
    },
  };
}

/**
 * Safe rollback: fence incoming writer, reconcile any unknown post strictly by original provider ID
 * (never recreating ambiguous posts), and restore outgoing writer from the exact latest verified ledger.
 */
export function rollbackSchedulerCutover(
  state,
  {
    restoreWriter,
    latestVerifiedLedger = [],
    ambiguousAttempts = [],
    providerReadbacks = {},
    now = Date.now(),
  } = {},
) {
  if (!restoreWriter) throw Error("missing_restore_writer");
  const outgoing = state.activeWriter ?? state.pendingWriter;
  const reconciled = ambiguousAttempts.map((attempt) => ({
    key:
      attempt.key ??
      `${attempt.platform}:${attempt.accountId}:${attempt.providerPostId ?? attempt.externalId}`,
    result: reconcileAmbiguousPost({
      attempt,
      providerReadback: providerReadbacks[attempt.key] ?? null,
    }),
  }));
  const unresolved = reconciled.filter(
    (r) => r.result.status === "unresolved-ambiguous",
  );
  const nextEpoch = state.writerEpoch + 1;
  const nextLedgerDigest = sha(latestVerifiedLedger);

  return {
    ok: true,
    restoredWriter: restoreWriter,
    writerEpoch: nextEpoch,
    ambiguousRecreated: 0,
    unresolvedRequiringManualCheck: unresolved,
    reconciled,
    state: {
      ...state,
      mode: "steady",
      activeWriter: restoreWriter,
      pendingWriter: null,
      writerEpoch: nextEpoch,
      fencedWriters: outgoing
        ? [
            ...state.fencedWriters,
            {
              writerId: outgoing,
              fencedAtEpoch: state.writerEpoch,
              at: new Date(now).toISOString(),
            },
          ]
        : state.fencedWriters,
      ledgerDigest: nextLedgerDigest,
      updatedAt: new Date(now).toISOString(),
      history: [
        ...state.history,
        {
          action: "rollback-cutover",
          fenced: outgoing,
          restored: restoreWriter,
          epoch: nextEpoch,
        },
      ],
    },
  };
}
