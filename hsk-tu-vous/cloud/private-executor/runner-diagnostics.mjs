// Redacted, phase-classified transport diagnostics and uncertain-start reconciliation.
// Pure web-standard JS (Workerd + Node compatible). Never records URLs, keys, headers or bodies.

const SAFE_OPS = new Set(['start', 'stop', 'status', 'fetch', 'health']);

function errorCodeOf(err) {
  const c = err?.cause?.code ?? err?.code ?? '';
  return typeof c === 'string' ? c.toUpperCase() : '';
}

function errorNameOf(err) {
  const n = err?.cause?.name ?? err?.name ?? '';
  return typeof n === 'string' ? n : '';
}

function errorTextOf(err) {
  // Inspected only for classification; never copied into output.
  return [err?.name, err?.message, err?.cause?.name, err?.cause?.code, err?.cause?.message]
    .filter((v) => typeof v === 'string')
    .join(' ')
    .toLowerCase();
}

export function classifyTransportFailure({
  op = 'fetch',
  error = null,
  httpStatus = null,
  redirected = false,
  elapsedMs = 0,
  controlTimeoutMs = 12000,
  wakeExpected = false,
  now = Date.now(),
} = {}) {
  const safeOp = SAFE_OPS.has(op) ? op : 'fetch';
  const elapsed = Number.isFinite(elapsedMs) && elapsedMs >= 0 ? Math.round(elapsedMs) : 0;
  const status = Number.isInteger(httpStatus) && httpStatus >= 100 && httpStatus <= 599 ? httpStatus : null;

  let phase = 'http_response';
  let kind = 'network';
  let uncertain = true;

  if (redirected || (status !== null && status >= 300 && status < 400)) {
    phase = 'http_response';
    kind = 'redirect_refused';
    uncertain = false;
  } else if (status !== null) {
    phase = 'http_response';
    if (status === 401) {
      kind = 'signature_rejected';
      uncertain = false;
    } else if (status === 409) {
      kind = 'lease_conflict';
      uncertain = false;
    } else if (status === 413 || status === 422) {
      kind = 'invalid_request';
      uncertain = false;
    } else if (status === 429) {
      kind = 'rate_limited';
      uncertain = false;
    } else if (status >= 500) {
      kind = 'upstream_error';
      uncertain = true;
    } else {
      kind = 'http_status';
      uncertain = status >= 500;
    }
  } else if (error) {
    const code = errorCodeOf(error);
    const name = errorNameOf(error);
    const text = errorTextOf(error);

    if (
      name === 'TimeoutError' ||
      name === 'AbortError' ||
      code === 'ETIMEDOUT' ||
      code === 'UND_ERR_CONNECT_TIMEOUT' ||
      code === 'UND_ERR_HEADERS_TIMEOUT' ||
      text.includes('timeout') ||
      text.includes('timed out') ||
      text.includes('aborted')
    ) {
      phase = wakeExpected && safeOp === 'start' ? 'service_wake' : 'connect_or_response';
      kind = wakeExpected && safeOp === 'start' ? 'wake_timeout' : 'timeout';
      uncertain = true;
    } else if (
      code === 'ENOTFOUND' ||
      code === 'EAI_AGAIN' ||
      code === 'EAI_NONAME' ||
      text.includes('getaddrinfo') ||
      text.includes('dns')
    ) {
      phase = 'dns';
      kind = 'dns';
      uncertain = false;
    } else if (
      code.startsWith('ERR_TLS') ||
      code.startsWith('CERT_') ||
      code === 'DEPTH_ZERO_SELF_SIGNED_CERT' ||
      code === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' ||
      text.includes('tls') ||
      text.includes('ssl') ||
      text.includes('certificate')
    ) {
      phase = 'tls';
      kind = 'tls';
      uncertain = false;
    } else if (
      code === 'ECONNREFUSED' ||
      code === 'EHOSTUNREACH' ||
      code === 'ENETUNREACH' ||
      text.includes('econnrefused')
    ) {
      phase = 'connect';
      kind = 'connect';
      uncertain = false;
    } else if (
      code === 'ECONNRESET' ||
      code === 'EPIPE' ||
      code === 'UND_ERR_SOCKET' ||
      text.includes('econnreset') ||
      text.includes('socket') ||
      text.includes('urlerror')
    ) {
      phase = 'connect_or_response';
      kind = 'connection_reset';
      uncertain = true;
    } else if (text.includes('json') || text.includes('invalid_response')) {
      phase = 'http_response';
      kind = 'invalid_response';
      uncertain = true;
    } else {
      phase = 'connect_or_response';
      kind = 'network';
      uncertain = true;
    }
  }

  return Object.freeze({
    op: safeOp,
    phase,
    kind,
    elapsedMs: elapsed,
    httpStatus: status,
    controlTimeoutMs: Number.isSafeInteger(controlTimeoutMs) ? controlTimeoutMs : 12000,
    uncertain,
    recordedAt: new Date(now).toISOString(),
  });
}

/**
 * Reconciles a failed or ambiguous start attempt using verified status/stop readbacks.
 * Never treats a stopped job, a prior health probe, or renderRequested=false as render proof.
 */
export function reconcileStartAttempt({
  savedState = null,
  statusRunning = null,
  stopConfirmed = false,
  leasePresent = false,
  diagnostic = null,
} = {}) {
  const renderRequested = savedState?.renderRequested === true;
  if (renderRequested) {
    return {
      state: 'render-already-requested',
      mayRetryStart: false,
      renderEvidenceValid: false,
      reason: 'reconcile-existing-render-by-job-identity',
      diagnostic,
    };
  }
  if (statusRunning === true) {
    return {
      state: 'active-on-runner',
      mayRetryStart: false,
      renderEvidenceValid: false,
      reason: 'lease-active-do-not-start-duplicate',
      diagnostic,
    };
  }
  if (statusRunning === false && (stopConfirmed || savedState?.exactStop === true)) {
    return {
      state: 'reconciled-stopped-no-render',
      mayRetryStart: false, // Caller must still confirm budget, revision & explicit approval.
      renderEvidenceValid: false,
      reason: 'stopped-without-render-request',
      diagnostic,
    };
  }
  if (statusRunning === false && !leasePresent) {
    return {
      state: 'stopped-idle',
      mayRetryStart: false,
      renderEvidenceValid: false,
      reason: 'no-active-lease-or-render',
      diagnostic,
    };
  }
  return {
    state: 'awaiting-reconciliation',
    mayRetryStart: false,
    renderEvidenceValid: false,
    reason: 'runner-status-unverified',
    diagnostic,
  };
}
