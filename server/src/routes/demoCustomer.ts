import { Router } from "express";
import rateLimit from "express-rate-limit";
import type { ServerConfig } from "../config";
import {
  findDemoCustomer,
  seedDemoCustomer,
} from "../customers/customerRepository";
import type { CustomerRecord } from "../customers/customer";
import {
  seedDemoSupporters,
} from "../support/supportRepository";
import type { SupporterRecord } from "../support/supporter";

interface DemoCustomerRouteDependencies {
  findCustomer: (uri: string) => Promise<CustomerRecord | null>;
  seedCustomer: (uri: string) => Promise<CustomerRecord>;
  seedSupporters: (uri: string) => Promise<SupporterRecord[]>;
}

const defaultDependencies: DemoCustomerRouteDependencies = {
  findCustomer: findDemoCustomer,
  seedCustomer: seedDemoCustomer,
  seedSupporters: seedDemoSupporters,
};

export function createDemoCustomerRouter(
  config: ServerConfig,
  dependencies: DemoCustomerRouteDependencies = defaultDependencies,
) {
  const router = Router();

  router.get("/me", async (_request, response) => {
    if (!config.mongoUri) {
      response.status(503).json({ error: "MongoDB is not configured." });
      return;
    }

    try {
      const customer = await dependencies.findCustomer(config.mongoUri);
      if (!customer) {
        response.status(404).json({ error: "The demo customer has not been seeded." });
        return;
      }

      response.json({
        customer: {
          id: customer._id,
          name: customer.name,
          tier: customer.tier,
          rank: customer.rank,
          planName: customer.planName,
          contractStatus: customer.contractStatus,
          accountStatus: customer.accountStatus,
        },
      });
    } catch (error) {
      console.error("Failed to load the demo customer.", {
        errorName: error instanceof Error ? error.name : "UnknownError",
      });
      response.status(503).json({ error: "Could not load the demo customer." });
    }
  });

  router.post(
    "/seed",
    rateLimit({
      windowMs: 60_000,
      limit: 3,
      standardHeaders: "draft-8",
      legacyHeaders: false,
    }),
    async (_request, response) => {
      if (!config.demoSeedEnabled) {
        response.status(404).json({ error: "Demo customer seeding is disabled." });
        return;
      }

      if (!config.mongoUri) {
        response.status(503).json({ error: "MongoDB is not configured." });
        return;
      }

      try {
        const [customer, supporters] = await Promise.all([
          dependencies.seedCustomer(config.mongoUri),
          dependencies.seedSupporters(config.mongoUri),
        ]);
        response.json({
          customer: {
            id: customer._id,
            name: customer.name,
            email: customer.email,
            tier: customer.tier,
            rank: customer.rank,
            planName: customer.planName,
            contractStatus: customer.contractStatus,
            accountStatus: customer.accountStatus,
            region: customer.region,
            preferredLanguage: customer.preferredLanguage,
          },
          supporters: supporters.map((supporter) => ({
            id: supporter._id,
            name: supporter.name,
            email: supporter.email,
            team: supporter.team,
            timeZone: supporter.timeZone,
            skills: supporter.skills,
          })),
        });
      } catch (error) {
        console.error("Failed to seed demo support data.", {
          errorName: error instanceof Error ? error.name : "UnknownError",
        });
        response.status(500).json({ error: "Could not seed demo support data." });
      }
    },
  );

  return router;
}
