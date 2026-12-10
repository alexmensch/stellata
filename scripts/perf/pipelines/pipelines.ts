// Boots every canon vantage and fails on any renderer diagnostic. README.md.

import { chromium, type Browser } from 'playwright';
import {
  BootError, DEFAULT_CHROME_ARGS, SettleTimeout, drainDevice, probeAdapters, unreachableUrl, visitSettled,
} from '../page-protocol';
import { BROWSER_CHANNEL } from '../run-pure';
import { SCENARIOS, SCENARIO_NAMES, scenarioUrl, type ScenarioName } from '../scenarios';
import {
  PIPELINE_VIEWPORT, SOFTWARE_ADAPTER_ARGS, bootFailed, describeOutcome, isRendererDiagnostic, judgeVisit,
  pageErrorDiagnostic, parsePipelinesArgs, pipelineExitCode, type PipelinesArgs, type VisitOutcome, type VisitResult,
} from './pipelines-pure';

async function visit(
  browser: Browser,
  args: PipelinesArgs,
  scenario: ScenarioName,
): Promise<VisitOutcome> {
  const diagnostics: string[] = [];
  const consoleLines: string[] = [];
  try {
    return await visitSettled(
      browser, scenarioUrl(args.url, SCENARIOS[scenario].blob),
      {
        viewport: PIPELINE_VIEWPORT,
        beforeBoot: (page) => {
          page.on('console', (m) => {
            consoleLines.push(`[${m.type()}] ${m.text()}`);
            if (isRendererDiagnostic(m.type(), m.text())) diagnostics.push(m.text());
          });
          page.on('pageerror', (error) => { diagnostics.push(pageErrorDiagnostic(error.message)); });
        },
      },
      async ({ page }) => {
        await drainDevice(page);
        return judgeVisit(diagnostics, await probeAdapters(page), args.software);
      });
  } catch (e) {
    if (e instanceof BootError || e instanceof SettleTimeout) return bootFailed(e.message, consoleLines);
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
  const down = await unreachableUrl(args.url);
  if (down !== null) {
    console.error(`check:pipelines: ${down}`);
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
