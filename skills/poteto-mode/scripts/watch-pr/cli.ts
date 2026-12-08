import { setTimeout as delay } from "node:timers/promises";
import {
  GhGitHubReader,
  WatcherQueryError,
  discoverStack,
  resolveContext,
} from "./github.ts";
import {
  runQueued,
  runSimple,
  statusQueryVerdict,
  verdictFactory,
  type WatchClock,
} from "./policy.ts";
import { renderJson, renderPretty } from "./render.ts";
import type * as T from "./types.ts";
import { nonEmpty, parsePrNumber } from "./types.ts";

export interface CliOptions {
  readonly owner: string | null;
  readonly repo: string | null;
  readonly pr: T.PrNumber | null;
  readonly mode: T.WatchMode;
  readonly stackPrs: readonly T.PrNumber[];
  readonly statusOnly: boolean;
  readonly pretty: boolean;
  readonly polling: T.PollingOptions;
}

// Raised for every usage problem. `parseArgs` reports the message itself and
// `main` maps a nonzero exit to EX_USAGE (64), matching the CLI contract.
class UsageError extends Error {
  readonly exitCode: number;

  constructor(message: string, exitCode = 1) {
    super(message);
    this.name = "UsageError";
    this.exitCode = exitCode;
  }
}

// Raised by the value parsers; `parseArgs` rewrites it into the same
// "option '<flag>' argument '<value>' is invalid. <reason>" shape as before.
class InvalidArgumentError extends Error {}

function positiveNumber(value: string): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0)
    throw new InvalidArgumentError("must be greater than zero");
  return parsed;
}

function nonNegativeNumber(value: string): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0)
    throw new InvalidArgumentError("must be zero or greater");
  return parsed;
}

function positiveInteger(value: string): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0)
    throw new InvalidArgumentError("must be a positive integer");
  return parsed;
}

