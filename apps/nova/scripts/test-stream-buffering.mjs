import { build } from "esbuild";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const scratch = await mkdtemp(join(tmpdir(), "vestra-buffering-"));
after(() => rm(scratch, { recursive: true, force: true }));
await build({
  stdin: {
    contents: `export {probePlayableStream} from './apps/nova/electron/probe-stream'; export {MpvSession} from './apps/nova/electron/mpv/session'; export {MpvStatePublisher} from './apps/nova/electron/mpv/state-publisher'; export {automaticVariant, STREAM_CACHE_ARGS} from './apps/nova/electron/mpv/stream-policy'; export {registerDeferredVariants, resolveRemotePlayback, remoteQualities, isAutomaticStream, createRemoteRecovery} from './apps/nova/electron/remote-playback';`,
    resolveDir: root,
  },
  bundle: true,
  platform: "node",
  format: "cjs",
  outfile: join(scratch, "fixture.cjs"),
  plugins: [
    {
      name: "native-fixture",
      setup(b) {
        b.onResolve({ filter: /^electron$/ }, () => ({
          path: "electron",
          namespace: "fixture",
        }));
        b.onResolve({ filter: /^node:child_process$/ }, () => ({
          path: "spawn",
          namespace: "fixture",
        }));
        b.onResolve({ filter: /^\.\/connection$/ }, () => ({
          path: "connection",
          namespace: "fixture",
        }));
        b.onResolve({ filter: /^\.\.\/subtitle-fonts$/ }, () => ({
          path: "fonts",
          namespace: "fixture",
        }));
        b.onLoad({ filter: /.*/, namespace: "fixture" }, ({ path }) => ({
          contents:
            path === "fonts"
              ? `export const subtitleFontsDirectory=()=>"fixture-fonts";export const subtitleFontRevision=()=>globalThis.fixtureFontRevision??0;`
              : path === "electron"
                ? `export const app={isPackaged:false,getAppPath:()=>"fixture",getPath:()=>"fixture"};`
                : path === "spawn"
                  ? `import {EventEmitter} from 'node:events';export function spawn(_binary,args){globalThis.fixtureArgs=args;const child=new EventEmitter();child.stdout=new EventEmitter();child.stderr=new EventEmitter();child.kill=()=>{};return child;}`
                  : `export class MpvConnection { constructor(){globalThis.fixtureConnection=this;this.writes=[];} async connect(){} async observeProperty(){} onEvent(fn){this.emit=fn;} async setProperty(...args){this.writes.push(['set',...args]);} async command(...args){this.writes.push(args);if(args[0]==='loadfile'){this.emit({event:'start-file'});this.emit({event:'file-loaded'});}} close(){} }`,
        }));
      },
    },
  ],
});
const {
  probePlayableStream,
  MpvSession,
  MpvStatePublisher,
  automaticVariant,
  STREAM_CACHE_ARGS,
  registerDeferredVariants,
  resolveRemotePlayback,
  remoteQualities,
  isAutomaticStream,
  createRemoteRecovery,
} = createRequire(import.meta.url)(join(scratch, "fixture.cjs"));
const remote = {
  url: "https://cdn.example/video.m3u8",
  headers: {},
  subtitles: [],
};
const settle = () => new Promise((resolve) => setImmediate(resolve));
async function sessionFixture(
  t,
  automatic = true,
  fallback = async () => ({
    playback: { ...remote, url: "https://cdn.example/720.m3u8" },
    lowerQuality: true,
  }),
) {
  const session = new MpvSession();
  await session.start(
    { getNativeWindowHandle: () => Buffer.alloc(8) },
    { mpvPath: process.execPath },
  );
  await session.load(remote.url, 42, remote, automatic, false, fallback);
  const connection = globalThis.fixtureConnection;
  connection.emit({ event: "property-change", name: "pause", data: false });
  connection.emit({ event: "property-change", name: "time-pos", data: 42 });
  await settle();
  t.after(() => session.stop());
  return { session, connection };
}
test("automatic playback prefers Full HD, falls back to HD and preserves explicit choices", async () => {
  const rows = [2160, 1080, 480, 720].map((height) => ({
    key: String(height),
    label: `${height}p · Main`,
    playback: { ...remote, url: `https://cdn.example/${height}.m3u8` },
  }));
  assert.equal(automaticVariant(rows).key, "1080");
  assert.equal(
    automaticVariant(rows.filter((row) => !row.label.startsWith("1080"))).key,
    "720",
  );
  const locator = registerDeferredVariants(async () => rows);
  assert.match((await resolveRemotePlayback(locator)).url, /1080/);
  assert.match((await resolveRemotePlayback(locator, true)).url, /720/);
  const hd = (await remoteQualities(locator)).find((row) =>
    row.label.startsWith("480"),
  );
  assert.match((await resolveRemotePlayback(hd.locator)).url, /480/);
  assert.equal(isAutomaticStream(locator), true);
  assert.equal(isAutomaticStream(hd.locator), false);
});
test("native profile bounds network waits and resets quality cap for local files", async (t) => {
  const { session, connection } = await sessionFixture(t);
  assert.ok(globalThis.fixtureArgs.includes("--no-config"));
  for (const arg of STREAM_CACHE_ARGS)
    assert.ok(globalThis.fixtureArgs.includes(arg));
  assert.ok(
    connection.writes.some(
      (row) => row[1] === "options/hls-bitrate" && row[2] === 8000000,
    ),
  );
  await session.load("owned.mkv", 0);
  assert.ok(
    connection.writes.some(
      (row) => row[1] === "options/hls-bitrate" && row[2] === "max",
    ),
  );
});
test("persistent automatic stall reloads once at lower bandwidth and preserves position, then stops", async (t) => {
  const { session, connection } = await sessionFixture(t);
  t.mock.timers.enable({ apis: ["setTimeout"] });
  connection.emit({
    event: "property-change",
    name: "paused-for-cache",
    data: true,
  });
  t.mock.timers.tick(12001);
  await settle();
  assert.ok(
    connection.writes.some(
      (row) => row[1] === "options/hls-bitrate" && row[2] === 3000000,
    ),
  );
  assert.ok(
    connection.writes.some(
      (row) => row[1] === "options/start" && row[2] === "42",
    ),
  );
  assert.equal(
    connection.writes.filter((row) => row[0] === "loadfile").length,
    2,
  );
  assert.ok(
    connection.writes.some(
      (row) => row[0] === "loadfile" && row[1].includes("720.m3u8"),
    ),
  );
  connection.emit({
    event: "property-change",
    name: "paused-for-cache",
    data: true,
  });
  t.mock.timers.tick(12001);
  await settle();
  assert.match(session.state.error, /stopped delivering data/);
  assert.equal(
    connection.writes.filter((row) => row[0] === "loadfile").length,
    2,
  );
});
test("pause cancels recovery and manual quality is never silently downgraded", async (t) => {
  const { session, connection } = await sessionFixture(t, false);
  t.mock.timers.enable({ apis: ["setTimeout"] });
  connection.emit({
    event: "property-change",
    name: "paused-for-cache",
    data: true,
  });
  connection.emit({ event: "property-change", name: "pause", data: true });
  t.mock.timers.tick(20000);
  await settle();
  assert.equal(session.state.error, null);
  connection.emit({ event: "property-change", name: "pause", data: false });
  t.mock.timers.tick(12001);
  await settle();
  assert.match(session.state.error, /stopped delivering data/);
  assert.equal(
    connection.writes.filter((row) => row[0] === "loadfile").length,
    1,
  );
});

