import "dotenv/config";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  cli,
  defineAgent,
  log,
  ServerOptions,
  JobContext,
  JobProcess,
  voice,
  inference,
  llm,
} from "@livekit/agents";
import * as silero from "@livekit/agents-plugin-silero";
import { z } from "zod";
import { getMongoUri, SUPPORT_AGENT_NAME } from "./config";
import {
  findDemoCustomer,
  updateDemoCustomer,
  type DemoCustomerUpdate,
} from "./customers/customerRepository";
import type { CustomerRecord } from "./customers/customer";
import { searchPolicies, type PolicySearchResult } from "./policies/policySearch";
import {
  createSupportTicket,
  type CreateSupportTicketInput,
} from "./support/supportRepository";
import { isExplicitHumanSupportRequest } from "./support/supportIntents";
import {
  getDemoProfileSummary,
  SupportWorkflowGuard,
} from "./workflows/supportWorkflow";
import {
  executeWorkflowStep,
  SUPPORT_PROMPT_VERSION,
  type WorkflowEventPublisher,
  type WorkflowStepResult,
} from "./workflows/progress";
import { simulateMockRefund } from "./workflows/mockActionRepository";
import {
  createSupportObservabilityEvent,
  summarizeModelMetric,
  summarizeModelUsage,
  type ModelLatencySummary,
} from "./workflows/usageReporting";

const VOICE_CONTROL_TOPIC = "support.voice-control";
const WORKFLOW_TOPIC = "support.progress";
const OBSERVABILITY_TOPIC = "support.observability";

interface IdentityVerificationToolResult {
  verified: boolean;
  message?: string;
}

interface EntitlementToolResult {
  verified?: boolean;
  eligible?: boolean;
  message?: string;
  tier?: CustomerRecord["tier"];
  rank?: CustomerRecord["rank"];
  planName?: string;
  contractStatus?: CustomerRecord["contractStatus"];
  accountStatus?: CustomerRecord["accountStatus"];
  mockRefundEligible?: boolean;
  reason?: string;
}

interface MockRefundToolResult {
  executed: boolean;
  actionId?: string;
  amountCents?: number;
  status?: "simulated";
  moneyMoved?: false;
  duplicate?: boolean;
  message?: string;
  reason?: string;
  escalationTicket?: Awaited<ReturnType<typeof createSupportTicket>>;
}

interface AccountUpdateToolResult {
  updated: boolean;
  field?: "tier" | "rank";
  previousValue?: CustomerRecord["tier"] | CustomerRecord["rank"];
  value?: CustomerRecord["tier"] | CustomerRecord["rank"];
  tier?: CustomerRecord["tier"];
  rank?: CustomerRecord["rank"];
  planName?: string;
  simulated?: true;
  reason?: string;
}

interface GuardedPolicySearchResult extends PolicySearchResult {
  actionEvidence: boolean;
  escalationTicket?: Awaited<ReturnType<typeof createSupportTicket>>;
}

