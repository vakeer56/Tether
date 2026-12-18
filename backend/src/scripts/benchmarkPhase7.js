import http from 'node:http';
import os from 'node:os';
import { performance } from 'node:perf_hooks';
import { createApp } from '../app.js';
import { disconnectDatabase } from '../config/db.js';
import { InventoryItem } from '../models/InventoryItem.js';
import { PHASE7_DEMO_PASSWORD, seedPhase7Database } from './seedPhase7.js';

function computeStats(samplesMs, failedCount) {
  const sorted = [...samplesMs].sort((a, b) => a - b);
  const count = sorted.length;
  const avg = count > 0 ? sorted.reduce((s, v) => s + v, 0) / count : 0;
  const median =
    count === 0
      ? 0
      : count % 2 === 1
        ? sorted[Math.floor(count / 2)]
        : (sorted[count / 2 - 1] + sorted[count / 2]) / 2;
  const p95Idx = Math.min(count - 1, Math.max(0, Math.ceil(count * 0.95) - 1));
  const p95 = count > 0 ? sorted[p95Idx] : 0;

  return {
    requests: count + failedCount,
    succeeded: count,
    failed: failedCount,
    avgMs: Number(avg.toFixed(2)),
    medianMs: Number(median.toFixed(2)),
    p95Ms: Number(p95.toFixed(2)),
  };
}

async function timedFetch(url, options = {}) {
  const t0 = performance.now();
  const res = await fetch(url, options);
  const json = await res.json().catch(() => ({}));
  const elapsedMs = performance.now() - t0;
  return { status: res.status, ok: res.ok, json, elapsedMs };
}

async function runConcurrentBatch(totalRequests, concurrency, fn) {
  const samples = [];
  let failed = 0;
  let cursor = 0;

  async function worker() {
    while (cursor < totalRequests) {
      const idx = cursor;
      cursor += 1;
      try {
        const result = await fn(idx);
        if (result.ok) {
          samples.push(result.elapsedMs);
        } else {
          failed += 1;
        }
      } catch {
        failed += 1;
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, totalRequests) }, () => worker()));
  return computeStats(samples, failed);
}

