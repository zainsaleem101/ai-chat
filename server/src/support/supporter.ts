import mongoose, { Schema, type Model } from "mongoose";

export const DEMO_SUPPORTERS = [
  {
    _id: "demo-supporter-001",
    name: "Jamie Patel",
    email: "jamie.patel@support.example.test",
    team: "Customer Care",
    timeZone: "America/New_York",
    skills: ["orders", "shipping", "returns", "billing", "general"],
    active: true,
  },
  {
    _id: "demo-supporter-002",
    name: "Taylor Reed",
    email: "taylor.reed@support.example.test",
    team: "Customer Care",
    timeZone: "America/Los_Angeles",
    skills: ["orders", "account", "billing", "policy", "general"],
    active: true,
  },
] as const;

export type SupportCategory =
  | "orders"
  | "shipping"
  | "returns"
  | "billing"
  | "account"
  | "policy"
  | "general";

export interface SupporterRecord {
  _id: string;
  name: string;
  email: string;
  team: string;
  timeZone: string;
  skills: SupportCategory[];
  active: boolean;
}

const supporterSchema = new Schema<SupporterRecord>(
  {
    _id: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    team: { type: String, required: true, trim: true },
    timeZone: { type: String, required: true, trim: true },
    skills: {
      type: [String],
      enum: [
        "orders",
        "shipping",
        "returns",
        "billing",
        "account",
        "policy",
        "general",
      ],
      required: true,
    },
    active: { type: Boolean, required: true, default: true },
  },
  {
    collection: "supporters",
    timestamps: true,
    versionKey: false,
  },
);

export const Supporter =
  (mongoose.models.Supporter as Model<SupporterRecord> | undefined) ??
  mongoose.model<SupporterRecord>("Supporter", supporterSchema);