function prNumber(value: string): T.PrNumber {
  try {
    return parsePrNumber(Number(value.replace(/^#/, "")));
  } catch {
    throw new InvalidArgumentError("must be a positive integer");
  }
}

function stackPrList(value: string): T.NonEmpty<T.PrNumber> {
  const numbers = value.split(",").map((part) => prNumber(part.trim()));
  if (new Set(numbers).size !== numbers.length)
    throw new InvalidArgumentError("contains a duplicate PR");
  const parsed = nonEmpty(numbers);
  if (parsed === null) throw new InvalidArgumentError("cannot be empty");
  return parsed;
}

// The option table: value-taking flags carry their value hint, so missing and
// invalid arguments can name the flag exactly as the usage text does.
const HINTS: Readonly<Record<string, string>> = {
  "--owner": "<owner>",
  "--repo": "<repo>",
  "--pr": "<number>",
  "--stack-prs": "<n,...>",
  "--interval": "<seconds>",
  "--sweep-interval": "<seconds>",
  "--timeout": "<seconds>",
  "--max-query-errors": "<count>",
};

const BOOLEANS = new Set([
  "--stack",
  "--queued-stack",
  "--status-only",
  "--allow-draft",
  "--pretty",
]);

function helpText(): string {
  return [
    "Usage: watch-pr [options]",
    "",
    "Watch one pull request, a connected stack, or an immutable queued stack.",
    "JSON (NDJSON while polling) is the default; --pretty renders human text.",
    "",
    "Options:",
    "  --owner <owner>              GitHub repository owner",
    "  --repo <repo>                GitHub repository name",
    "  --pr <number>                pull request number",
    "  --stack                      watch the connected open stack",
    "  --queued-stack               watch the captured stack until all PRs merge",
    "  --stack-prs <n,...>          frozen bottom-to-top queue (queued mode only)",
    "  --interval <seconds>         poll interval (default: 60)",
    "  --sweep-interval <seconds>   whole-stack sweep interval (default: 300)",
    "  --timeout <seconds>          deadline; 0 disables it (default: 0)",
    "  --max-query-errors <count>   consecutive query-error budget (default: 5)",
    "  --status-only                print one status table and exit 0",
    "  --allow-draft                do not treat a draft as a merge gate",
    "  --pretty                     render human text instead of JSON",
    "  -h, --help                   display help for command",
    "",
  ].join("\n");
}

interface RawOptions {
  owner?: string;
  repo?: string;
  pr?: T.PrNumber;
  stack: boolean;
  queuedStack: boolean;
  stackPrs?: T.NonEmpty<T.PrNumber>;
  interval: number;
  sweepInterval: number;
  timeout: number;
  maxQueryErrors: number;
  statusOnly: boolean;
  allowDraft: boolean;
  pretty: boolean;
}

export function parseArgs(
  argv: readonly string[],
  io: Pick<CliRuntime, "stdout" | "stderr">
): CliOptions {
  const raw: RawOptions = {
    stack: false,
    queuedStack: false,
    interval: 60,
    sweepInterval: 300,
    timeout: 0,
    maxQueryErrors: 5,
    statusOnly: false,
    allowDraft: false,
    pretty: false,
  };

  const fail = (message: string): never => {
    io.stderr(`${message}\n`);
    throw new UsageError(message);
  };

  const assign = (name: string, value: string): void => {
    try {
      switch (name) {
        case "--owner":
          raw.owner = value;
          return;
        case "--repo":
          raw.repo = value;
          return;
        case "--pr":
          raw.pr = prNumber(value);
          return;
        case "--stack-prs":
          raw.stackPrs = stackPrList(value);
          return;
        case "--interval":
          raw.interval = positiveNumber(value);
          return;
        case "--sweep-interval":
          raw.sweepInterval = positiveNumber(value);
          return;
        case "--timeout":
          raw.timeout = nonNegativeNumber(value);
          return;
        case "--max-query-errors":
          raw.maxQueryErrors = positiveInteger(value);
          return;
        default:
          return;
      }
    } catch (error) {
      if (!(error instanceof InvalidArgumentError)) throw error;
      fail(
        `error: option '${name} ${HINTS[name]}' argument '${value}' is invalid. ${error.message}`
      );
    }
  };

  let index = 0;
  while (index < argv.length) {
    const token = argv[index++];
    if (token === "-h" || token === "--help") {
      io.stdout(helpText());
      throw new UsageError("", 0);
    }
    if (token === "--") {
      if (index < argv.length)
        fail(`error: unexpected argument '${argv[index]}'`);
      break;
    }

    // Support both "--flag value" and "--flag=value".
    const equals = token.startsWith("--") ? token.indexOf("=") : -1;
    const name = equals === -1 ? token : token.slice(0, equals);
    const inline = equals === -1 ? undefined : token.slice(equals + 1);
    const hint = HINTS[name];

    if (hint !== undefined) {
      const value = inline ?? argv[index++];
      if (value === undefined)
        fail(`error: option '${name} ${hint}' argument missing`);
      assign(name, value);
      continue;
    }

    if (BOOLEANS.has(name)) {
      if (inline !== undefined)
        fail(`error: option '${name}' does not allow an argument`);
      switch (name) {
        case "--stack":
          raw.stack = true;
          break;
        case "--queued-stack":
          raw.queuedStack = true;
          break;
        case "--status-only":
          raw.statusOnly = true;
          break;
        case "--allow-draft":
          raw.allowDraft = true;
          break;
        case "--pretty":
          raw.pretty = true;
          break;
      }
      continue;
    }

    fail(`error: unknown option '${name}'`);
  }

  if (raw.stack && raw.queuedStack)
    fail("error: option '--stack' cannot be used with option '--queued-stack'");
  if (raw.stackPrs !== undefined && !raw.queuedStack)
    fail("error: --stack-prs requires --queued-stack");

  return {
    owner: raw.owner ?? null,
    repo: raw.repo ?? null,
    pr: raw.pr ?? null,
    mode: raw.queuedStack ? "queued-stack" : raw.stack ? "stack" : "single",
    stackPrs: raw.stackPrs ?? [],
    statusOnly: raw.statusOnly,
    pretty: raw.pretty,
    polling: {
      interval: raw.interval,
      sweepInterval: raw.sweepInterval,
      timeout: raw.timeout,
      maxQueryErrors: raw.maxQueryErrors,
      allowDraft: raw.allowDraft,
    },
  };
}

export interface CliRuntime {
  readonly reader: T.GitHubReader;
  readonly clock: WatchClock;
  readonly stdout: (value: string) => void;
  readonly stderr: (value: string) => void;
}

function realRuntime(): CliRuntime {
  return {
    reader: new GhGitHubReader(),
    clock: {
      now: () => performance.now() / 1_000,
      observedAt: () => new Date().toISOString(),
      sleep: async (seconds) => {
        await delay(seconds * 1_000);
      },
    },
    stdout: (value) => process.stdout.write(value),
    stderr: (value) => process.stderr.write(value),
  };
}

export async function main(
  argv: readonly string[],
  runtime: CliRuntime = realRuntime()
): Promise<number> {
  let options: CliOptions;
  try {
    options = parseArgs(argv, runtime);
  } catch (error) {
    if (!(error instanceof UsageError)) throw error;
    return error.exitCode === 0 ? 0 : 64;
  }

  const render = options.pretty ? renderPretty : renderJson;
  const emit = (verdict: T.ProgressVerdict): void =>
    runtime.stdout(render(verdict));

  let contexts: T.NonEmpty<T.PrContext>;
  try {
    const seed = await resolveContext({
      reader: runtime.reader,
      owner: options.owner,
      repo: options.repo,
      pr: options.pr ?? options.stackPrs[0] ?? null,
    });
    contexts =
      nonEmpty(options.stackPrs.map((number) => ({ ...seed, number }))) ??
      (options.mode === "single"
        ? [seed]
        : await discoverStack(runtime.reader, seed));
  } catch (error) {
    if (!(error instanceof WatcherQueryError)) throw error;
    const verdict = statusQueryVerdict(
      verdictFactory(runtime.clock, options.mode),
      1,
      error.failure
    );
    runtime.stdout(render(verdict));
    return verdict.exitCode;
  }

  const dependencies = { reader: runtime.reader, clock: runtime.clock, emit };
  const verdict =
    options.mode === "queued-stack" && !options.statusOnly
      ? await runQueued({ dependencies, contexts, options: options.polling })
      : await runSimple({
          dependencies,
          contexts,
          mode: options.mode,
          statusOnly: options.statusOnly,
          options: options.polling,
        });
  runtime.stdout(render(verdict));
  return verdict.exitCode;
}
