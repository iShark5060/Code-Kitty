import assert from "node:assert/strict";
import { PassThrough } from "node:stream";
import test from "node:test";
import {
  installBrokenPipeGuardOnStream,
  isIgnorableStdioWriteError,
  resetStdioBrokenPipeGuardForTests,
  suppressBrokenPipeErrorBox,
} from "../pet/src/main/stdioConsoleGuard.ts";

function epipe(message = "EPIPE: broken pipe, write") {
  return Object.assign(new Error(message), { code: "EPIPE", errno: -32 });
}

test("isIgnorableStdioWriteError matches EPIPE shapes from Node and Electron dialogs", () => {
  assert.equal(isIgnorableStdioWriteError(epipe()), true);
  assert.equal(
    isIgnorableStdioWriteError("Uncaught Exception: Error: EPIPE: broken pipe, write"),
    true,
  );
  assert.equal(
    isIgnorableStdioWriteError(
      "A JavaScript error occurred in the main process\n\nUncaught Exception:\nError: EPIPE: broken pipe, write",
    ),
    true,
  );
  assert.equal(
    isIgnorableStdioWriteError(Object.assign(new Error("socket hang up"), { code: "ECONNRESET" })),
    true,
  );
  assert.equal(isIgnorableStdioWriteError(new AggregateError([epipe()], "write failed")), true);
  assert.equal(
    isIgnorableStdioWriteError(Object.assign(new Error("wrapper"), { cause: epipe() })),
    true,
  );
  assert.equal(isIgnorableStdioWriteError(new Error("something else")), false);
  assert.equal(isIgnorableStdioWriteError({ code: "ENOENT" }), false);
});

test("installBrokenPipeGuardOnStream swallows EPIPE on error and write", () => {
  resetStdioBrokenPipeGuardForTests();
  const stream = new PassThrough();
  installBrokenPipeGuardOnStream(stream);
  assert.doesNotThrow(() => stream.emit("error", epipe()));

  const dead = new PassThrough();
  installBrokenPipeGuardOnStream(dead);
  dead.destroy();
  assert.equal(dead.write("after destroy"), true);
});

test("installBrokenPipeGuardOnStream catches synchronous EPIPE from write", () => {
  resetStdioBrokenPipeGuardForTests();
  const stream = new PassThrough();
  stream.write = () => {
    throw epipe();
  };
  installBrokenPipeGuardOnStream(stream);
  assert.equal(stream.write("hello"), true);
});

test("suppressBrokenPipeErrorBox skips EPIPE dialogs and forwards others", () => {
  const shown = [];
  const dialog = {
    showErrorBox(title, content) {
      shown.push({ title, content });
    },
  };
  suppressBrokenPipeErrorBox(dialog);
  dialog.showErrorBox("Error", "Uncaught Exception: Error: EPIPE: broken pipe, write");
  dialog.showErrorBox("Error", "TypeError: Cannot read properties of null");
  assert.equal(shown.length, 1);
  assert.equal(shown[0].content, "TypeError: Cannot read properties of null");
});
