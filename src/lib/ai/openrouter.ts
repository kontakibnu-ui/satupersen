import { AI_MAX_PRICE_USD_PER_MILLION } from "@/config/plans";
import {
  ASK_SYSTEM_PROMPT,
  buildAskUserPrompt,
  buildChatUserPrompt,
  buildDailySummaryUserPrompt,
  buildGoalStepsUserPrompt,
  buildMoneyAnalysisUserPrompt,
  buildReceiptUserPrompt,
  buildReportUserPrompt,
  buildStatementUserPrompt,
  buildStudyExplanationUserPrompt,
  buildStudyReviewUserPrompt,
  buildYearlyUserPrompt,
  DAILY_SUMMARY_SYSTEM_PROMPT,
  GOAL_STEPS_SYSTEM_PROMPT,
  MONEY_ANALYSIS_SYSTEM_PROMPT,
  RECEIPT_SYSTEM_PROMPT,
  REPORT_BRIEF_SYSTEM_PROMPT,
  REPORT_FULL_SYSTEM_PROMPT,
  REPORT_YEARLY_SYSTEM_PROMPT,
  STATEMENT_SYSTEM_PROMPT,
  STUDY_EXPLANATION_SYSTEM_PROMPT,
  STUDY_REVIEW_SYSTEM_PROMPT,
  WHATSAPP_CHAT_SYSTEM_PROMPT,
  type AskPromptInput,
  type ChatTurn,
  type DailySummaryPromptInput,
  type MoneyAnalysisPromptInput,
  type ReportPromptInput,
  type StudyExplanationPromptInput,
  type StudyReviewPromptInput,
  type YearlyPromptInput,
} from "@/lib/ai/prompts";
import {
  parseAskAnswer,
  parseBriefReport,
  parseChatReply,
  parseCrisisSignal,
  parseDailySummary,
  parseEmbeddingResponse,
  parseExplanationCheck,
  parseFullReport,
  parseGoalStepsDraft,
  parseMoneyAnalysis,
  parseReceiptReading,
  parseReviewFeedback,
  parseStatementReading,
  parseTokenUsage,
  type AskAnswer,
  type BriefReportText,
  type ChatReply,
  type DailySummary,
  type ExplanationFeedback,
  type FullReportText,
  type GoalStepDraft,
  type MoneyAnalysis,
  type ReceiptReading,
  type StatementReading,
  type ReviewFeedbackItem,
  type StudyQuestion,
  type SummaryLanguage,
} from "@/lib/ai/schemas";
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from "@/lib/expenses";

/**
 * The only place that talks to OpenRouter (AGENTS.md §6). It runs on the
 * server, always sends provider.data_collection "deny", and never logs entry
 * text. If no provider can satisfy that routing rule OpenRouter answers with an
 * error; the error is surfaced as it is, and the setting is never relaxed.
 */
const OPENROUTER_CHAT_URL = "https://openrouter.ai/api/v1/chat/completions";
const OPENROUTER_EMBEDDINGS_URL = "https://openrouter.ai/api/v1/embeddings";
const REQUEST_TIMEOUT_MS = 30_000;
const TEMPERATURE = 0.2;
const ATTEMPTS = 2;

export type ModelRole = "daily" | "chat" | "report" | "embed";

const ENV_BY_ROLE: Record<ModelRole, string> = {
  daily: "AI_MODEL_DAILY",
  chat: "AI_MODEL_CHAT",
  report: "AI_MODEL_REPORT",
  embed: "AI_MODEL_EMBED",
};

export class AiConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AiConfigError";
  }
}

export class AiProviderError extends Error {
  readonly status: number | null;

  constructor(message: string, status: number | null = null) {
    super(message);
    this.name = "AiProviderError";
    this.status = status;
  }
}

export class AiOutputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AiOutputError";
  }
}

/** No fallback model on purpose: a missing env value is a configuration error. */
export function getModelFor(role: ModelRole): string {
  const envName = ENV_BY_ROLE[role];
  const value = process.env[envName]?.trim();

  if (!value) {
    throw new AiConfigError(`${envName} is empty, so the AI feature is not configured yet`);
  }

  return value;
}

