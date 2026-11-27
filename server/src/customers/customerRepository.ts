import mongoose from "mongoose";
import {
  Customer,
  DEMO_CUSTOMER_DEFAULTS,
  DEMO_CUSTOMER_ID,
  type CustomerRecord,
} from "./customer";

export type DemoCustomerUpdate =
  | { field: "tier"; value: CustomerRecord["tier"] }
  | { field: "rank"; value: CustomerRecord["rank"] };

let connectionPromise: Promise<typeof mongoose> | undefined;

export async function connectToMongo(uri: string): Promise<void> {
  if (mongoose.connection.readyState === 1) {
    return;
  }

  if (mongoose.connection.readyState !== 2 || !connectionPromise) {
    connectionPromise = mongoose
      .connect(uri, { serverSelectionTimeoutMS: 5_000 })
      .catch((error: unknown) => {
        connectionPromise = undefined;
        throw error;
      });
  }

  await connectionPromise;
}

export async function seedDemoCustomer(uri: string): Promise<CustomerRecord> {
  await connectToMongo(uri);

  const customer = await Customer.findOneAndUpdate(
    { _id: DEMO_CUSTOMER_ID },
    { $set: DEMO_CUSTOMER_DEFAULTS },
    {
      new: true,
      upsert: true,
      runValidators: true,
      setDefaultsOnInsert: true,
    },
  )
    .lean<CustomerRecord>()
    .exec();

  if (!customer) {
    throw new Error("MongoDB did not return the seeded demo customer.");
  }

  return customer;
}

export async function findDemoCustomer(uri: string): Promise<CustomerRecord | null> {
  await connectToMongo(uri);
  await Customer.updateOne(
    { _id: DEMO_CUSTOMER_ID, rank: { $exists: false } },
    { $set: { rank: DEMO_CUSTOMER_DEFAULTS.rank } },
    { runValidators: true },
  ).exec();
  return Customer.findById(DEMO_CUSTOMER_ID).lean<CustomerRecord>().exec();
}

export async function updateDemoCustomer(
  uri: string,
  update: DemoCustomerUpdate,
): Promise<CustomerRecord> {
  await connectToMongo(uri);

  const setFields =
    update.field === "tier"
      ? {
          tier: update.value,
          planName:
            update.value === "free"
              ? "Demo Free"
              : update.value === "pro"
                ? "Demo Pro"
                : "Demo Enterprise",
        }
      : { rank: update.value };
  const customer = await Customer.findOneAndUpdate(
    { _id: DEMO_CUSTOMER_ID },
    { $set: setFields },
    { new: true, runValidators: true },
  )
    .lean<CustomerRecord>()
    .exec();

  if (!customer) {
    throw new Error("The demo customer was not found for account update.");
  }

  return customer;
}