test("buffer flag alone cannot downgrade a video that is still advancing", async (t) => {
  const { session, connection } = await sessionFixture(t);
  t.mock.timers.enable({ apis: ["setTimeout"] });
  connection.emit({
    event: "property-change",
    name: "paused-for-cache",
    data: true,
  });
  connection.emit({ event: "property-change", name: "time-pos", data: 47 });
  t.mock.timers.tick(12001);
  await settle();
  assert.equal(
    connection.writes.filter((row) => row[0] === "loadfile").length,
    1,
  );
  assert.equal(session.state.error, null);
  // A further interval with no progress is a real stall and can recover.
  t.mock.timers.tick(12001);
  await settle();
  assert.equal(
    connection.writes.filter((row) => row[0] === "loadfile").length,
    2,
  );
});

test("native buffer telemetry rejects invalid values and clears across files", async (t) => {
  const { session, connection } = await sessionFixture(t);
  connection.emit({
    event: "property-change",
    name: "demuxer-cache-duration",
    data: 12.5,
  });
  connection.emit({
    event: "property-change",
    name: "cache-speed",
    data: 1048576,
  });
  assert.equal(session.state.bufferedSeconds, 12.5);
  assert.equal(session.state.downloadBytesPerSecond, 1048576);
  connection.emit({ event: "property-change", name: "cache-speed", data: -1 });
  assert.equal(session.state.downloadBytesPerSecond, null);
  await session.load("owned.mkv", 0);
  assert.equal(session.state.bufferedSeconds, null);
  assert.equal(session.state.downloadBytesPerSecond, null);
});