function getApiKey(): string {
  const value = process.env.OPENROUTER_API_KEY?.trim();

  if (!value) {
    throw new AiConfigError("OPENROUTER_API_KEY is empty, so the AI feature is not configured yet");
  }

  return value;
}

type ChatMessage = { role: "system" | "user"; content: string };

type ChatCompletionResponse = {
  choices?: { message?: { content?: string } }[];
  /** Only an embeddings answer has this (see `embedTexts`). */
  data?: unknown;
  usage?: unknown;
  error?: { message?: string } | string;
};

/** Tokens of one billed call to the model (PRD.md §8). */
export type TokenUsage = {
  model: string;
  promptTokens: number;
  completionTokens: number;
  costUsd: number | null;
};

/**
 * Called once per answered request, retries included, because each attempt is
 * billed. The caller decides where the numbers go (src/lib/ai/usage.ts).
 */
export type UsageSink = (usage: TokenUsage) => void;

const shorten = (value: string, max = 300): string =>
  value.length > max ? `${value.slice(0, max)}...` : value;

function describeProviderError(payload: ChatCompletionResponse, rawBody: string): string {
  const { error } = payload;

  if (typeof error === "string") {
    return shorten(error);
  }

  if (error?.message) {
    return shorten(error.message);
  }

  return shorten(rawBody);
}

/**
 * `withoutReasoning` turns off the thinking stage of a hybrid model. Reading a
 * statement or a screenshot only copies rows into JSON; with thinking on, the
 * DeepSeek model spent 11k to 22k tokens thinking per statement part and took
 * 59 to 91 s, past the 30 s timeout, so whole parts came back empty.
 */
/**
 * One POST to OpenRouter with the key, a timeout, and the same errors for every
 * endpoint: an unreachable server, an answer that is not JSON, and a refusal
 * (the refusal text is OpenRouter's own and never holds the request body).
 */
async function postToOpenRouter(url: string, body: unknown, timeoutMs: number): Promise<ChatCompletionResponse> {
  const apiKey = getApiKey();

  let response: Response;

  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new AiProviderError(`Could not reach OpenRouter: ${reason}`);
  }

  const rawBody = await response.text();

  let payload: ChatCompletionResponse = {};

  try {
    payload = JSON.parse(rawBody) as ChatCompletionResponse;
  } catch {
    if (response.ok) {
      throw new AiProviderError("OpenRouter answered with text that is not JSON");
    }
  }

  if (!response.ok) {
    throw new AiProviderError(
      `OpenRouter refused the request (${response.status}): ${describeProviderError(payload, rawBody)}`,
      response.status,
    );
  }

  return payload;
}

async function requestCompletion(
  model: string,
  messages: ChatMessage[],
  onUsage?: UsageSink,
  options: { withoutReasoning?: boolean } = {},
): Promise<string> {
  const payload = await postToOpenRouter(
    OPENROUTER_CHAT_URL,
    {
      model,
      messages,
      temperature: TEMPERATURE,
      response_format: { type: "json_object" },
      provider: { data_collection: "deny", max_price: AI_MAX_PRICE_USD_PER_MILLION },
      // Token counts and the USD cost come back in `usage`, for the meter.
      usage: { include: true },
      ...(options.withoutReasoning ? { reasoning: { enabled: false } } : {}),
    },
    REQUEST_TIMEOUT_MS,
  );

  // Counted before the content is checked: an empty or unusable answer is still billed.
  const usage = parseTokenUsage(payload.usage);

  if (usage && onUsage) {
    onUsage({ model, ...usage });
  }

  const content = payload.choices?.[0]?.message?.content;

  if (typeof content !== "string" || content.trim() === "") {
    throw new AiProviderError("OpenRouter answered without any message content");
  }

  return content;
}

export type DailySummaryResult =
  | { kind: "summary"; summary: DailySummary; model: string }
  | { kind: "crisis"; language: SummaryLanguage; model: string };

/**
 * Summarises one diary entry.
 *
 * Two stages on purpose: `risk_flag` is read first, because on a day with
 * crisis signs the model's text is thrown away and the fixed text from
 * src/config/crisis.ts is shown with no score (PRD.md §7). Only normal days
 * must satisfy the full summary schema, and unusable output is retried once
 * before the caller marks the day as failed (AI-2).
 */
