export class Logger {
  constructor(private readonly context: string) {}

  info(message: string, meta?: unknown): void {
    this.write("INFO", message, meta);
  }

  warn(message: string, meta?: unknown): void {
    this.write("WARN", message, meta);
  }

  error(message: string, meta?: unknown): void {
    this.write("ERROR", message, meta);
  }

  private write(level: "INFO" | "WARN" | "ERROR", message: string, meta?: unknown): void {
    const timestamp = new Date().toISOString();
    const suffix = meta === undefined ? "" : ` ${this.formatMeta(meta)}`;
    const line = `[${timestamp}] ${level} [${this.context}] ${message}${suffix}`;

    if (level === "ERROR") {
      console.error(line);
      return;
    }

    if (level === "WARN") {
      console.warn(line);
      return;
    }

    console.info(line);
  }

  private formatMeta(meta: unknown): string {
    if (meta instanceof Error) {
      return JSON.stringify({
        name: meta.name,
        message: meta.message
      });
    }

    if (typeof meta === "object") {
      return JSON.stringify(meta);
    }

    return JSON.stringify({ meta });
  }
}