class SupportVoiceAgent extends voice.Agent {
  constructor(
    customer: CustomerRecord,
    roomName: string,
    traceId: string,
    getTurnId: () => string,
    publishProgress: WorkflowEventPublisher,
  ) {
    const workflowGuard = new SupportWorkflowGuard();
    const firstName = customer.name.trim().split(/\s+/)[0] || customer.name;
    const runStep = <T>(
      stepId: string,
      label: string,
      operation: () => Promise<WorkflowStepResult<T>>,
    ) =>
      executeWorkflowStep({
        traceId,
        turnId: getTurnId(),
        stepId,
        label,
        publish: publishProgress,
        operation,
      });

    super({
      instructions: [
        "You are a concise, helpful customer support agent for both typed and spoken conversations.",
        "For voice calls, keep replies brief and natural. For typed messages, answer clearly in text.",
        `You are assisting ${customer.name}. In the first response of each new room, greet the customer using their first name (${firstName}) before helping with their request. If they start with a greeting, respond warmly and use their first name. Do not repeat their name in every later response.`,
        "Treat this profile as fictional demo data. The app auto-loads a shared demo persona; that is not identity verification or real authentication.",
        "For a read-only question about the current demo customer's subscription tier, rank, or plan name, call run_guarded_account_action with action type profile_summary. Answer from its result and do not ask for an email or customer ID. This is the shared demo profile, not real authentication.",
        "For all other account-specific questions and actions, call run_guarded_account_action. It enforces identity verification, account and contract checks, policy retrieval filtered for the customer's subscription tier and rank, and then the requested operation. Never call action steps in parallel or bypass this tool.",
        "For account checks, refunds, and profile changes that require identity verification, pass only an account email or demo customer ID the user actually supplied in this conversation. If the user has not supplied one, ask for it; never guess or disclose the expected identifier.",
        "Do not reveal contract or account status until the guarded workflow verifies identity. Use action type account_check for those questions after the user supplies an identifier.",
        "The indexed Temu Demo Store policies are fictional sample data, not official Temu policies.",
        "For store-policy questions, use search_policy; when identity has been verified, its results are filtered to both the customer's tier and rank. Answer only from returned evidence and cite the policy section.",
        "If search_policy returns no evidence or reports a retrieval failure, do not guess. That tool creates a human-support ticket automatically; tell the user its ticket number and pending status, and do not create a duplicate ticket.",
        "For a refund request, use action type refund and pass the requested amount in dollars, not cents. The server requires identity, an active account and contract, Pro or Enterprise eligibility, matching tier and rank policy evidence, and the lower of the tier/rank caps. It records a demo audit entry only; no money is issued or order changed.",
        "For an explicitly requested tier or rank change, use action type update_account with only the exact requested field/value. The workflow updates the fictional demo profile in MongoDB after verification and matching account, tier, and rank policies. It does not create a contract, charge money, or grant real benefits. Never update name or email.",
        "If the user explicitly asks for a real person, human agent, or supporter, call create_support_ticket immediately. Do not search policy first or merely offer escalation.",
        "If the user says your answer did not resolve their support issue, create a ticket. Do not create tickets for greetings or unrelated casual conversation unless the user explicitly requests human support.",
        "Never claim a ticket was created unless the tool succeeds. Report its ticket number, pending status, and assigned supporter's name. Do not promise an email was sent, a human was notified, or a response time.",
        "Default ticket priority to normal. Use urgent only for immediate account compromise or active fraud, and never include passwords, payment-card numbers, one-time codes, or authentication secrets in a ticket summary.",
      ].join(" "),
      tools: [
        llm.tool({
          name: "run_guarded_account_action",
          description:
            "For a read-only request about the current demo customer's tier, rank, or plan name, use profile_summary without an identifier. For any other account question, refund, or tier/rank change, provide the identifier supplied by the user and follow the server-enforced identity, eligibility, and policy workflow.",
          parameters: z.object({
            providedIdentifier: z.string().trim().min(3).max(200).optional(),
            policyQuestion: z.string().trim().min(3).max(1000).optional(),
            action: z.union([
              z.object({ type: z.literal("profile_summary") }),
              z.object({
                type: z.literal("refund"),
                amountDollars: z.number().positive().max(50).refine(
                  (amount) => Math.abs(amount * 100 - Math.round(amount * 100)) < 1e-8,
                  "Use no more than two decimal places.",
                ),
                reason: z.string().trim().min(5).max(500),
              }),
              z.object({
                type: z.literal("update_account"),
                field: z.literal("tier"),
                value: z.enum(["free", "pro", "enterprise"]),
              }),
              z.object({
                type: z.literal("update_account"),
                field: z.literal("rank"),
                value: z.enum(["standard", "silver", "gold"]),
              }),
              z.object({ type: z.literal("account_check") }),
            ]),
          }),
          execute: async ({ providedIdentifier, policyQuestion, action }) => {
            if (action.type === "profile_summary") {
              return runStep("demo-profile-summary", "Read demo profile summary", async () => ({
                value: getDemoProfileSummary(customer),
                status: "completed",
                detail: "Read the tier and rank from the demo profile attached to this room.",
              }));
            }

            if (!providedIdentifier) {
              return {
                completed: false,
                reason: "Ask the user for their demo account email or customer ID before checking other account details or performing an action.",
              };
            }
            if (!policyQuestion) {
              return {
                completed: false,
                reason: "Ask the user to clarify the account question or requested action.",
              };
            }

            const identity = await runStep<IdentityVerificationToolResult>(
              "identity",
              "Verify demo identity",
              async () => {
                const verification = workflowGuard.verifyIdentity(customer, providedIdentifier);
                return verification.verified
                  ? {
                      value: { verified: true },
                      status: "completed",
                      detail: "The demo account identifier matched.",
                    }
                  : {
                      value: {
                        verified: false,
                        message: "The identifier did not match; no account details or action were disclosed.",
                      },
                      status: "blocked",
                      detail: "The supplied demo account identifier did not match.",
                    };
              },
            );
            if (!identity.verified) return { completed: false, reason: identity.message };

            const entitlement = await runStep<EntitlementToolResult>(
              "entitlement",
              "Check account eligibility",
              async () => {
                const check = workflowGuard.checkEntitlement(customer);
                const actionEligible =
                  check.checked &&
                  customer.accountStatus === "active" &&
                  (action.type === "refund"
                    ? check.eligible
                    : action.type === "update_account"
                      ? customer.contractStatus === "active"
                      : true);
                if (!check.checked || customer.accountStatus !== "active") {
                  return {
                    value: { eligible: false, message: check.reason },
                    status: "blocked",
                    detail: "The account is inactive or identity verification is missing.",
                  };
                }
                return {
                  value: {
                    verified: true,
                    eligible: check.eligible,
                    tier: customer.tier,
                    rank: customer.rank,
                    planName: customer.planName,
                    contractStatus: customer.contractStatus,
                    accountStatus: customer.accountStatus,
                    mockRefundEligible: check.eligible,
                    reason: check.reason,
                  },
                  status: actionEligible ? "completed" : "blocked",
                  detail: `Checked ${customer.tier} tier, ${customer.rank} rank, and ${customer.contractStatus} contract.`,
              };
              },
            );
            if (entitlement.verified !== true) {
              return { completed: false, reason: entitlement.message };
            }
            if (action.type === "refund" && entitlement.mockRefundEligible !== true) {
              return { completed: false, reason: entitlement.reason };
            }
            if (
              action.type === "update_account" &&
              (customer.contractStatus !== "active" || customer.accountStatus !== "active")
            ) {
              return {
                completed: false,
                reason: "Only an active demo account and contract can be updated.",
              };
            }

            const scopedQuery =
              `${policyQuestion}\nApplicable subscription tier: ${customer.tier}. ` +
              `Applicable customer rank: ${customer.rank}. Retrieve both matching tier and rank rules.`;
            let policy: GuardedPolicySearchResult;
            try {
              policy = await runStep<GuardedPolicySearchResult>(
                "policy",
                "Search tier and rank policies",
                async () => {
                  const result = await searchPolicies(
                    scopedQuery,
                    undefined,
                    customer.tier,
                    undefined,
                    customer.rank,
                  );
                  const hasRefundEvidence =
                    result.hasEvidence &&
                    result.results.some((item) =>
                      /\b(refund|return|reimbursement)\b/i.test(
                        `${item.title} ${item.section} ${item.text}`,
                      ),
                    );
                  const hasAccountUpdateEvidence =
                    result.hasEvidence &&
                    result.results.some((item) =>
                      /\b(account|subscription|tier|rank|membership)\b/i.test(
                        `${item.title} ${item.section} ${item.text}`,
                      ),
                    );
                  const hasTierEvidence = result.results.some(
                    (item) => item.tier === customer.tier,
                  );
                  const hasRankEvidence = result.results.some(
                    (item) => item.rank === customer.rank,
                  );
                  workflowGuard.recordPolicyEvidence(
                    result.hasEvidence,
                    hasRefundEvidence,
                    hasAccountUpdateEvidence,
                    hasTierEvidence,
                    hasRankEvidence,
                  );
                  const actionEvidence =
                    action.type === "refund"
                      ? hasRefundEvidence && hasTierEvidence && hasRankEvidence
                      : action.type === "update_account"
                        ? hasAccountUpdateEvidence && hasTierEvidence && hasRankEvidence
                        : hasTierEvidence && hasRankEvidence;
                  if (!result.hasEvidence || !actionEvidence) {
                    const ticket = await createSupportTicket(getMongoUri(), roomName, {
                      subject: "Account action needs policy review",
                      summary: policyQuestion,
                      category: action.type === "refund" ? "returns" : "account",
                      priority: "normal",
                      escalationReason: "no_policy_evidence",
                    });
                    return {
                      value: {
                        ...result,
                        actionEvidence: false,
                        escalationTicket: ticket,
                      },
                      status: "escalated",
                      detail: "Required policy evidence for this tier and rank was unavailable; the request was escalated.",
                    };
                  }
                  return {
                    value: { ...result, actionEvidence: true },
                    status: "completed",
                    detail: `Found policy evidence for ${customer.tier} tier and ${customer.rank} rank.`,
                    sources: result.results.map(({ title, section, source, score }) => ({
                      title,
                      section,
                      source,
                      score,
                    })),
                  };
                },
              );
            } catch (error) {
              log().error(
                { errorName: error instanceof Error ? error.name : "UnknownError" },
                "Account policy lookup failed; creating a human support ticket",
              );
              const ticket = await createSupportTicket(getMongoUri(), roomName, {
                subject: "Account action policy lookup failed",
                summary: policyQuestion,
                category: "policy",
                priority: "normal",
                escalationReason: "retrieval_failure",
              });
              return {
                completed: false,
                escalationTicket: ticket,
                reason: "Policy retrieval failed; the request was escalated.",
              };
            }
            if (!policy.hasEvidence || !policy.actionEvidence) {
              return {
                completed: false,
                escalationTicket: policy.escalationTicket,
                reason: "Required policy evidence was unavailable; the request was escalated.",
              };
            }

            if (action.type === "refund") {
              const amountCents = Math.round(action.amountDollars * 100);
              return runStep<MockRefundToolResult>(
                "mock-refund",
                "Simulate refund action",
                async () => {
                  const authorization = workflowGuard.authorizeMockRefund(customer, amountCents);
                  if (authorization.blockedBy !== null || !authorization.eligible) {
                    return {
                      value: { executed: false, reason: authorization.reason },
                      status: authorization.blockedBy === "policy" ? "escalated" : "blocked",
                      detail: authorization.reason,
                    };
                  }
                  const record = await simulateMockRefund(
                    getMongoUri(),
                    roomName,
                    customer,
                    amountCents,
                    action.reason,
                  );
                  return {
                    value: {
                      executed: true,
                      ...record,
                      message: "Demo simulation only. No money was issued or moved.",
                    },
                    status: "completed",
                    detail: `A simulated $${action.amountDollars.toFixed(2)} refund was recorded; no money was moved.`,
                  };
                },
              );
            }

            if (action.type === "account_check") {
              return {
                verified: true,
                tier: customer.tier,
                rank: customer.rank,
                planName: customer.planName,
                contractStatus: customer.contractStatus,
                accountStatus: customer.accountStatus,
                mockRefundEligible: entitlement.mockRefundEligible,
                policySections: policy.results.map((item) => item.section),
              };
            }

            const update: DemoCustomerUpdate =
              action.field === "tier"
                ? { field: "tier", value: action.value }
                : { field: "rank", value: action.value };
            return runStep<AccountUpdateToolResult>(
              "account-update",
              "Update demo account",
              async () => {
                const authorization = workflowGuard.authorizeAccountUpdate(customer, update);
                if (!authorization.eligible) {
                  return {
                    value: { updated: false, reason: authorization.reason },
                    status: authorization.blockedBy === "policy" ? "escalated" : "blocked",
                    detail: authorization.reason,
                  };
                }
                const previousValue = customer[update.field];
                const updated = await updateDemoCustomer(getMongoUri(), update);
                Object.assign(customer, updated);
                return {
                  value: {
                    updated: true,
                    field: update.field,
                    previousValue,
                    value: updated[update.field],
                    tier: updated.tier,
                    rank: updated.rank,
                    planName: updated.planName,
                    simulated: true,
                  },
                  status: "completed",
                  detail: `Updated the fictional demo ${update.field} to ${updated[update.field]}; no billing or real benefits changed.`,
                };
              },
            );
          },
        }),
        llm.tool({
          name: "search_policy",
          description:
            "Search fictional Temu Demo Store policy documents for shipping, delivery, returns, refunds, promotions, account security, or escalation rules. Use this for policy questions and do not invent policy details.",
          parameters: z.object({
            query: z.string().min(3).max(1000).describe("The policy question to search for."),
          }),
          execute: async ({ query }) =>
            runStep("policy", "Search policy evidence", async () => {
              let result: PolicySearchResult;
              try {
                result = await searchPolicies(
                  query,
                  undefined,
                  workflowGuard.isIdentityVerified() ? customer.tier : "all",
                  undefined,
                  workflowGuard.isIdentityVerified() ? customer.rank : "all",
                );
              } catch (error) {
                log().error(
                  { errorName: error instanceof Error ? error.name : "UnknownError" },
                  "Policy lookup failed; creating a human support ticket",
                );
                const escalationTicket = await createSupportTicket(
                  getMongoUri(),
                  roomName,
                  {
                    subject: "Policy lookup failed",
                    summary: query,
                    category: "policy",
                    priority: "normal",
                    escalationReason: "retrieval_failure",
                  },
                );
                workflowGuard.recordPolicyEvidence(false, false);
                return {
                  value: {
                    hasEvidence: false,
                    message: "Policy retrieval failed. Do not guess.",
                    results: [],
                    escalationTicket,
                  },
                  status: "escalated",
                  detail: "Policy retrieval failed and a support ticket was filed.",
                };
              }

              const refundSpecificEvidence =
                result.hasEvidence &&
                result.results.some((item) =>
                  /\b(refund|return|reimbursement)\b/i.test(
                    `${item.title} ${item.section} ${item.text}`,
                  ),
                );
              const accountUpdateSpecific =
                result.hasEvidence &&
                result.results.some((item) =>
                  /\b(account|subscription|tier|rank|membership)\b/i.test(
                    `${item.title} ${item.section} ${item.text}`,
                  ),
                );
              workflowGuard.recordPolicyEvidence(
                result.hasEvidence,
                refundSpecificEvidence,
                accountUpdateSpecific,
                result.results.some((item) => item.tier === customer.tier),
                result.results.some((item) => item.rank === customer.rank),
              );
              if (result.hasEvidence) {
                return {
                  value: result,
                  status: "completed",
                  detail: refundSpecificEvidence
                    ? "Policy evidence found, including refund-related guidance."
                    : "Policy evidence found; no refund-specific evidence was identified.",
                  sources: result.results.map(
                    ({ title, section, source, score }) => ({
                      title,
                      section,
                      source,
                      score,
                    }),
                  ),
                };
              }

              const escalationTicket = await createSupportTicket(getMongoUri(), roomName, {
                subject: "Policy question needs human review",
                summary: query,
                category: "policy",
                priority: "normal",
                escalationReason: "no_policy_evidence",
              });
              return {
                value: { ...result, escalationTicket },
                status: "escalated",
                detail: "No qualifying policy evidence; a support ticket was filed.",
              };
            }),
        }),
        llm.tool({
          name: "create_support_ticket",
          description:
            "Create and assign a pending MongoDB support ticket when the customer explicitly asks for a human supporter or their support issue remains unresolved. Do not use for greetings or casual unrelated questions.",
          parameters: z.object({
            subject: z.string().trim().min(5).max(120),
            summary: z.string().trim().min(10).max(1500),
            category: z.enum([
              "orders",
              "shipping",
              "returns",
              "billing",
              "account",
              "policy",
              "general",
            ]),
            priority: z.enum(["low", "normal", "high", "urgent"]),
            escalationReason: z.enum(["human_requested", "unresolved_issue"]),
          }),
          execute: async (input: CreateSupportTicketInput) =>
            runStep("human-escalation", "Create human support ticket", async () => ({
              value: await createSupportTicket(getMongoUri(), roomName, input),
              status: "completed",
              detail: "A pending support ticket was created and assigned.",
            })),
        }),
      ],
    });
  }
}