export async function summarizeDay(
  input: DailySummaryPromptInput,
  onUsage?: UsageSink,
): Promise<DailySummaryResult> {
  const model = getModelFor("daily");
  const messages: ChatMessage[] = [
    { role: "system", content: DAILY_SUMMARY_SYSTEM_PROMPT },
    { role: "user", content: buildDailySummaryUserPrompt(input) },
  ];

  let lastOutputError: Error | null = null;

  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    const content = await requestCompletion(model, messages, onUsage);

    let signal: { risk_flag: boolean; language: SummaryLanguage };

    try {
      signal = parseCrisisSignal(content);
    } catch (error) {
      lastOutputError = error instanceof Error ? error : new Error(String(error));
      continue;
    }

    if (signal.risk_flag) {
      return { kind: "crisis", language: signal.language, model };
    }

    try {
      return { kind: "summary", summary: parseDailySummary(content), model };
    } catch (error) {
      lastOutputError = error instanceof Error ? error : new Error(String(error));
    }
  }

  throw new AiOutputError(
    `The model did not return a usable summary after ${ATTEMPTS} attempts: ${
      lastOutputError?.message ?? "unknown reason"
    }`,
  );
}

export type GeneratedReport =
  | { variant: "brief"; text: BriefReportText; model: string }
  | { variant: "full"; text: FullReportText; model: string };

/**
 * Writes the words of a report (REPORT-3). The numbers are computed by the
 * caller and passed in; the model only describes them. Output that does not
 * fit the schema is retried once, then reported as an error so the caller can
 * mark the report failed instead of storing something made up (AI-2).
 */
export async function generateReport(
  input: ReportPromptInput,
  onUsage?: UsageSink,
): Promise<GeneratedReport> {
  const model = getModelFor("report");
  const messages: ChatMessage[] = [
    {
      role: "system",
      content: input.variant === "brief" ? REPORT_BRIEF_SYSTEM_PROMPT : REPORT_FULL_SYSTEM_PROMPT,
    },
    { role: "user", content: buildReportUserPrompt(input) },
  ];

  let lastOutputError: Error | null = null;

  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    const content = await requestCompletion(model, messages, onUsage);

    try {
      return input.variant === "brief"
        ? { variant: "brief", text: parseBriefReport(content), model }
        : { variant: "full", text: parseFullReport(content), model };
    } catch (error) {
      lastOutputError = error instanceof Error ? error : new Error(String(error));
    }
  }

  throw new AiOutputError(
    `The model did not return a usable report after ${ATTEMPTS} attempts: ${
      lastOutputError?.message ?? "unknown reason"
    }`,
  );
}

/**
 * Writes the words of the yearly report (REPORT-5, REPORT-6) with the report
 * model. The numbers are the caller's; the model only describes them. Output
 * that does not fit the full report schema is retried once, then raised so the
 * caller can mark the report failed instead of storing something made up (AI-2).
 */
export async function generateYearlyReport(
  input: YearlyPromptInput,
  onUsage?: UsageSink,
): Promise<{ text: FullReportText; model: string }> {
  const model = getModelFor("report");
  const messages: ChatMessage[] = [
    { role: "system", content: REPORT_YEARLY_SYSTEM_PROMPT },
    { role: "user", content: buildYearlyUserPrompt(input) },
  ];

  let lastOutputError: Error | null = null;

  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    const content = await requestCompletion(model, messages, onUsage);

    try {
      return { text: parseFullReport(content), model };
    } catch (error) {
      lastOutputError = error instanceof Error ? error : new Error(String(error));
    }
  }

  throw new AiOutputError(
    `The model did not return a usable yearly report after ${ATTEMPTS} attempts: ${
      lastOutputError?.message ?? "unknown reason"
    }`,
  );
}

/**
 * Belajar uses the model of the daily analysis (AI_MODEL_DAILY): a
 * non-reasoning model that answers in JSON (AGENTS.md §6). No new env var, so
 * no model is chosen here; the ID still comes only from the environment.
 */
const STUDY_MODEL_ROLE: ModelRole = "daily";

/**
 * Whether Belajar's checks can run at all, so a screen can say "not configured"
 * instead of offering a check that is bound to fail. Reads presence only.
 */
