export interface DemoCustomerProfile {
  id: string;
  name: string;
  tier: "free" | "pro" | "enterprise";
  rank: "standard" | "silver" | "gold";
  planName: string;
  contractStatus: "active" | "expired" | "none";
  accountStatus: "active" | "suspended";
}