async function runBenchmark() {
  const seedSummary = await seedPhase7Database({ disconnect: false });
  const app = createApp();
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // Prepare authenticated tokens & baseline confirmed emergency request
    const loginA = await timedFetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: seedSummary.factoryAEmail, password: PHASE7_DEMO_PASSWORD }),
    });
    const tokenA = loginA.json.data.token;

    const loginB = await timedFetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: seedSummary.factoryBEmail, password: PHASE7_DEMO_PASSWORD }),
    });
    const tokenB = loginB.json.data.token;
    const orgBId = loginB.json.data.user.organizationId?._id || loginB.json.data.user.organizationId;

    // Create and confirm an emergency request for matching/supplier/timeline benchmarks
    const reqRes = await timedFetch(`${baseUrl}/api/emergency-requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        machineName: 'VMC-850 CNC',
        breakdownDescription: 'Need SKF 6205-2RS1 bearing for spindle benchmark',
        quantity: 1,
        urgency: 'critical',
        maximumDistanceKm: 50,
        hourlyDowntimeCost: 15000,
      }),
    });
    const reqId = reqRes.json.data.request._id;

    await timedFetch(`${baseUrl}/api/emergency-requests/${reqId}/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        componentName: 'Deep Groove Ball Bearing 6205-2RS1',
        category: 'Bearing',
        manufacturer: 'SKF',
        partNumber: '6205-2RS1',
        quantity: 1,
        specifications: {
          innerDiameter: '25 mm',
          outerDiameter: '52 mm',
          width: '15 mm',
          sealType: '2RS1',
        },
      }),
    });

    // 1. Authentication benchmark (moderate concurrency=4, 12 requests — bcrypt is intentionally CPU-bound)
    const authStats = await runConcurrentBatch(12, 4, () =>
      timedFetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: seedSummary.factoryAEmail, password: PHASE7_DEMO_PASSWORD }),
      })
    );

    // 2. Inventory search benchmark (30 requests, concurrency=6)
    const invSearchStats = await runConcurrentBatch(30, 6, () =>
      timedFetch(`${baseUrl}/api/inventory?search=6205&category=Bearing&page=1&limit=20`, {
        headers: { Authorization: `Bearer ${tokenB}` },
      })
    );

    // 3. Component matching benchmark (15 sequential requests on same emergency request)
    const matchingStats = await runConcurrentBatch(15, 1, () =>
      timedFetch(`${baseUrl}/api/emergency-requests/${reqId}/matches`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
        body: JSON.stringify({ radiusKm: 50 }),
      })
    );

    // 4. Supplier discovery & ranking benchmark (30 requests, concurrency=6)
    const supplierStats = await runConcurrentBatch(30, 6, () =>
      timedFetch(`${baseUrl}/api/emergency-requests/${reqId}/suppliers?radiusKm=50&sortBy=matchScore`, {
        headers: { Authorization: `Bearer ${tokenA}` },
      })
    );

    // Fetch Factory B's matchResultId for reservation & lending benchmarks
    const supData = await timedFetch(
      `${baseUrl}/api/emergency-requests/${reqId}/suppliers?radiusKm=50`,
      { headers: { Authorization: `Bearer ${tokenA}` } }
    );
    const factoryBMatch = supData.json.data.suppliers.find(
      (s) => s.supplierOrganizationId === orgBId && s.component?.partNumber === '6205-2RS1'
    );

    // Give Factory B sufficient stock for sequential reservation+lending benchmark cycles
    await InventoryItem.updateOne(
      { _id: factoryBMatch.inventoryItemId },
      { $set: { quantity: 50, reservedQuantity: 0, minimumSafetyStock: 2 } }
    );

    // 5 & 6. Reservation creation & Lending agreement creation benchmarks (10 sequential clean cycles)
    const resvSamples = [];
    let resvFailed = 0;
    const lendingSamples = [];
    let lendingFailed = 0;

    for (let i = 0; i < 10; i += 1) {
      // Create a fresh reservation
      const rCreate = await timedFetch(`${baseUrl}/api/reservations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
        body: JSON.stringify({
          emergencyRequestId: reqId,
          matchResultId: factoryBMatch.matchResultId,
          requestedQuantity: 1,
          reservationType: 'lending_candidate',
        }),
      });
      if (!rCreate.ok) {
        resvFailed += 1;
        continue;
      }
      resvSamples.push(rCreate.elapsedMs);
      const rId = rCreate.json.data.reservation._id;

      // Confirm stock & accept so we can benchmark lending agreement creation
      await fetch(`${baseUrl}/api/reservations/${rId}/confirm-stock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenB}` },
        body: JSON.stringify({ isAvailable: true, confirmedAvailableQuantity: 40 }),
      });
      await fetch(`${baseUrl}/api/reservations/${rId}/accept`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenB}` },
        body: JSON.stringify({ message: 'Benchmark accept' }),
      });

      const lCreate = await timedFetch(`${baseUrl}/api/lending-agreements`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
        body: JSON.stringify({
          reservationId: rId,
          replacementDeadline: new Date(Date.now() + 7 * 24 * 3_600_000).toISOString(),
        }),
      });
      if (lCreate.ok) {
        lendingSamples.push(lCreate.elapsedMs);
        const agId = lCreate.json.data.agreement._id;
        // Cancel agreement & reservation to keep subsequent iterations clean
        await fetch(`${baseUrl}/api/lending-agreements/${agId}/cancel`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
          body: JSON.stringify({ reason: 'Benchmark cleanup' }),
        });
      } else {
        lendingFailed += 1;
      }
      await fetch(`${baseUrl}/api/reservations/${rId}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
        body: JSON.stringify({ reason: 'Benchmark cleanup' }),
      });
    }

    const resvStats = computeStats(resvSamples, resvFailed);
    const lendingStats = computeStats(lendingSamples, lendingFailed);

    // 7. Timeline retrieval benchmark (30 requests, concurrency=6)
    const timelineStats = await runConcurrentBatch(30, 6, () =>
      timedFetch(`${baseUrl}/api/emergency-requests/${reqId}/timeline`, {
        headers: { Authorization: `Bearer ${tokenA}` },
      })
    );

    // 8. Dashboard summary benchmark (30 requests, concurrency=6)
    const dashboardStats = await runConcurrentBatch(30, 6, () =>
      timedFetch(`${baseUrl}/api/dashboard/summary`, {
        headers: { Authorization: `Bearer ${tokenA}` },
      })
    );

    // 9. Separate AI provider / FastAPI latency probe (1 controlled call, avoids excessive Gemini usage)
    const aiProbe = await timedFetch(`${baseUrl}/health/readiness`);

    const report = {
      benchmarkNote: 'Controlled local benchmark on isolated Phase 7 demo dataset (not production-scale SLA).',
      environment: {
        nodeVersion: process.version,
        platform: `${os.platform()} ${os.release()}`,
        cpuCount: os.cpus().length,
        database: seedSummary.database,
      },
      datasetSize: {
        organizations: seedSummary.organizations.total,
        inventoryRecords: seedSummary.inventoryRecords,
      },
      results: {
        authentication: authStats,
        inventorySearch: invSearchStats,
        componentMatching: matchingStats,
        supplierRanking: supplierStats,
        reservationCreation: resvStats,
        lendingAgreementCreation: lendingStats,
        timelineRetrieval: timelineStats,
        dashboardSummary: dashboardStats,
      },
      aiDependencyCheck: {
        readinessLatencyMs: Number(aiProbe.elapsedMs.toFixed(2)),
        aiService: aiProbe.json?.dependencies?.aiService || null,
      },
    };

    console.log(JSON.stringify(report, null, 2));
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await disconnectDatabase();
  }
}

runBenchmark().catch((err) => {
  console.error('Phase 7 Benchmark failed:', err);
  process.exit(1);
});
