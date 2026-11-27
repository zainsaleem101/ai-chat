const HUMAN_SUPPORT_REQUEST =
  /\b(?:talk|speak|connect|transfer|escalate|reach|want|need|request|put me through|let me speak|get me)\b.{0,60}\b(?:human|person|real supporter|supporter|live agent|support agent|representative|someone real)\b|\b(?:human agent|human support|real person|real human|real supporter|live agent|support representative|human please)\b/i;

const NEGATED_HUMAN_SUPPORT_REQUEST =
  /\b(?:don't|do not|never|no longer|not)\b.{0,35}\b(?:want|need|request|connect|transfer|speak|talk|escalate)\b.{0,35}\b(?:human|person|agent|supporter|representative)\b/i;

export function isExplicitHumanSupportRequest(text: string): boolean {
  if (NEGATED_HUMAN_SUPPORT_REQUEST.test(text)) return false;
  return HUMAN_SUPPORT_REQUEST.test(text);
}
