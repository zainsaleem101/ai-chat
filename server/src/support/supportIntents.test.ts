import assert from "node:assert/strict";
import test from "node:test";
import { isExplicitHumanSupportRequest } from "./supportIntents";

test("detects explicit requests for a human supporter", () => {
  for (const message of [
    "Can I talk to a real supporter?",
    "I need a human agent, please.",
    "Please connect me with a person.",
  ]) {
    assert.equal(isExplicitHumanSupportRequest(message), true, message);
  }
});

test("does not create human-support requests for unrelated or declined escalation", () => {
  for (const message of [
    "Can you help me with my order?",
    "I don't want to speak to a human.",
    "What is the difference between human and machine learning?",
  ]) {
    assert.equal(isExplicitHumanSupportRequest(message), false, message);
  }
});
