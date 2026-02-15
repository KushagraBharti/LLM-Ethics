interface KeyEntry {
  key: string;
  expiresAt: number;
}

export class ApiKeyVault {
  private readonly entries = new Map<string, KeyEntry>();

  constructor(private readonly ttlMs: number = 30 * 60 * 1000) {}

  put(runId: string, key: string): void {
    this.entries.set(runId, {
      key,
      expiresAt: Date.now() + this.ttlMs,
    });
  }

  get(runId: string): string | null {
    this.cleanup();
    const entry = this.entries.get(runId);
    if (!entry) {
      return null;
    }
    if (entry.expiresAt < Date.now()) {
      this.entries.delete(runId);
      return null;
    }
    return entry.key;
  }

  cleanup(): void {
    const now = Date.now();
    for (const [runId, entry] of this.entries.entries()) {
      if (entry.expiresAt < now) {
        this.entries.delete(runId);
      }
    }
  }
}
