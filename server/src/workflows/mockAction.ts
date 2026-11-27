import mongoose, { Schema, type Model } from "mongoose";

export interface MockActionRecord {
  _id: string;
  customerId: string;
  roomName: string;
  actionType: "refund_simulation";
  amountCents: number;
  summary: string;
  status: "simulated";
  moneyMoved: false;
}

const mockActionSchema = new Schema<MockActionRecord>(
  {
    _id: { type: String, required: true },
    customerId: { type: String, required: true, index: true },
    roomName: { type: String, required: true, index: true },
    actionType: { type: String, enum: ["refund_simulation"], required: true },
    amountCents: { type: Number, required: true, min: 1, max: 5_000 },
    summary: { type: String, required: true, trim: true, maxlength: 500 },
    status: { type: String, enum: ["simulated"], required: true },
    moneyMoved: {
      type: Boolean,
      required: true,
      validate: {
        validator: (value: boolean) => value === false,
        message: "Demo actions must never move money.",
      },
    },
  },
  {
    collection: "demo_mock_actions",
    timestamps: true,
    versionKey: false,
  },
);

export const MockAction =
  (mongoose.models.MockAction as Model<MockActionRecord> | undefined) ??
  mongoose.model<MockActionRecord>("MockAction", mockActionSchema);