test("startup probes only a usable Full HD manifest, retaining other qualities", async () => {
  const result = {
    server: "Main",
    headers: {},
    videoSources: [1080, 720, 480].map((h) => ({
      type: "hls",
      quality: `${h}p`,
      url: `https://cdn.example/${h}.m3u8`,
      subtitles: [],
    })),
  };
  const requests = [];
  const checked = await probePlayableStream(result, async (input) => {
    requests.push(input.url);
    return { status: 200, headers: {}, body: "#EXTM3U" };
  });
  assert.deepEqual(requests, ["https://cdn.example/1080.m3u8"]);
  assert.equal(checked.videoSources.length, 3);
  requests.length = 0;
  const recovered = await probePlayableStream(result, async (input) => {
    requests.push(input.url);
    return {
      status: input.url.includes("1080") ? 503 : 200,
      headers: {},
      body: "#EXTM3U",
    };
  });
  assert.deepEqual(requests, [
    "https://cdn.example/1080.m3u8",
    "https://cdn.example/720.m3u8",
  ]);
  assert.equal(recovered.videoSources.length, 2);
});

function mirrorRows(server) {
  return [1080, 720].map((height) => ({
    server,
    key: `${server}-${height}`,
    label: `${height}p - ${server}`,
    playback: {
      ...remote,
      url:
        server === "A" && height === 1080
          ? remote.url
          : `https://cdn.example/${server}-${height}.m3u8`,
      headers: { Referer: `https://${server.toLowerCase()}.example` },
      subtitles: [{ url: `https://cdn.example/${server}.vtt`, language: "en" }],
    },
  }));
}
test("lazy mirror recovery preserves HD and headers, excludes tried servers, then offers one lighter rendition", async () => {
  const calls = [];
  let enabled = true;
  const locator = registerDeferredVariants(
    async () => mirrorRows("A"),
    () => {
      if (!enabled) throw Error("provider disabled");
    },
    async (excluded) => {
      calls.push([...excluded]);
      const next = ["A", "B", "C"].find((server) => !excluded.includes(server));
      if (!next) throw Error("No more mirrors");
      return mirrorRows(next);
    },
  );
  const initial = await resolveRemotePlayback(locator);
  const originalChoices = await remoteQualities(locator);
  const recovery = createRemoteRecovery(locator, initial);
  const b = await recovery();
  assert.match(b.playback.url, /B-1080/);
  assert.equal(b.lowerQuality, false);
  assert.equal(
    (await resolveRemotePlayback(originalChoices[0].locator)).url,
    initial.url,
    "recovery cannot rewrite a manual quality handle",
  );
  assert.equal(b.playback.headers.Referer, "https://b.example");
  assert.match(b.playback.subtitles[0].url, /B.vtt/);
  const c = await b.retry();
  assert.match(c.playback.url, /C-1080/);
  assert.equal(c.lowerQuality, false);
  const low = await c.retry();
  assert.match(low.playback.url, /C-720/);
  assert.equal(low.lowerQuality, true);
  assert.equal(low.retry, undefined);
  assert.deepEqual(calls, [["A"], ["A", "B"], ["A", "B", "C"]]);
  enabled = false;
  await assert.rejects(recovery(), /disabled/);
});
test("native delivery error immediately switches mirror at the same position and HD budget", async (t) => {
  const locator = registerDeferredVariants(
    async () => mirrorRows("A"),
    undefined,
    async () => mirrorRows("B"),
  );
  const initial = await resolveRemotePlayback(locator);
  const { connection } = await sessionFixture(
    t,
    true,
    createRemoteRecovery(locator, initial),
  );
  connection.emit({ event: "end-file", reason: "error" });
  await settle();
  await settle();
  assert.ok(
    connection.writes.some(
      (row) => row[0] === "loadfile" && row[1].includes("B-1080"),
    ),
  );
  assert.equal(
    connection.writes.filter((row) => row[1] === "options/start").at(-1)[2],
    "42",
  );
  assert.equal(
    connection.writes
      .filter((row) => row[1] === "options/hls-bitrate")
      .at(-1)[2],
    8000000,
  );
});
test("late failed recovery cannot publish an error over a replacement episode", async (t) => {
  let rejectRecovery;
  const { session, connection } = await sessionFixture(
    t,
    true,
    () =>
      new Promise((_resolve, reject) => {
        rejectRecovery = reject;
      }),
  );
  connection.emit({ event: "end-file", reason: "error" });
  await settle();
  await session.load("next-episode.mkv", 0);
  rejectRecovery(Error("Old mirror failed"));
  await settle();
  assert.equal(session.state.error, null);
  assert.equal(
    connection.writes.filter((row) => row[0] === "loadfile").at(-1)[1],
    "next-episode.mkv",
  );
});

