/**
 * A device diagnostic: what a person's phone or computer measured when they
 * ran "Diagnose" because the app felt slow, sent to the school's
 * administration. The browser builds it, the server validates and stores it,
 * the admin page reads it back; all three use these values and limits.
 *
 * It holds timings, device facts and page addresses, never a password, a
 * token or a record's content.
 */

/** What the check concluded, most serious first; a report lists every one that applies. */
export const DIAGNOSTIC_FINDING_VALUES = ['offline', 'network_slow', 'server_slow', 'device_slow', 'good'] as const;
export type DiagnosticFinding = typeof DIAGNOSTIC_FINDING_VALUES[number];

/** The connection state the app was showing (the slow / lost banner). */
export const CONNECTION_QUALITY_VALUES = ['good', 'slow', 'offline'] as const;
export type ConnectionQualityValue = typeof CONNECTION_QUALITY_VALUES[number];

export const DIAGNOSTIC_LIMITS = {
  /** Requests and errors kept from the session; older ones are dropped. */
  requests: 30,
  errors: 20,
  pings: 5,
  warmedPages: 20,
  /** Longest page address, error message or browser description stored. */
  text: 500,
  /** Reports one account may send in an hour. */
  perHour: 10,
} as const;

/**
 * Where one request's time went, in milliseconds, from the browser's own
 * timing of it. The steps follow each other and add up to the request's `ms`,
 * so the largest one says what the person waited for.
 */
export type DiagnosticRequestTiming = {
  /** Before the answering attempt left: a first attempt the server refused, and the sign-in renewal after it. */
  beforeMs: number;
  /** Starting the service worker, which sees every request first. */
  workerMs: number;
  /** Waiting inside the browser for a connection. */
  queuedMs: number;
  dnsMs: number;
  /** Opening a connection (TCP); zero when an open one was reused. */
  connectMs: number;
  /** Securing that new connection (TLS). */
  tlsMs: number;
  /** From sending the request to the first byte back: one round trip and the server's work. */
  serverMs: number;
  downloadMs: number;
  /** After the answer arrived, until the app had it: the page busy, or a large answer to read. */
  afterMs: number;
  /** Times the browser sent it: 2 when the server refused an expired sign-in and it went again. */
  attempts: number;
};

/** The steps of `DiagnosticRequestTiming`, in the order a request goes through them. */
export const DIAGNOSTIC_TIMING_STEPS = [
  'beforeMs', 'workerMs', 'queuedMs', 'dnsMs', 'connectMs', 'tlsMs', 'serverMs', 'downloadMs', 'afterMs',
] as const satisfies readonly (keyof DiagnosticRequestTiming)[];
export type DiagnosticTimingStep = typeof DIAGNOSTIC_TIMING_STEPS[number];

export type DiagnosticRequestEntry = {
  /** Seconds after the app was opened. */
  at: number;
  method: string;
  /** The address without its query values (`/students?classId=`). */
  path: string;
  /** How long it took; null while still unanswered. */
  ms: number | null;
  /** The HTTP status, or what happened when there was none. */
  status: number | 'failed' | 'stalled';
  /** Null when the browser did not time it; absent from reports sent before it was recorded. */
  timing?: DiagnosticRequestTiming | null;
};

export type DiagnosticErrorEntry = {
  at: number;
  message: string;
  source: string | null;
};

export type DiagnosticReport = {
  version: 1;
  /** On the device's clock, which may differ from the server's. */
  createdAt: string;
  findings: DiagnosticFinding[];
  context: {
    page: string;
    viewingYear: string | null;
    language: string;
    timeZone: string;
    /** Seconds since the app was opened. */
    sessionSeconds: number;
  };
  device: {
    userAgent: string;
    platform: string | null;
    /** Opened from the Home Screen app rather than a browser tab. */
    installed: boolean;
    screen: { width: number; height: number; pixelRatio: number };
    /** Android Chrome only: approximate memory in GB and processor cores. */
    memoryGb: number | null;
    cpuCores: number | null;
    /** Time for a fixed piece of work, to compare one phone with another. */
    cpuBenchmarkMs: number;
    storage: { usedMb: number; quotaMb: number } | null;
  };
  network: {
    online: boolean;
    /** Android Chrome only (wifi, cellular, 4g…). */
    type: string | null;
    effectiveType: string | null;
    downlinkMbps: number | null;
    rttMs: number | null;
    saveData: boolean | null;
    quality: ConnectionQualityValue;
  };
  tests: {
    /** Round trips to the server's ping, which does no work: the network alone. Null when one failed. */
    pingMs: (number | null)[];
    /** One ordinary data read, through sign-in and the database. */
    readMs: number | null;
    /** The database's own time for a trivial query, measured by the server. */
    serverDbMs: number | null;
    downloadKbps: number | null;
    downloadBytes: number;
  };
  pageLoad: { ttfbMs: number; domContentLoadedMs: number; loadMs: number } | null;
  requests: DiagnosticRequestEntry[];
  errors: DiagnosticErrorEntry[];
  app: {
    /** The build the page was served from, when the deployment names it. */
    version: string | null;
    serviceWorker: 'active' | 'none' | 'unsupported';
    push: 'granted' | 'denied' | 'default' | 'unsupported';
    warmedPages: string[];
  };
};

/** A stored report as the admin list shows it, without the details. */
export type DiagnosticReportSummary = {
  id: string;
  createdAt: string;
  userId: string | null;
  userName: string | null;
  userEmail: string | null;
  roleName: string | null;
  findings: DiagnosticFinding[];
  pingMs: number | null;
  downloadKbps: number | null;
  page: string;
};

export type DiagnosticReportDetail = DiagnosticReportSummary & { report: DiagnosticReport };
