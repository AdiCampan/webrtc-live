import assert from "node:assert";
import { test, afterEach } from "node:test";

import {
  buildSignalingMetricsPayload,
  countClientsByRole,
  countListenersByPlatform,
  recordBroadcasterRegistration,
  recordListenerClose,
  recordListenerIdentify,
  recordSignalingError,
  resetSignalingMetricsForTests,
} from "./signalingMetrics.js";
import { createClientSessionStore } from "./clientSessions.js";

const OPEN = 1;

afterEach(() => {
  resetSignalingMetricsForTests();
});

test("countClientsByRole separates idle, broadcaster, and listeners", () => {
  const clients = [
    {
      id: "a",
      readyState: OPEN,
      isBroadcaster: false,
      language: null,
    },
    {
      id: "b",
      readyState: OPEN,
      isBroadcaster: true,
      language: "es",
    },
    {
      id: "c",
      readyState: OPEN,
      isBroadcaster: false,
      language: "es",
      platform: "web",
    },
    {
      id: "d",
      readyState: OPEN,
      isBroadcaster: false,
      language: "en",
      platform: "android",
    },
    {
      id: "closed",
      readyState: 3,
      isBroadcaster: true,
      language: "es",
    },
  ];
  const got = countClientsByRole(clients);
  assert.deepStrictEqual(got.listenersByLanguage, { es: 1, en: 1, ro: 0 });
  assert.strictEqual(got.idle, 1);
  assert.strictEqual(got.broadcaster, 1);
  assert.strictEqual(got.listener, 2);
});

test("countListenersByPlatform includes open clients and grace sessions", () => {
  const store = createClientSessionStore();
  store.setListenerLanguage("listener-bg", "ro", "ios");

  const clients = [
    {
      id: "listener-web",
      readyState: OPEN,
      isBroadcaster: false,
      language: "es",
      platform: "web",
    },
    {
      id: "listener-unknown",
      readyState: OPEN,
      isBroadcaster: false,
      language: "en",
      platform: "smart-tv",
    },
    {
      id: "broadcaster",
      readyState: OPEN,
      isBroadcaster: true,
      language: "es",
      platform: "web",
    },
  ];

  assert.deepStrictEqual(countListenersByPlatform(clients, store, 1_800_000), {
    web: 1,
    android: 0,
    ios: 1,
    unknown: 1,
  });
});

test("countListenersByPlatform counts duplicate open listener ids once", () => {
  const clients = [
    {
      id: "same-listener",
      readyState: OPEN,
      isBroadcaster: false,
      language: "es",
      platform: "web",
    },
    {
      id: "same-listener",
      readyState: OPEN,
      isBroadcaster: false,
      language: "es",
      platform: "android",
    },
  ];

  assert.deepStrictEqual(countListenersByPlatform(clients, null, 0), {
    web: 1,
    android: 0,
    ios: 0,
    unknown: 0,
  });
});

test("buildSignalingMetricsPayload includes last error and last broadcaster registration", () => {
  recordSignalingError("unit-test failure");
  recordBroadcasterRegistration("es", "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee");

  const payload = buildSignalingMetricsPayload({
    clients: [
      {
        id: "x",
        readyState: OPEN,
        isBroadcaster: false,
        language: "es",
        platform: "android",
      },
    ],
    broadcasters: {
      es: { id: "bbbbbbbb-cccc-dddd-eeee-ffffffffffff", readyState: OPEN, broadcasterRegisteredAt: 1_700_000_000_000 },
      en: null,
      ro: null,
    },
    uptimeSeconds: 10,
    totalConnections: 3,
  });

  assert.strictEqual(payload.clientsByRole.listener, 1);
  assert.deepStrictEqual(payload.listenersByPlatform, {
    web: 0,
    android: 1,
    ios: 0,
    unknown: 0,
  });
  assert.strictEqual(payload.lastError?.message, "unit-test failure");
  assert.strictEqual(typeof payload.lastError?.at, "string");
  assert.strictEqual(
    payload.lastBroadcasterRegistration.es?.socketIdSuffix,
    "eeeeeeee"
  );
  assert.strictEqual(
    payload.activeBroadcasters.es?.socketIdSuffix,
    "ffffffff"
  );
});

function payloadStats() {
  return buildSignalingMetricsPayload({
    clients: [],
    broadcasters: { es: null, en: null, ro: null },
    uptimeSeconds: 1,
    totalConnections: 0,
  }).listenerEventsByPlatform;
}

test("listenerEventsByPlatform empieza a cero para todas las plataformas", () => {
  const stats = payloadStats();
  for (const platform of ["web", "android", "ios", "unknown"]) {
    assert.deepStrictEqual(stats[platform], {
      identifies: 0,
      reconnects: 0,
      closes: {},
    });
  }
});

test("recordListenerIdentify cuenta conexiones y reconexiones por plataforma", () => {
  recordListenerIdentify("android");
  recordListenerIdentify("android", { reconnected: true });
  recordListenerIdentify("android", { reconnected: true });
  recordListenerIdentify("ios");

  const stats = payloadStats();
  assert.strictEqual(stats.android.identifies, 3);
  assert.strictEqual(stats.android.reconnects, 2);
  assert.strictEqual(stats.ios.identifies, 1);
  assert.strictEqual(stats.ios.reconnects, 0);
});

test("recordListenerClose agrupa cierres por plataforma y motivo", () => {
  recordListenerClose("android", "abnormal_no_close_frame");
  recordListenerClose("android", "abnormal_no_close_frame");
  recordListenerClose("android", "stale_connection");
  recordListenerClose("web", "normal_closure");

  const stats = payloadStats();
  assert.deepStrictEqual(stats.android.closes, {
    abnormal_no_close_frame: 2,
    stale_connection: 1,
  });
  assert.deepStrictEqual(stats.web.closes, { normal_closure: 1 });
});

test("una plataforma desconocida se cuenta como unknown", () => {
  recordListenerIdentify("smart-tv", { reconnected: true });
  recordListenerClose(undefined, "going_away");

  const stats = payloadStats();
  assert.strictEqual(stats.unknown.identifies, 1);
  assert.strictEqual(stats.unknown.reconnects, 1);
  assert.deepStrictEqual(stats.unknown.closes, { going_away: 1 });
});

test("el snapshot es una copia: modificarlo no altera los contadores", () => {
  recordListenerClose("ios", "going_away");
  const first = payloadStats();
  first.ios.closes.going_away = 99;
  assert.strictEqual(payloadStats().ios.closes.going_away, 1);
});