export function isStudyAiConfigured(): boolean {
  return Boolean(process.env[ENV_BY_ROLE[STUDY_MODEL_ROLE]]?.trim() && process.env.OPENROUTER_API_KEY?.trim());
}

export type ExplanationCheckResult = {
  feedback: ExplanationFeedback;
  /** Empty unless `questionsWanted` was set (the first check of a material). */
  questions: StudyQuestion[];
  model: string;
};

/**
 * Checks a "Jelaskan dengan kata sendiri" against the material (LEARN-2) and,
 * on the first check, writes the review questions. Unusable output is retried
 * once, then raised so nothing made up is stored or shown (LEARN-6).
 */
export async function checkExplanation(
  input: StudyExplanationPromptInput,
  onUsage?: UsageSink,
): Promise<ExplanationCheckResult> {
  const model = getModelFor(STUDY_MODEL_ROLE);
  const messages: ChatMessage[] = [
    { role: "system", content: STUDY_EXPLANATION_SYSTEM_PROMPT },
    { role: "user", content: buildStudyExplanationUserPrompt(input) },
  ];

  let lastOutputError: Error | null = null;

  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    const content = await requestCompletion(model, messages, onUsage);

    try {
      return { ...parseExplanationCheck(content, input.questionsWanted), model };
    } catch (error) {
      lastOutputError = error instanceof Error ? error : new Error(String(error));
    }
  }

  throw new AiOutputError(
    `The model did not return a usable explanation check after ${ATTEMPTS} attempts: ${
      lastOutputError?.message ?? "unknown reason"
    }`,
  );
}

/**
 * Feedback on one review session (LEARN-4), one item per answer. The schedule
 * is not the model's business: the user's own ratings were stored before this
 * runs. Unusable output is retried once, then raised.
 */
export async function checkReviewAnswers(
  input: StudyReviewPromptInput,
  onUsage?: UsageSink,
): Promise<{ items: ReviewFeedbackItem[]; model: string }> {
  const model = getModelFor(STUDY_MODEL_ROLE);
  const messages: ChatMessage[] = [
    { role: "system", content: STUDY_REVIEW_SYSTEM_PROMPT },
    { role: "user", content: buildStudyReviewUserPrompt(input) },
  ];
  const expectedNumbers = input.items.map((item) => item.number);

  let lastOutputError: Error | null = null;

  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    const content = await requestCompletion(model, messages, onUsage);

    try {
      return { items: parseReviewFeedback(content, expectedNumbers), model };
    } catch (error) {
      lastOutputError = error instanceof Error ? error : new Error(String(error));
    }
  }

  throw new AiOutputError(
    `The model did not return usable review feedback after ${ATTEMPTS} attempts: ${
      lastOutputError?.message ?? "unknown reason"
    }`,
  );
}

/**
 * "Isi dari screenshot" also uses the model of the daily analysis
 * (AI_MODEL_DAILY): short JSON from a non-reasoning model, and no new env var.
 */
const RECEIPT_MODEL_ROLE: ModelRole = "daily";

/**
 * Reads the text of a bank or e-wallet screenshot into the fields of one money
 * entry (PRD.md EXP-7). `text` must already have gone through
 * `prepareReceiptText` (src/lib/receipt.ts). Unusable output is retried once,
 * then raised, so the form is never filled with something made up (AI-2).
 */
export async function readReceipt(
  input: { text: string; today: string },
  onUsage?: UsageSink,
): Promise<{ reading: ReceiptReading; model: string }> {
  const model = getModelFor(RECEIPT_MODEL_ROLE);
  const messages: ChatMessage[] = [
    { role: "system", content: RECEIPT_SYSTEM_PROMPT },
    {
      role: "user",
      content: buildReceiptUserPrompt({
        text: input.text,
        today: input.today,
        expenseCategories: EXPENSE_CATEGORIES,
        incomeCategories: INCOME_CATEGORIES,
      }),
    },
  ];

  let lastOutputError: Error | null = null;

  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    const content = await requestCompletion(model, messages, onUsage, { withoutReasoning: true });

    try {
      return { reading: parseReceiptReading(content), model };
    } catch (error) {
      lastOutputError = error instanceof Error ? error : new Error(String(error));
    }
  }

  throw new AiOutputError(
    `The model did not return a usable receipt reading after ${ATTEMPTS} attempts: ${
      lastOutputError?.message ?? "unknown reason"
    }`,
  );
}