test("mirror retry budget is finite even with many advertised mirrors", async (t) => {
  const now = Date.now();
  let clock = now;
  t.mock.method(Date, "now", () => clock);
  const locator = registerDeferredVariants(async () =>
    ["A", "B", "C", "D", "E", "F"].flatMap(mirrorRows),
  );
  const initial = await resolveRemotePlayback(locator);
  let next = await createRemoteRecovery(locator, initial)();
  const visited = [];
  while (next.retry) {
    visited.push(next.playback.url);
    clock += 180001;
    next = await next.retry();
    assert.ok(visited.length <= 3);
  }
  assert.equal(visited.length, 3);
  assert.equal(new Set(visited).size, 3);
  assert.equal(next.lowerQuality, true);
  assert.match(next.playback.url, /D-720/);
});

test("loader waits for playback readiness rather than metadata or a position notification", async (t) => {
  const { session, connection } = await sessionFixture(t);
  assert.equal(session.state.loading, true);
  assert.equal(session.state.idle, false);
  connection.emit({ event: "property-change", name: "time-pos", data: 120 });
  assert.equal(session.state.loading, true);
  connection.emit({ event: "playback-restart" });
  assert.equal(session.state.loading, false);
  await session.load("paused.mkv");
  connection.emit({ event: "property-change", name: "pause", data: true });
  assert.equal(session.state.loading, true);
  connection.emit({ event: "playback-restart" });
  assert.equal(
    session.state.loading,
    false,
    "a decoded paused frame is ready too",
  );

  // A pause belongs to what was on screen, not to whatever opens next.
  const unpauses = async (load) => {
    connection.writes.length = 0;
    await load();
    return connection.writes.some(
      (write) => write.includes("pause") && write.includes(false),
    );
  };
  assert.equal(
    await unpauses(() => session.load("other-quality.mkv")),
    false,
    "the viewer's own pause survives a change of stream",
  );
  connection.emit({ event: "file-loaded" });
  connection.emit({ event: "property-change", name: "pause", data: true });
  connection.emit({
    event: "property-change",
    name: "eof-reached",
    data: true,
  });
  assert.equal(
    await unpauses(() => session.load("next-episode.mkv")),
    true,
    "the next episode plays after one ends",
  );
  connection.emit({ event: "end-file", reason: "error" });
  assert.equal(session.state.loading, false);
});

test("fonts installed during playback refresh the native font directory on each revision", async (t) => {
  const { session, connection } = await sessionFixture(t);
  t.after(() => {
    delete globalThis.fixtureFontRevision;
  });
  globalThis.fixtureFontRevision = 1;
  await session.setSubtitleFont("Roboto");
  globalThis.fixtureFontRevision = 3;
  await session.setSubtitleFont("Open Sans");
  const directories = connection.writes
    .filter((row) => row[1] === "sub-fonts-dir")
    .map((row) => row[2]);
  assert.deepEqual(directories, ["fixture-fonts/.", "fixture-fonts"]);
  assert.ok(
    connection.writes.some(
      (row) => row[1] === "sub-font" && row[2] === "Open Sans",
    ),
  );
});

