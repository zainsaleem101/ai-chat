import mongoose, { Schema, type Model } from "mongoose";
import type { SupportCategory } from "./supporter";

export type SupportTicketStatus = "pending" | "in_progress" | "resolved" | "closed";
export type SupportTicketPriority = "low" | "normal" | "high" | "urgent";
export type SupportTicketEscalationReason =
  | "human_requested"
  | "unresolved_issue"
  | "no_policy_evidence"
  | "retrieval_failure";

export interface SupportTicketRecord {
  _id: string;
  ticketNumber: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  roomName: string;
  subject: string;
  summary: string;
  category: SupportCategory;
  priority: SupportTicketPriority;
  escalationReason: SupportTicketEscalationReason;
  status: SupportTicketStatus;
  assignedSupporterId: string;
  assignedSupporterName: string;
  assignedSupporterEmail: string;
  assignedAt: Date;
  statusHistory: Array<{
    status: SupportTicketStatus;
    at: Date;
    actor: string;
  }>;
}

const supportTicketSchema = new Schema<SupportTicketRecord>(
  {
    _id: { type: String, required: true },
    ticketNumber: { type: String, required: true },
    customerId: { type: String, required: true, index: true },
    customerName: { type: String, required: true },
    customerEmail: { type: String, required: true },
    roomName: { type: String, required: true, index: true },
    subject: { type: String, required: true, trim: true, maxlength: 120 },
    summary: { type: String, required: true, trim: true, maxlength: 1500 },
    category: {
      type: String,
      enum: ["orders", "shipping", "returns", "billing", "account", "policy", "general"],
      required: true,
    },
    priority: {
      type: String,
      enum: ["low", "normal", "high", "urgent"],
      required: true,
      default: "normal",
    },
    escalationReason: {
      type: String,
      enum: [
        "human_requested",
        "unresolved_issue",
        "no_policy_evidence",
        "retrieval_failure",
      ],
      required: true,
    },
    status: {
      type: String,
      enum: ["pending", "in_progress", "resolved", "closed"],
      required: true,
      default: "pending",
      index: true,
    },
    assignedSupporterId: { type: String, required: true, index: true },
    assignedSupporterName: { type: String, required: true },
    assignedSupporterEmail: { type: String, required: true },
    assignedAt: { type: Date, required: true },
    statusHistory: [
      {
        status: {
          type: String,
          enum: ["pending", "in_progress", "resolved", "closed"],
          required: true,
        },
        at: { type: Date, required: true },
        actor: { type: String, required: true },
      },
    ],
  },
  {
    collection: "support_tickets",
    timestamps: true,
    versionKey: false,
  },
);

supportTicketSchema.index({ ticketNumber: 1 }, { unique: true });
supportTicketSchema.index({ assignedSupporterId: 1, status: 1 });

export const SupportTicket =
  (mongoose.models.SupportTicket as Model<SupportTicketRecord> | undefined) ??
  mongoose.model<SupportTicketRecord>("SupportTicket", supportTicketSchema);
