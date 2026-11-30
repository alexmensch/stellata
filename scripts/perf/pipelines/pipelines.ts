// Boots every canon vantage and fails on any renderer diagnostic. README.md.

import { chromium, type Browser } from 'playwright';
import {
  BootError, DEFAULT_CHROME_ARGS, SettleTimeout, probeAdapters, visitSettled,
} from '../page-protocol';
import { BROWSER_CHANNEL, softwareRenderer } from '../run-pure';
import { SCENARIOS, SCENARIO_NAMES, scenarioUrl, type ScenarioName } from '../scenarios';
import {
  PIPELINE_VIEWPORT, SOFTWARE_ADAPTER_ARGS, describeOutcome, isRendererDiagnostic, judgeVisit,
  pageErrorDiagnostic, parsePipelinesArgs, pipelineExitCode, type PipelinesArgs, type VisitOutcome, type VisitResult,
} from './pipelines-pure';

async function visit(
  browser: Browser,
  args: PipelinesArgs,
  scenario: ScenarioName,
): Promise<VisitOutcome> {
  const diagnostics: string[] = [];
  try {
    return await visitSettled(
      browser, scenarioUrl(args.url, SCENARIOS[scenario].blob),
      {
        viewport: PIPELINE_VIEWPORT,
        beforeBoot: (page) => {
          page.on('console', (m) => {
            if (isRendererDiagnostic(m.type(), m.text())) diagnostics.push(m.text());
          });
          page.on('pageerror', (error) => { diagnostics.push(pageErrorDiagnostic(error.message)); });
        },
      },
      // The probe comes after the settle, so every pipeline the vantage
      // builds has reported; its WebGL branch opens a throwaway context.
      async ({ page }) => {
        const probe = await probeAdapters(page);
        const name = [probe.webgpu?.vendor, probe.webgpu?.architecture].filter(Boolean).join(' ') || 'unknown';
        return judgeVisit(diagnostics, { name, isSoftware: softwareRenderer(probe) !== null }, args.software);
      });
  } catch (e) {
    if (e instanceof BootError || e instanceof SettleTimeout) return { kind: 'boot-failed', reason: e.message };
    throw e;
  }
}

export async function main(): Promise<number> {
  let args: PipelinesArgs;
  try {
    args = parsePipelinesArgs(process.argv.slice(2));
  } catch (e) {
    console.error(`${e instanceof Error ? e.message : String(e)}\n`
      + 'usage: pnpm run check:pipelines -- [--url http://localhost:5173] [--software]');
    return 2;
  }

  const browser = await chromium.launch({
    channel: BROWSER_CHANNEL,
    headless: true,
    args: [...DEFAULT_CHROME_ARGS, ...(args.software ? SOFTWARE_ADAPTER_ARGS : [])],
  });
  const results: VisitResult[] = [];
  try {
    for (const scenario of SCENARIO_NAMES) {
      const result = { scenario, outcome: await visit(browser, args, scenario) };
      console.log(describeOutcome(result));
      results.push(result);
    }
  } finally {
    await browser.close();
  }
  return pipelineExitCode(results);
}
