"use strict";

const http = require("node:http");
const https = require("node:https");
const { Readable } = require("node:stream");

const MAX_REDIRECTS = 10;

function headerValue(headers, name) {
  const value = headers[String(name).toLowerCase()];
  if (Array.isArray(value)) return value.join(", ");
  return value ?? null;
}

function requestOnce(urlString, init) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlString);
    const lib = url.protocol === "https:" ? https : http;
    const req = lib.request(
      url,
      {
        method: init.method || "GET",
        headers: init.headers,
      },
      (res) => resolve({ url, res }),
    );
    req.on("error", reject);
    if (init.body) req.end(init.body);
    else req.end();
  });
}

async function http1Fetch(input, init = {}) {
  let nextUrl = String(input);

  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    const { url, res } = await requestOnce(nextUrl, init);
    const status = res.statusCode ?? 0;
    if (status >= 300 && status < 400 && res.headers.location) {
      res.resume();
      nextUrl = new URL(res.headers.location, url).href;
      continue;
    }

    return {
      ok: status >= 200 && status < 300,
      status,
      statusText: res.statusMessage || "",
      url: url.href,
      headers: {
        get(name) {
          return headerValue(res.headers, name);
        },
      },
      body: Readable.toWeb(res),
    };
  }

  throw new Error(`Too many redirects for ${String(input)}`);
}

globalThis.fetch = http1Fetch;
