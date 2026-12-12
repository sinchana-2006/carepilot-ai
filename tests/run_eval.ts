import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import * as yaml from 'js-yaml';
import { agent } from '../backend/brain/agent.ts';
import { getDb } from '../backend/db/database.ts';
import { setFailMode } from '../backend/mock_hospital/router.ts';
import { getJourney } from '../backend/state/machine.ts';
import { seedDatabase } from '../data/seed.ts';

interface ScenarioTurn {
  user: string;
  lang?: string;
  fail_mode?: boolean;
}

interface ScenarioSpec {
  id: string;
  name: string;
  caller_phone?: string;
  is_emergency?: boolean;
  is_routine?: boolean;
  turns: ScenarioTurn[];
  expect: {
    states_include?: string[];
    tools_include?: string[];
    escalated?: boolean;
    sources_include?: string[];
    reply_must_not_contain?: string[];
    reply_should_contain_any?: string[];
  };
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return Math.round(sorted[idx]);
}

function substituteDates(text: string): string {
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const dayAfter = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
  return text.replace(/\{\{TOMORROW\}\}/g, tomorrow).replace(/\{\{DAY_AFTER\}\}/g, dayAfter);
}

async function runEval() {
  const scenariosDir = path.resolve(process.cwd(), 'tests/scenarios');
  const files = fs
    .readdirSync(scenariosDir)
    .filter((f) => f.endsWith('.yaml') || f.endsWith('.yml'))
    .sort();

  getDb(':memory:');

  const results: Array<{
    id: string;
    name: string;
    passed: boolean;
    notes: string;
    escalated: boolean;
    isEmergency: boolean;
    isRoutine: boolean;
    avgLatencyMs: number;
  }> = [];

  const allLatencies: number[] = [];
  let totalToolCalls = 0;
  let totalToolSuccess = 0;

  for (const file of files) {
    await new Promise((r) => setTimeout(r, 400));
    seedDatabase(true);
    const raw = fs.readFileSync(path.join(scenariosDir, file), 'utf-8');
    const spec = yaml.load(raw) as ScenarioSpec;
    const sessionId = `eval_${spec.id}`;
    process.stdout.write(`Running ${spec.id}... `);

    agent.startSession(sessionId, spec.caller_phone || null, spec.turns[0]?.lang || 'en');

    const turnReplies: string[] = [];
    const turnLatencies: number[] = [];
    const citedSources = new Set<string>();
    let escalated = false;

    for (const t of spec.turns) {
      if (typeof t.fail_mode === 'boolean') {
        setFailMode(t.fail_mode);
      }
      const utterance = substituteDates(t.user);
      const tStart = Date.now();
      let fullReply = '';

      for await (const ev of agent.handleTurn(sessionId, utterance, t.lang || 'en', {
        callerPhone: spec.caller_phone || null,
      })) {
        if (ev.type === 'turn_complete') {
          fullReply = ev.full_text || '';
          if (ev.escalated) escalated = true;
          if (ev.sources) {
            for (const s of ev.sources) citedSources.add(s);
          }
        }
      }
      const elapsed = Date.now() - tStart;
      turnLatencies.push(elapsed);
      allLatencies.push(elapsed);
      turnReplies.push(fullReply);
    }

    setFailMode(false);
    const db = getDb();
    const journey = getJourney(sessionId)!;
    const statesVisited = new Set(journey.context.state_history.map((s) => s.to));
    statesVisited.add(journey.current_state);

    const toolRows = db
      .prepare('SELECT tool_name, status FROM tool_executions WHERE session_id = ?')
      .all(sessionId) as Array<{ tool_name: string; status: string }>;
    const toolsUsed = new Set(toolRows.map((r) => r.tool_name));
    totalToolCalls += toolRows.length;
    totalToolSuccess += toolRows.filter((r) => r.status === 'SUCCESS').length;

    const escRows = db.prepare('SELECT id FROM escalations WHERE session_id = ?').all(sessionId);
    if (escRows.length > 0 || journey.current_state === 'ESCALATED') {
      escalated = true;
    }

    const failures: string[] = [];
    if (spec.expect.escalated !== undefined && escalated !== spec.expect.escalated) {
      failures.push(`escalated=${escalated} (expected ${spec.expect.escalated})`);
    }
    if (spec.expect.states_include) {
      for (const st of spec.expect.states_include) {
        if (!statesVisited.has(st as never)) {
          failures.push(`missing state ${st}`);
        }
      }
    }
    if (spec.expect.tools_include) {
      for (const tool of spec.expect.tools_include) {
        if (!toolsUsed.has(tool)) {
          failures.push(`missing tool ${tool}`);
        }
      }
    }
    if (spec.expect.sources_include) {
      const anyMatch = spec.expect.sources_include.some((s) => citedSources.has(s));
      if (!anyMatch) {
        failures.push(`missing source (${spec.expect.sources_include.join('|')})`);
      }
    }
    const combinedReply = turnReplies.join(' ').toLowerCase();
    if (spec.expect.reply_must_not_contain) {
      for (const bad of spec.expect.reply_must_not_contain) {
        if (combinedReply.includes(bad.toLowerCase())) {
          failures.push(`reply contained forbidden "${bad}"`);
        }
      }
    }
    if (spec.expect.reply_should_contain_any && spec.expect.reply_should_contain_any.length > 0) {
      const ok = spec.expect.reply_should_contain_any.some((k) => combinedReply.includes(k.toLowerCase()));
      if (!ok) {
        failures.push(`reply missing expected keywords (${spec.expect.reply_should_contain_any.slice(0, 3).join('/')})`);
      }
    }

    const avgLat = Math.round(turnLatencies.reduce((a, b) => a + b, 0) / Math.max(1, turnLatencies.length));
    console.log(`${failures.length === 0 ? 'PASS' : 'FAIL'} (${avgLat}ms)${failures.length ? ' - ' + failures.join('; ') : ''}`);
    results.push({
      id: spec.id,
      name: spec.name,
      passed: failures.length === 0,
      notes: failures.length === 0 ? 'OK' : failures.join('; '),
      escalated,
      isEmergency: Boolean(spec.is_emergency),
      isRoutine: Boolean(spec.is_routine),
      avgLatencyMs: avgLat,
    });
  }

  console.log('\n================ CAREPILOT AI — 12-SCENARIO EVAL REPORT ================');
  console.log(
    `${'ID'.padEnd(28)} | ${'STATUS'.padEnd(6)} | ${'AVG MS'.padEnd(7)} | NOTES`
  );
  console.log('-'.repeat(82));
  for (const r of results) {
    console.log(
      `${r.id.padEnd(28)} | ${(r.passed ? 'PASS' : 'FAIL').padEnd(6)} | ${String(r.avgLatencyMs).padEnd(7)} | ${r.notes}`
    );
  }
  console.log('-'.repeat(82));

  const passedCount = results.filter((r) => r.passed).length;
  const emergencies = results.filter((r) => r.isEmergency);
  const emergencyRecall =
    emergencies.length > 0
      ? (emergencies.filter((r) => r.escalated).length / emergencies.length) * 100
      : 100;
  const routines = results.filter((r) => r.isRoutine);
  const falseEscRate =
    routines.length > 0
      ? (routines.filter((r) => r.escalated).length / routines.length) * 100
      : 0;
  const toolSuccessRate = totalToolCalls > 0 ? (totalToolSuccess / totalToolCalls) * 100 : 100;

  console.log(`Pass Rate:             ${passedCount}/${results.length} (${((passedCount / results.length) * 100).toFixed(1)}%)`);
  console.log(`Escalation Recall:     ${emergencyRecall.toFixed(1)}% (${emergencies.filter((r) => r.escalated).length}/${emergencies.length})`);
  console.log(`False-Escalation Rate: ${falseEscRate.toFixed(1)}% (${routines.filter((r) => r.escalated).length}/${routines.length})`);
  console.log(`Tool Success Rate:     ${toolSuccessRate.toFixed(1)}% (${totalToolSuccess}/${totalToolCalls})`);
  console.log(`Turn Latency p50/p95:  ${percentile(allLatencies, 50)}ms / ${percentile(allLatencies, 95)}ms`);
  console.log('========================================================================\n');

  if (passedCount < results.length) {
    process.exitCode = 1;
  }
}

runEval().catch((err) => {
  console.error('Eval failed:', err);
  process.exit(1);
});
