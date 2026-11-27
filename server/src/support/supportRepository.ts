import { createHash } from "node:crypto";
import { connectToMongo, findDemoCustomer } from "../customers/customerRepository";
import { DEMO_SUPPORTERS, Supporter, type SupportCategory, type SupporterRecord } from "./supporter";
import {
  SupportTicket,
  type SupportTicketEscalationReason,
  type SupportTicketPriority,
  type SupportTicketRecord,
} from "./supportTicket";

export interface CreateSupportTicketInput {
  subject: string;
  summary: string;
  category: SupportCategory;
  priority: SupportTicketPriority;
  escalationReason: SupportTicketEscalationReason;
}

export interface CreatedSupportTicket {
  ticketNumber: string;
  status: SupportTicketRecord["status"];
  subject: string;
  assigneeName: string;
}

export function sanitizeTicketText(value: string, maxLength: number): string {
  return value
    .replace(
      /\b(password|passcode|pin|otp|one[- ]time code|verification code)(?:\s+is)?\s*[:=]?\s*[\S]+/gi,
      "$1 [redacted]",
    )
    .replace(/\b(?:sk|pk|api)[-_][A-Za-z0-9_-]{16,}\b/gi, "[credential redacted]")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

export async function seedDemoSupporters(uri: string): Promise<SupporterRecord[]> {
  await connectToMongo(uri);

  const supporters = await Promise.all(
    DEMO_SUPPORTERS.map(async (supporter) => {
      const savedSupporter = await Supporter.findOneAndUpdate(
        { _id: supporter._id },
        { $set: supporter },
        {
          new: true,
          upsert: true,
          runValidators: true,
          setDefaultsOnInsert: true,
        },
      )
        .lean<SupporterRecord>()
        .exec();

      if (!savedSupporter) {
        throw new Error(`MongoDB did not return supporter ${supporter._id}.`);
      }

      return savedSupporter;
    }),
  );

  return supporters;
}

export function selectSupporterForTicket(
  supporters: SupporterRecord[],
  activeTickets: Array<{ assignedSupporterId: string }>,
  category: SupportCategory,
): SupporterRecord | null {
  const acceptingSupporters = supporters.filter((supporter) => supporter.active);
  if (acceptingSupporters.length === 0) return null;

  const categoryMatches = acceptingSupporters.filter(
    (supporter) => supporter.skills.includes(category) || supporter.skills.includes("general"),
  );
  const candidates = categoryMatches.length > 0 ? categoryMatches : acceptingSupporters;
  const ticketCounts = new Map<string, number>();

  for (const ticket of activeTickets) {
    ticketCounts.set(
      ticket.assignedSupporterId,
      (ticketCounts.get(ticket.assignedSupporterId) ?? 0) + 1,
    );
  }

  return [...candidates].sort((first, second) => {
    const loadDifference =
      (ticketCounts.get(first._id) ?? 0) - (ticketCounts.get(second._id) ?? 0);
    return loadDifference || first._id.localeCompare(second._id);
  })[0];
}

function formatCreatedTicket(ticket: SupportTicketRecord): CreatedSupportTicket {
  return {
    ticketNumber: ticket.ticketNumber,
    status: ticket.status,
    subject: ticket.subject,
    assigneeName: ticket.assignedSupporterName,
  };
}

export async function createSupportTicket(
  uri: string,
  roomName: string,
  input: CreateSupportTicketInput,
): Promise<CreatedSupportTicket> {
  await connectToMongo(uri);

  const customer = await findDemoCustomer(uri);
  if (!customer) {
    throw new Error("Cannot create a support ticket without the seeded demo customer.");
  }

  const subject = sanitizeTicketText(input.subject, 120);
  const summary = sanitizeTicketText(input.summary, 1500);
  if (!subject || !summary) {
    throw new Error("A support ticket requires a non-empty issue summary.");
  }

  const normalizedSummary = summary.toLowerCase();
  const digest = createHash("sha256")
    .update(`${customer._id}\n${roomName}\n${input.category}\n${normalizedSummary}`)
    .digest("hex");
  const ticketId = `ticket-${digest}`;
  const existingTicket = await SupportTicket.findById(ticketId)
    .lean<SupportTicketRecord>()
    .exec();
  if (existingTicket) return formatCreatedTicket(existingTicket);

  const existingSupporters = await Supporter.find({ active: true }).lean<SupporterRecord[]>().exec();
  const activeTickets = await SupportTicket.find({
    status: { $in: ["pending", "in_progress"] },
  })
    .select("assignedSupporterId")
    .lean<Array<{ assignedSupporterId: string }>>()
    .exec();
  const assignee = selectSupporterForTicket(existingSupporters, activeTickets, input.category);

  if (!assignee) {
    throw new Error("No active human support representatives are available.");
  }

  const now = new Date();

  const ticket = await SupportTicket.findOneAndUpdate(
    { _id: ticketId },
    {
      $setOnInsert: {
        _id: ticketId,
        ticketNumber: `TKT-${digest.slice(0, 16).toUpperCase()}`,
        customerId: customer._id,
        customerName: customer.name,
        customerEmail: customer.email,
        roomName,
        subject,
        summary,
        category: input.category,
        priority: input.priority,
        escalationReason: input.escalationReason,
        status: "pending",
        assignedSupporterId: assignee._id,
        assignedSupporterName: assignee.name,
        assignedSupporterEmail: assignee.email,
        assignedAt: now,
        statusHistory: [{ status: "pending", at: now, actor: "ai-agent" }],
      },
    },
    {
      new: true,
      upsert: true,
      runValidators: true,
      setDefaultsOnInsert: true,
    },
  )
    .lean<SupportTicketRecord>()
    .exec();

  if (!ticket) {
    throw new Error("MongoDB did not return the created support ticket.");
  }

  return formatCreatedTicket(ticket);
}