/**
 * Drafts the steps of a goal from its title and reason (PRD.md GOAL-3), with
 * the model of the daily analysis and its thinking stage off: the answer is a
 * short list, and thinking only adds time. Unusable output is retried once,
 * then raised, so the form is never filled with something made up (AI-2).
 */
export async function draftGoalSteps(
  input: { title: string; why: string | null },
  onUsage?: UsageSink,
): Promise<{ steps: GoalStepDraft[]; model: string }> {
  const model = getModelFor("daily");
  const messages: ChatMessage[] = [
    { role: "system", content: GOAL_STEPS_SYSTEM_PROMPT },
    { role: "user", content: buildGoalStepsUserPrompt(input) },
  ];

  let lastOutputError: Error | null = null;

  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    const content = await requestCompletion(model, messages, onUsage, { withoutReasoning: true });

    try {
      return { steps: parseGoalStepsDraft(content), model };
    } catch (error) {
      lastOutputError = error instanceof Error ? error : new Error(String(error));
    }
  }

  throw new AiOutputError(
    `The model did not return usable goal steps after ${ATTEMPTS} attempts: ${
      lastOutputError?.message ?? "unknown reason"
    }`,
  );
}

/**
 * Lists the transactions in one part of a bank or e-wallet statement (PRD.md
 * EXP-9), with the model of the daily analysis like the screenshot reader.
 * `text` must already have gone through `prepareStatementText` and
 * `splitStatementParts` (src/lib/statement.ts). Unusable output is retried once,
 * then raised, so a part that could not be read is reported instead of guessed (AI-2).
 */
export async function readStatementPart(
  input: { text: string; today: string; part: number; parts: number },
  onUsage?: UsageSink,
): Promise<{ reading: StatementReading; model: string }> {
  const model = getModelFor(RECEIPT_MODEL_ROLE);
  const messages: ChatMessage[] = [
    { role: "system", content: STATEMENT_SYSTEM_PROMPT },
    {
      role: "user",
      content: buildStatementUserPrompt({
        ...input,
        expenseCategories: EXPENSE_CATEGORIES,
        incomeCategories: INCOME_CATEGORIES,
      }),
    },
  ];

  let lastOutputError: Error | null = null;

  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    const content = await requestCompletion(model, messages, onUsage, { withoutReasoning: true });

    try {
      return { reading: parseStatementReading(content), model };
    } catch (error) {
      lastOutputError = error instanceof Error ? error : new Error(String(error));
    }
  }

  throw new AiOutputError(
    `The model did not return a usable statement reading after ${ATTEMPTS} attempts: ${
      lastOutputError?.message ?? "unknown reason"
    }`,
  );
}

/**
 * Writes the premium "Analisa uang" of one month (PRD.md EXP-10) with the model
 * of the reports: a little more text than a daily analysis, from numbers the
 * server already counted. Unusable output is retried once, then raised (AI-2).
 */
export async function writeMoneyAnalysis(
  input: MoneyAnalysisPromptInput,
  onUsage?: UsageSink,
): Promise<{ analysis: MoneyAnalysis; model: string }> {
  const model = getModelFor("report");
  const messages: ChatMessage[] = [
    { role: "system", content: MONEY_ANALYSIS_SYSTEM_PROMPT },
    { role: "user", content: buildMoneyAnalysisUserPrompt(input) },
  ];

  let lastOutputError: Error | null = null;

  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    const content = await requestCompletion(model, messages, onUsage);

    try {
      return { analysis: parseMoneyAnalysis(content), model };
    } catch (error) {
      lastOutputError = error instanceof Error ? error : new Error(String(error));
    }
  }

  throw new AiOutputError(
    `The model did not return a usable money analysis after ${ATTEMPTS} attempts: ${
      lastOutputError?.message ?? "unknown reason"
    }`,
  );
}

export type ChatReplyResult = ChatReply & { model: string };

/**
 * The WhatsApp answer to one message (PRD.md §6). Unusable output is retried
 * once, then raised so the caller can say it could not answer instead of
 * sending something made up.
 */