test("player telemetry bursts publish at most ten times a second; readiness and controls remain immediate", (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"] });
  const published = [];
  const publisher = new MpvStatePublisher((state) => published.push(state));
  const base = {
    position: 0,
    bufferedSeconds: 0,
    downloadBytesPerSecond: 0,
    loading: true,
    paused: false,
    error: null,
  };
  publisher.push(base);
  for (let i = 1; i <= 100; i++)
    publisher.push({ ...base, position: i, bufferedSeconds: i });
  assert.equal(published.length, 1);
  t.mock.timers.tick(100);
  assert.equal(published.length, 2);
  assert.equal(published[1].position, 100);
  publisher.push({ ...base, position: 101, loading: false });
  assert.equal(published.length, 3);
  publisher.push({ ...base, position: 102, loading: false, paused: true });
  assert.equal(published.length, 4);
  publisher.push({ ...base, position: 103, loading: false, paused: true });
  publisher.dispose();
  t.mock.timers.tick(100);
  assert.equal(published.length, 4);
});

test("manifest probing forwards cancellation to the guarded transport", async () => {
  const controller = new AbortController();
  const pending = probePlayableStream(
    {
      server: "One",
      headers: {},
      videoSources: [
        {
          type: "hls",
          quality: "1080p",
          url: "https://cdn.example/video.m3u8",
          subtitles: [],
        },
      ],
    },
    async (_input, signal) => {
      assert.equal(signal, controller.signal);
      return new Promise((_resolve, reject) =>
        signal.addEventListener("abort", () => reject(signal.reason), {
          once: true,
        }),
      );
    },
    controller.signal,
  );
  controller.abort();
  await assert.rejects(pending, { name: "AbortError" });
});

test("repeated short cache stalls recover in Auto without waiting for one twelve-second stall", async (t) => {
  let attempts = 0;
  const { session, connection } = await sessionFixture(t, true, async () => {
    attempts++;
    return {
      playback: { ...remote, url: "https://cdn.example/hd-mirror.m3u8" },
      lowerQuality: false,
    };
  });
  t.mock.timers.enable({ apis: ["Date", "setTimeout"] });
  connection.emit({ event: "playback-restart" });
  const buffering = (data) =>
    connection.emit({
      event: "property-change",
      name: "paused-for-cache",
      data,
    });
  for (let i = 0; i < 2; i++) {
    buffering(true);
    t.mock.timers.tick(2200);
    buffering(false);
    connection.emit({
      event: "property-change",
      name: "time-pos",
      data: 44 + i * 2,
    });
    t.mock.timers.tick(2000);
  }
  buffering(true);
  t.mock.timers.tick(1599);
  await settle();
  assert.equal(attempts, 0);
  t.mock.timers.tick(2);
  await settle();
  assert.equal(attempts, 1);
  assert.equal(
    connection.writes.filter((row) => row[0] === "loadfile").length,
    2,
  );
  assert.ok(
    connection.writes.some(
      (row) => row[0] === "loadfile" && row[1].includes("hd-mirror"),
    ),
  );
  assert.ok(
    connection.writes.some(
      (row) => row[1] === "options/start" && row[2] === "46",
    ),
  );
  assert.equal(
    connection.writes
      .filter((row) => row[1] === "options/hls-bitrate")
      .at(-1)[2],
    8000000,
  );
});

test("manual choices, seeking, pauses and advancing cache flags do not trigger recurring-stall recovery", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"] });
  let attempts = 0;
  const fallback = async () => {
    attempts++;
    return { playback: remote, lowerQuality: false };
  };
  const manual = await sessionFixture(t, false, fallback);
  manual.connection.emit({ event: "playback-restart" });
  const events = (connection, count, advance = false) => {
    for (let i = 0; i < count; i++) {
      connection.emit({
        event: "property-change",
        name: "paused-for-cache",
        data: true,
      });
      t.mock.timers.tick(2200);
      if (advance)
        connection.emit({
          event: "property-change",
          name: "time-pos",
          data: 50 + i * 3,
        });
      connection.emit({
        event: "property-change",
        name: "paused-for-cache",
        data: false,
      });
    }
  };
  events(manual.connection, 4);
  assert.equal(attempts, 0);
  const auto = await sessionFixture(t, true, fallback);
  auto.connection.emit({ event: "playback-restart" });
  events(auto.connection, 2);
  await auto.session.seek(80);
  events(auto.connection, 1);
  auto.connection.emit({ event: "property-change", name: "pause", data: true });
  auto.connection.emit({
    event: "property-change",
    name: "pause",
    data: false,
  });
  events(auto.connection, 1);
  events(auto.connection, 4, true);
  await settle();
  assert.equal(attempts, 0);
});

