type ErrorDetail = { code?: string; message?: string; hint?: string };
type Envelope<T> = { ok: boolean; data?: T; error?: ErrorDetail; metadata?: unknown };

export class InfraiError extends Error {
  readonly status: number;
  readonly detail: ErrorDetail;

  constructor(status: number, detail: ErrorDetail) {
    super(detail.message ?? detail.hint ?? detail.code ?? "Infrai request rejected");
    this.status = status;
    this.detail = detail;
  }
}

export type CapturePayload = {
  title: string;
  message: string;
  level: "error" | "warning";
  fingerprint: string[];
  exception: { type: string; value: string };
  context: Record<string, unknown>;
};

export type CaptureResult = { event_id: string; error_group_id?: string };

export class InfraiErrors {
  private readonly key: string;
  private readonly fetcher: typeof fetch;
  private readonly sleep: (milliseconds: number) => Promise<void>;

  constructor(
    key: string,
    fetcher: typeof fetch = fetch,
    sleep: (milliseconds: number) => Promise<void> =
      (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)),
  ) {
    this.key = key;
    this.fetcher = fetcher;
    this.sleep = sleep;
  }

  async capture(payload: CapturePayload, idempotencyKey: string): Promise<CaptureResult> {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const response = await this.fetcher("https://api.infrai.cc/v1/errors/capture", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.key}`,
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify(payload),
      });

      let envelope: Envelope<CaptureResult>;
      try {
        envelope = (await response.json()) as Envelope<CaptureResult>;
      } catch {
        throw new Error(`Infrai returned an unreadable response (HTTP ${response.status})`);
      }

      if (response.status === 429 && attempt < 3) {
        await this.sleep(retryDelay(response.headers.get("Retry-After"), attempt));
        continue;
      }
      if (!envelope.ok) throw new InfraiError(response.status, envelope.error ?? {});
      if (!envelope.data) throw new Error("Infrai response did not include capture data");
      return envelope.data;
    }
    throw new Error("Infrai retry budget exhausted");
  }
}

function retryDelay(value: string | null, attempt: number): number {
  if (value) {
    const seconds = Number(value);
    if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1_000;
    const date = Date.parse(value);
    if (Number.isFinite(date)) return Math.max(0, date - Date.now());
  }
  return 250 * 2 ** attempt;
}

// Keep the copyable call site aligned with the capability name: infrai.errors.capture.
export function createInfrai(key: string) {
  return new InfraiErrors(key);
}