export default defineAgent({
  prewarm: async (proc: JobProcess) => {
    proc.userData.vad = await silero.VAD.load();
  },
  entry: async (ctx: JobContext) => {
    const customer = await findDemoCustomer(getMongoUri());
    if (!customer) {
      throw new Error(
        "The demo customer is missing from MongoDB. Seed it with POST /api/demo-customer/seed before starting a session.",
      );
    }
    const firstName = customer.name.trim().split(/\s+/)[0] || customer.name;

    const session = new voice.AgentSession({
      stt: new inference.STT({
        model: "deepgram/nova-3",
        language: "en",
      }),
      llm: new inference.LLM({
        model: "openai/gpt-4.1-mini",
      }),
      tts: new inference.TTS({
        model: "cartesia/sonic-3",
        voice: "9626c31c-bec5-4cca-baa8-f8ba9e84c8bc",
      }),
      maxToolSteps: 6,
      vad: ctx.proc.userData.vad as silero.VAD,
      transcriptionTimeout: 5000,
      turnHandling: {
        interruption: {
          minDuration: 700,
          minWords: 1,
          resumeFalseInterruption: true,
        },
      },
    });
    const traceId = randomUUID();
    let currentTurnId = randomUUID();
    let latestMetric: ModelLatencySummary | null = null;
    let sessionErrorCount = 0;
    const sendRoomEvent = async (topic: string, event: unknown) => {
      try {
        await ctx.room.localParticipant?.sendText(JSON.stringify(event), { topic });
      } catch (error) {
        log().warn(
          { topic, errorName: error instanceof Error ? error.name : "UnknownError" },
          "Could not publish a LiveKit session event",
        );
      }
    };
    const publishProgress: WorkflowEventPublisher = async (event) => {
      await sendRoomEvent(WORKFLOW_TOPIC, event);
    };
    const publishObservability = () =>
      sendRoomEvent(
        OBSERVABILITY_TOPIC,
        createSupportObservabilityEvent(
          traceId,
          summarizeModelUsage(session.usage.modelUsage),
          latestMetric,
          sessionErrorCount,
        ),
      );

    ctx.room.registerTextStreamHandler(VOICE_CONTROL_TOPIC, (reader) => {
      void reader
        .readAll()
        .then(async (command) => {
          if (command === "start_voice_call") {
            session.input.setAudioEnabled(true);
            session.output.setAudioEnabled(true);
            await session.generateReply({
              instructions: `Greet ${firstName} briefly by name and ask how you can help with support today.`,
            });
            return;
          }

          if (command === "end_voice_call") {
            session.interrupt();
            session.input.setAudioEnabled(false);
            session.output.setAudioEnabled(false);
            return;
          }

          log().warn({ command }, "Ignoring unknown voice control command");
        })
        .catch((error: unknown) => {
          log().error({ error }, "Failed to process voice control message");
        });
    });

    session.on(voice.AgentSessionEventTypes.UserStateChanged, (event) => {
      log().debug({ userState: event.newState }, "User voice activity changed");
    });

    session.on(voice.AgentSessionEventTypes.AgentStateChanged, (event) => {
      log().debug(
        { previousState: event.oldState, agentState: event.newState },
        "Agent voice activity changed",
      );
    });

    session.on(voice.AgentSessionEventTypes.AgentFalseInterruption, (event) => {
      log().info(
        { resumed: event.resumed },
        "False interruption detected during agent speech",
      );
    });

    session.on(voice.AgentSessionEventTypes.UserInputTranscribed, (event) => {
      if (event.isFinal) currentTurnId = randomUUID();
      log().debug(
        { isFinal: event.isFinal, transcriptLength: event.transcript.length },
        "User speech transcribed",
      );
    });

    session.on(voice.AgentSessionEventTypes.MetricsCollected, (event) => {
      const metric = summarizeModelMetric(event.metrics);
      if (metric) latestMetric = metric;
      void publishObservability();
    });

    session.on(voice.AgentSessionEventTypes.SessionUsageUpdated, () => {
      void publishObservability();
    });

    session.on(voice.AgentSessionEventTypes.UserTranscriptionTimeout, (event) => {
      currentTurnId = randomUUID();
      void publishProgress({
        type: "support.workflow",
        version: 1,
        eventId: randomUUID(),
        traceId,
        turnId: currentTurnId,
        promptVersion: SUPPORT_PROMPT_VERSION,
        stepId: "speech-input",
        label: "Transcribe voice input",
        status: "failed",
        timestamp: Date.now(),
        detail: "Speech was not transcribed. The agent will ask the customer to repeat it.",
      });
      log().warn(
        { speechDurationMs: event.speechDuration },
        "Speech detected but no final transcript was received",
      );
      if (event.speechDuration >= 700) {
        void session.generateReply({
          instructions: "Tell the user you didn't catch that and ask them to repeat themselves.",
        });
      }
    });

    session.on(voice.AgentSessionEventTypes.Error, (event) => {
      sessionErrorCount += 1;
      void publishObservability();
      void publishProgress({
        type: "support.workflow",
        version: 1,
        eventId: randomUUID(),
        traceId,
        turnId: currentTurnId,
        promptVersion: SUPPORT_PROMPT_VERSION,
        stepId: "agent-pipeline",
        label: "Generate agent response",
        status: "failed",
        timestamp: Date.now(),
        detail: "The agent pipeline reported an upstream error; no result is assumed.",
      });
      if (event.error.recoverable) {
        log().warn(
          { error: event.error, source: event.source?.constructor.name },
          "Recoverable voice pipeline error",
        );
        return;
      }

      log().error(
        { error: event.error, source: event.source?.constructor.name },
        "Unrecoverable voice pipeline error",
      );
    });

    session.on(voice.AgentSessionEventTypes.Close, (event) => {
      ctx.room.unregisterTextStreamHandler(VOICE_CONTROL_TOPIC);
      log().info(
        { reason: event.reason, error: event.error },
        "Voice session closed",
      );
    });

    await session.start({
      agent: new SupportVoiceAgent(
        customer,
        ctx.room.name ?? ctx.job.id,
        traceId,
        () => currentTurnId,
        publishProgress,
      ),
      room: ctx.room,
      inputOptions: {
        textInputCallback: async (textSession, event) => {
          currentTurnId = randomUUID();
          textSession.interrupt();

          if (!isExplicitHumanSupportRequest(event.text)) {
            textSession.generateReply({ userInput: event.text });
            return;
          }

          try {
            const ticket = await executeWorkflowStep({
              traceId,
              turnId: currentTurnId,
              stepId: "human-escalation",
              label: "Create human support ticket",
              publish: publishProgress,
              operation: async () => ({
                value: await createSupportTicket(
                  getMongoUri(),
                  ctx.room.name ?? ctx.job.id,
                  {
                    subject: "Customer requested human support",
                    summary:
                      event.text.trim().length >= 10
                        ? event.text.trim().slice(0, 1500)
                        : "Customer requested a human support representative.",
                    category: "general",
                    priority: "normal",
                    escalationReason: "human_requested",
                  },
                ),
                status: "completed",
                detail: "A pending support ticket was created and assigned.",
              }),
            });
            await textSession.generateReply({
              userInput: event.text,
              instructions: [
                "A support ticket has already been created for this explicit human-support request.",
                "Do not call create_support_ticket again.",
                `Tell the customer the ticket number is ${ticket.ticketNumber}, its status is ${ticket.status}, and it is assigned to ${ticket.assigneeName}.`,
                "Do not promise a response time or that an email was sent.",
              ].join(" "),
            });
          } catch (error) {
            log().error(
              { errorName: error instanceof Error ? error.name : "UnknownError" },
              "Failed to create a ticket for an explicit human-support request",
            );
            await textSession.generateReply({
              userInput: event.text,
              instructions:
                "The support ticket could not be created. Tell the customer clearly that no ticket was filed, apologize, and offer another way to get support. Do not claim a human request was submitted.",
            });
          }
        },
      },
      outputOptions: {
        syncTranscription: false,
      },
    });

    session.input.setAudioEnabled(false);
    session.output.setAudioEnabled(false);

    await ctx.connect();
  },
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  cli.runApp(
    new ServerOptions({
      agent: fileURLToPath(import.meta.url),
      agentName: SUPPORT_AGENT_NAME,
    })
  );
}