test("final recovery picks an actually lighter rendition when initial Auto already selected 720p", async () => {
  const rows = [720, 480].map((height) => ({
    key: String(height),
    label: height + "p",
    server: "One",
    playback: { ...remote, url: "https://cdn.example/" + height + ".mp4" },
  }));
  const locator = registerDeferredVariants(async () => rows);
  const initial = await resolveRemotePlayback(locator);
  assert.match(initial.url, /720/);
  const next = await createRemoteRecovery(locator, initial)();
  assert.match(next.playback.url, /480/);
  assert.equal(next.lowerQuality, true);
});

test("recurring-stall recovery can finish after playback resumes, but pause/resume or seek cancels its pending result", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"] });
  for (const action of ["continue", "pause-resume", "seek", "finish"]) {
    let release;
    const { session, connection } = await sessionFixture(
      t,
      true,
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    connection.emit({ event: "playback-restart" });
    const buffer = (data) =>
      connection.emit({
        event: "property-change",
        name: "paused-for-cache",
        data,
      });
    for (let i = 0; i < 2; i++) {
      buffer(true);
      t.mock.timers.tick(2200);
      buffer(false);
    }
    buffer(true);
    t.mock.timers.tick(1601);
    await settle();
    assert.equal(typeof release, "function");
    buffer(false);
    connection.emit({ event: "property-change", name: "time-pos", data: 55 });
    if (action === "pause-resume") {
      connection.emit({ event: "property-change", name: "pause", data: true });
      connection.emit({ event: "property-change", name: "pause", data: false });
    }
    if (action === "seek") await session.seek(70);
    if (action === "finish")
      connection.emit({ event: "end-file", reason: "eof" });
    release({
      playback: { ...remote, url: "https://cdn.example/mirror-HD.m3u8" },
      lowerQuality: false,
    });
    await settle();
    assert.equal(
      connection.writes.filter((row) => row[0] === "loadfile").length,
      action === "continue" ? 2 : 1,
    );
    if (action === "continue")
      assert.equal(
        connection.writes.filter((row) => row[1] === "options/start").at(-1)[2],
        "55",
      );
    assert.equal(session.state.error, null);
    await session.stop();
  }
});

test("old short stalls expire, and an advancing stale cache flag clears the recurring budget", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"] });
  let calls = 0;
  const { session, connection } = await sessionFixture(t, true, async () => {
    calls++;
    return { playback: remote, lowerQuality: false };
  });
  connection.emit({ event: "playback-restart" });
  const buffer = (data) =>
    connection.emit({
      event: "property-change",
      name: "paused-for-cache",
      data,
    });
  for (let i = 0; i < 2; i++) {
    buffer(true);
    t.mock.timers.tick(2200);
    buffer(false);
  }
  t.mock.timers.tick(60001);
  buffer(true);
  t.mock.timers.tick(2200);
  buffer(false);
  await settle();
  assert.equal(calls, 0);
  buffer(true);
  t.mock.timers.tick(2200);
  buffer(false);
  buffer(true);
  t.mock.timers.tick(1599);
  connection.emit({ event: "property-change", name: "time-pos", data: 50 });
  t.mock.timers.tick(2);
  await settle();
  for (let i = 0; i < 14; i++) {
    connection.emit({
      event: "property-change",
      name: "time-pos",
      data: 51 + i,
    });
    t.mock.timers.tick(1000);
  }
  await settle();
  assert.equal(calls, 0);
});

