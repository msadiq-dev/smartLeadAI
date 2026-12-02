import { logServerEvent } from '@/lib/observability/logger';

export interface ErrorMonitorContext {
  requestId?: string;
  route?: string;
  tenantId?: string;
  code?: string;
  status?: number;
}

export interface ErrorMonitor {
  captureException(error: unknown, context?: ErrorMonitorContext): void;
}

/**
 * Default no-third-party-SDK error monitor.
 * Logs sanitized error class and non-PII metadata (requestId, route, tenantId, code).
 * Swap with a vendor adapter later without touching call sites or adding client exposure.
 */
export class NoopErrorMonitor implements ErrorMonitor {
  captureException(error: unknown, context: ErrorMonitorContext = {}): void {
    const errorType = error instanceof Error ? error.name : typeof error;
    logServerEvent('error', 'app.exception', {
      requestId: context.requestId ?? null,
      route: context.route ?? null,
      tenantId: context.tenantId ?? null,
      code: context.code ?? null,
      status: context.status ?? null,
      errorType,
    });
  }
}

const defaultMonitor: ErrorMonitor = new NoopErrorMonitor();

export function getErrorMonitor(): ErrorMonitor {
  return defaultMonitor;
}
