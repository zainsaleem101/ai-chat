import mongoose, { Schema, type Model } from "mongoose";

export const DEMO_CUSTOMER_ID = "demo-customer-001";

export const DEMO_CUSTOMER_DEFAULTS = {
  _id: DEMO_CUSTOMER_ID,
  name: "Alex Morgan",
  email: "alex.morgan@example.test",
  tier: "pro",
  rank: "silver",
  planName: "Demo Pro",
  contractStatus: "active",
  accountStatus: "active",
  region: "United States",
  preferredLanguage: "English",
} as const;

export interface CustomerRecord {
  _id: string;
  name: string;
  email: string;
  tier: "free" | "pro" | "enterprise";
  rank: "standard" | "silver" | "gold";
  planName: string;
  contractStatus: "active" | "expired" | "none";
  accountStatus: "active" | "suspended";
  region: string;
  preferredLanguage: string;
}

const customerSchema = new Schema<CustomerRecord>(
  {
    _id: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    tier: { type: String, enum: ["free", "pro", "enterprise"], required: true },
    rank: { type: String, enum: ["standard", "silver", "gold"], required: true },
    planName: { type: String, required: true, trim: true },
    contractStatus: {
      type: String,
      enum: ["active", "expired", "none"],
      required: true,
    },
    accountStatus: {
      type: String,
      enum: ["active", "suspended"],
      required: true,
    },
    region: { type: String, required: true, trim: true },
    preferredLanguage: { type: String, required: true, trim: true },
  },
  {
    collection: "customers",
    timestamps: true,
    versionKey: false,
  },
);

export const Customer =
  (mongoose.models.Customer as Model<CustomerRecord> | undefined) ??
  mongoose.model<CustomerRecord>("Customer", customerSchema);