export async function chatReply(turns: ChatTurn[], onUsage?: UsageSink): Promise<ChatReplyResult> {
  const model = getModelFor("chat");
  const messages: ChatMessage[] = [
    { role: "system", content: WHATSAPP_CHAT_SYSTEM_PROMPT },
    { role: "user", content: buildChatUserPrompt(turns) },
  ];

  let lastOutputError: Error | null = null;

  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    const content = await requestCompletion(model, messages, onUsage);

    try {
      return { ...parseChatReply(content), model };
    } catch (error) {
      lastOutputError = error instanceof Error ? error : new Error(String(error));
    }
  }

  throw new AiOutputError(
    `The model did not return a usable chat reply after ${ATTEMPTS} attempts: ${
      lastOutputError?.message ?? "unknown reason"
    }`,
  );
}

/**
 * Answers one question about the user's own diary (PRD.md ASK-1, ASK-4). The
 * model role is the chat one (AI_MODEL_CHAT) and its thinking stage is off: the
 * answer is a short read of a few excerpts, and thinking only adds time against
 * the 30 s limit. `check` is the caller's judgement of an answer that fits the
 * schema (the cited dates must be among the excerpts, ASK-2); a rejected answer
 * is retried once like an unusable one, then raised, so nothing made up is shown.
 */
export async function askDiary(
  input: AskPromptInput,
  check: (answer: AskAnswer) => string | null,
  onUsage?: UsageSink,
): Promise<{ answer: AskAnswer; model: string }> {
  const model = getModelFor("chat");
  const messages: ChatMessage[] = [
    { role: "system", content: ASK_SYSTEM_PROMPT },
    { role: "user", content: buildAskUserPrompt(input) },
  ];

  let lastOutputError: Error | null = null;

  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    const content = await requestCompletion(model, messages, onUsage, { withoutReasoning: true });

    try {
      const answer = parseAskAnswer(content);
      const rejection = check(answer);

      if (rejection !== null) {
        throw new Error(rejection);
      }

      return { answer, model };
    } catch (error) {
      lastOutputError = error instanceof Error ? error : new Error(String(error));
    }
  }

  throw new AiOutputError(
    `The model did not return a usable answer after ${ATTEMPTS} attempts: ${
      lastOutputError?.message ?? "unknown reason"
    }`,
  );
}

/**
 * Whether the search by meaning can run at all (PRD.md ASK-13). Reads presence
 * only, so the caller can skip it quietly instead of failing a question that the
 * word search can answer.
 */
export function isEmbeddingConfigured(): boolean {
  return Boolean(process.env[ENV_BY_ROLE.embed]?.trim() && process.env.OPENROUTER_API_KEY?.trim());
}

/** The model that makes the vectors, as the environment names it. */
export function getEmbeddingModel(): string {
  return getModelFor("embed");
}

/**
 * Turns texts into vectors (PRD.md ASK-11, ASK-12): one vector per text, in the
 * same order, each `EMBEDDING_DIMENSIONS` long. It is the same OpenRouter route
 * as every other call: `data_collection: "deny"` and a price ceiling, so a
 * provider that keeps data or costs more is refused rather than used. An answer
 * that does not fit what was asked is raised, never padded or cut.
 *
 * What was embedded is never logged. The tokens (and cost) it reported go to
 * `onUsage`, which the caller meters like any billed call.
 */
export async function embedTexts(texts: string[], onUsage?: UsageSink): Promise<number[][]> {
  if (texts.length === 0) {
    return [];
  }

  const model = getModelFor("embed");
  const payload = await postToOpenRouter(
    OPENROUTER_EMBEDDINGS_URL,
    {
      model,
      input: texts,
      provider: { data_collection: "deny", max_price: { prompt: AI_MAX_PRICE_USD_PER_MILLION.prompt } },
    },
    REQUEST_TIMEOUT_MS,
  );

  let parsed: ReturnType<typeof parseEmbeddingResponse>;

  try {
    parsed = parseEmbeddingResponse(payload, texts.length);
  } catch (error) {
    throw new AiProviderError(`OpenRouter answered with embeddings that do not fit: ${(error as Error).message}`);
  }

  if (parsed.usage && onUsage) {
    onUsage({ model, promptTokens: parsed.usage.promptTokens, completionTokens: 0, costUsd: parsed.usage.costUsd });
  }

  return parsed.vectors;
}
