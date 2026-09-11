const ignorableStdioCodes = new Set([
  "EPIPE",
  "ECONNRESET",
  "ERR_STREAM_WRITE_AFTER_END",
  "ERR_STREAM_DESTROYED",
]);

const STREAM_GUARDED = Symbol.for("agents-kitty.stdioGuarded");

let stdioBroken = false;
let installed = false;

function markStdioBroken(): void {
  stdioBroken = true;
}

export function resetStdioBrokenPipeGuardForTests(): void {
  stdioBroken = false;
}

export function isProcessStdioWritable(): boolean {
  if (stdioBroken) return false;
  const s = process.stdout;
  return Boolean(s && s.writable && !s.destroyed && !s.writableEnded);
}

export function isIgnorableStdioWriteError(err: unknown, seen?: Set<unknown>): boolean {
  if (typeof err === "string") {
    return /\bEPIPE\b/i.test(err) || /\bbroken pipe\b/i.test(err);
  }
  if (typeof err !== "object" || err === null) return false;

  const visited = seen ?? new Set<unknown>();
  if (visited.has(err)) return false;
  visited.add(err);

  const e = err as NodeJS.ErrnoException & {
    message?: unknown;
    cause?: unknown;
    errors?: unknown;
    errno?: unknown;
  };
  if (typeof e.code === "string" && ignorableStdioCodes.has(e.code)) return true;
  if (e.errno === -32 || e.errno === 32) return true;

  const msg = typeof e.message === "string" ? e.message : "";
  if (/\bEPIPE\b/i.test(msg) || /\bbroken pipe\b/i.test(msg)) return true;

  if (isIgnorableStdioWriteError(e.cause, visited)) return true;

  const nested = e instanceof AggregateError ? e.errors : e.errors;
  if (Array.isArray(nested) && nested.some((sub) => isIgnorableStdioWriteError(sub, visited))) {
    return true;
  }
  return false;
}

type GuardableStream = NodeJS.WritableStream & {
  [STREAM_GUARDED]?: boolean;
  destroyed?: boolean;
  writableEnded?: boolean;
};

type WriteFn = (
  chunk: string | Uint8Array,
  encodingOrCb?: BufferEncoding | ((error?: Error | null) => void),
  cb?: (error?: Error | null) => void,
) => boolean;

export function installBrokenPipeGuardOnStream(stream: NodeJS.WritableStream | undefined): void {
  if (!stream || typeof stream.on !== "function") return;
  const s = stream as GuardableStream;
  if (s[STREAM_GUARDED]) return;
  s[STREAM_GUARDED] = true;

  s.on("error", (err: Error) => {
    if (isIgnorableStdioWriteError(err)) markStdioBroken();
  });

  if (typeof s.write !== "function") return;
  const origWrite = s.write.bind(s) as WriteFn;
  const wrappedWrite: WriteFn = (chunk, encodingOrCb, cb) => {
    if (stdioBroken || s.destroyed || s.writableEnded) return true;
    try {
      if (typeof encodingOrCb === "function") return origWrite(chunk, encodingOrCb);
      if (encodingOrCb !== undefined) return origWrite(chunk, encodingOrCb, cb);
      return origWrite(chunk);
    } catch (err) {
      if (isIgnorableStdioWriteError(err)) {
        markStdioBroken();
        return true;
      }
      throw err;
    }
  };
  s.write = wrappedWrite as typeof s.write;
}

function wrapConsoleMethods(): void {
  const wrap = (name: "log" | "info" | "warn" | "error" | "debug") => {
    const orig = console[name].bind(console) as (...args: unknown[]) => void;
    const wrapped = (...args: unknown[]) => {
      if (stdioBroken) return;
      try {
        orig(...args);
      } catch (err) {
        if (!isIgnorableStdioWriteError(err)) throw err;
        markStdioBroken();
      }
    };
    Object.defineProperty(console, name, {
      value: wrapped,
      writable: true,
      configurable: true,
    });
  };
  for (const n of ["log", "info", "warn", "error", "debug"] as const) wrap(n);
}

export function suppressBrokenPipeErrorBox(dialog: {
  showErrorBox: (title: string, content: string) => void;
}): void {
  const orig = dialog.showErrorBox.bind(dialog);
  dialog.showErrorBox = (title, content) => {
    if (isIgnorableStdioWriteError(content)) {
      markStdioBroken();
      return;
    }
    orig(title, content);
  };
}

export function installConsoleBrokenPipeGuard(): void {
  if (installed) return;
  installed = true;
  wrapConsoleMethods();
  installBrokenPipeGuardOnStream(process.stdout);
  installBrokenPipeGuardOnStream(process.stderr);
}