test("aging pauses cannot trigger a stale short timer, while the continuous deadline is retained", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"] });
  let calls = 0;
  const { connection } = await sessionFixture(t, true, async () => {
    calls++;
    return { playback: remote, lowerQuality: false };
  });
  connection.emit({ event: "playback-restart" });
  const buffer = (data) =>
    connection.emit({
      event: "property-change",
      name: "paused-for-cache",
      data,
    });
  for (let i = 0; i < 2; i++) {
    buffer(true);
    t.mock.timers.tick(2200);
    buffer(false);
  }
  t.mock.timers.tick(55000);
  buffer(true);
  for (let i = 0; i < 11; i++) {
    t.mock.timers.tick(1000);
    await settle();
    assert.equal(calls, 0);
  }
  t.mock.timers.tick(1001);
  await settle();
  assert.equal(calls, 1);
});

const loads = (connection) =>
  connection.writes.filter((row) => row[0] === "loadfile").map((row) => row[1]);
async function openingFixture(t, automatic = true, fallback) {
  // The clock is held from before the file opens, unlike in sessionFixture.
  const session = new MpvSession();
  await session.start(
    { getNativeWindowHandle: () => Buffer.alloc(8) },
    { mpvPath: process.execPath },
  );
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  await session.load(remote.url, 300, remote, automatic, false, fallback);
  const connection = globalThis.fixtureConnection;
  connection.emit({ event: "property-change", name: "pause", data: false });
  await settle();
  t.after(() => session.stop());
  return { session, connection };
}
const mirror = (n, retry) => ({
  playback: { ...remote, url: `https://cdn.example/mirror-${n}.m3u8` },
  lowerQuality: false,
  retry,
});
test("a server that never gets to a picture is replaced once, keeps the resume point, then times out", async (t) => {
  const { session, connection } = await openingFixture(t, true, async () =>
    mirror(1, async () => mirror(2)),
  );
  connection.emit({
    event: "property-change",
    name: "cache-speed",
    data: 4096,
  });
  t.mock.timers.tick(19_000);
  await settle();
  assert.equal(loads(connection).length, 1);
  t.mock.timers.tick(1_500);
  await settle();
  assert.match(loads(connection).at(-1), /mirror-1/);
  assert.deepEqual(
    connection.writes.filter((row) => row[1] === "options/start").at(-1),
    ["set", "options/start", "300"],
  );
  t.mock.timers.tick(20_100);
  await settle();
  assert.match(loads(connection).at(-1), /mirror-2/);
  assert.equal(session.state.error, null);
  t.mock.timers.tick(5_000);
  await settle();
  assert.match(session.state.error, /timed out/);
  assert.equal(session.state.loading, false);
  assert.equal(loads(connection).length, 3);
  assert.ok(connection.writes.some((row) => row[0] === "stop"));
  t.mock.timers.tick(120_000);
  await settle();
  assert.equal(loads(connection).length, 3);
});
test("opening ends the wait once there is a picture, and a hand-picked quality is only timed out", async (t) => {
  const { session, connection } = await openingFixture(t, false);
  t.mock.timers.tick(44_000);
  await settle();
  assert.equal(session.state.loading, true);
  t.mock.timers.tick(1_500);
  await settle();
  assert.match(session.state.error, /timed out/);
  assert.equal(loads(connection).length, 1);
  await session.load(remote.url, 0, remote, true, false);
  connection.emit({ event: "playback-restart" });
  t.mock.timers.tick(120_000);
  await settle();
  assert.equal(session.state.error, null);
  assert.equal(loads(connection).length, 2);
  // Files on this computer have no limit.
  await session.load("owned.mkv", 0);
  t.mock.timers.tick(120_000);
  await settle();
  assert.equal(session.state.error, null);
});
test("a large file arriving quickly is not taken for a slow server", async (t) => {
  const { session, connection } = await openingFixture(t, true, async () =>
    mirror(1),
  );
  connection.emit({
    event: "property-change",
    name: "cache-speed",
    data: 2_000_000,
  });
  t.mock.timers.tick(21_000);
  await settle();
  connection.emit({ event: "playback-restart" });
  assert.equal(loads(connection).length, 1);
  assert.equal(session.state.loading, false);
});
test("searching for another server counts towards the limit, and its late answer is dropped", async (t) => {
  let answer;
  const { session, connection } = await openingFixture(
    t,
    true,
    () => new Promise((done) => (answer = done)),
  );
  t.mock.timers.tick(20_100);
  await settle();
  t.mock.timers.tick(25_000);
  await settle();
  assert.match(session.state.error, /timed out/);
  answer(mirror(1));
  await settle();
  assert.equal(loads(connection).length, 1);
});
