import type { CreativeIntent } from "@/types/director";

export type MoodId =
  | "emotional"
  | "fun"
  | "energetic"
  | "nostalgic"
  | "elegant"
  | "cinematic";

export type ClarificationField = "milestone" | "mood";

export interface ClarificationPrompt {
  field: ClarificationField;
  question: string;
  quickReplies: Array<{ label: string; value: string }>;
}

export interface ConversationTurn {
  id: string;
  role: "user" | "director";
  text: string;
}

const MOOD_KEYWORDS: Array<{ mood: MoodId; pattern: RegExp }> = [
  {
    mood: "emotional",
    pattern: /\b(emotional|heartfelt|touching|tears|love|bhavuk|pyar|dil)\b/i,
  },
  {
    mood: "fun",
    pattern: /\b(fun|funny|masti|mazak|celebration|party|happy|khushi)\b/i,
  },
  {
    mood: "energetic",
    pattern: /\b(energetic|fast|beat|dance|josh|tez|dhamaka)\b/i,
  },
  {
    mood: "nostalgic",
    pattern: /\b(nostalgic|purani|old|memories|yaad|yaadein|vintage)\b/i,
  },
  {
    mood: "elegant",
    pattern: /\b(elegant|royal|classy|shandaar|simple|graceful)\b/i,
  },
  {
    mood: "cinematic",
    pattern: /\b(cinematic|film|movie|filmy|grand)\b/i,
  },
];

export function detectMoodFromText(text: string): MoodId | null {
  for (const item of MOOD_KEYWORDS) {
    if (item.pattern.test(text)) {
      return item.mood;
    }
  }
  return null;
}

export function detectMilestoneFromText(text: string): number | null {
  const match = text.match(
    /\b(\d{1,3})\s*(?:st|nd|rd|th)?\s*(?:year|years|saal|sal|anniversary|birthday|bday)?\b/i
  );
  if (!match) return null;
  const num = parseInt(match[1], 10);
  if (Number.isNaN(num) || num < 1 || num > 120) return null;
  return num;
}

/**
 * Determines whether one brief, genuinely useful clarification question should be
 * asked before generating the creative plan, without repeating already-known details.
 */
export function evaluateClarificationStep(
  combinedPrompt: string,
  intentHint: Partial<CreativeIntent> | null,
  askedFields: ClarificationField[]
): ClarificationPrompt | null {
  const lower = combinedPrompt.toLowerCase();
  const isAnniversaryOrBirthday =
    intentHint?.occasion === "anniversary" ||
    intentHint?.occasion === "birthday" ||
    /\b(anniversary|shaadi|birthday|bday|janamdin)\b/i.test(lower);

  const hasMilestone =
    typeof intentHint?.milestone_years === "number" ||
    detectMilestoneFromText(combinedPrompt) !== null;

  if (
    isAnniversaryOrBirthday &&
    !hasMilestone &&
    !askedFields.includes("milestone")
  ) {
    const isAnniv =
      intentHint?.occasion === "anniversary" ||
      /\b(anniversary|shaadi)\b/i.test(lower);
    return {
      field: "milestone",
      question: isAnniv
        ? "Kitne saal ki anniversary hai? (How many years?)"
        : "Kaunsa birthday hai ya kitne saal pure hue? (Which birthday or milestone?)",
      quickReplies: isAnniv
        ? [
            { label: "25 years", value: "25 years" },
            { label: "50 years", value: "50 years" },
            { label: "10 years", value: "10 years" },
            { label: "1st year", value: "1 year" },
          ]
        : [
            { label: "1st birthday", value: "1st birthday" },
            { label: "18th birthday", value: "18th birthday" },
            { label: "21st birthday", value: "21st birthday" },
            { label: "50th birthday", value: "50th birthday" },
          ],
    };
  }

  const hasMood =
    detectMoodFromText(combinedPrompt) !== null ||
    Boolean(intentHint?.mood && /\b(emotional|fun|energetic|nostalgic|elegant|cinematic)\b/i.test(lower));

  if (!hasMood && !askedFields.includes("mood")) {
    return {
      field: "mood",
      question:
        "Aap emotional video chahte hain ya celebration wala? (Emotional or celebration mood?)",
      quickReplies: [
        { label: "Emotional & Heartfelt", value: "emotional" },
        { label: "Celebration & Fun", value: "fun celebration" },
        { label: "Nostalgic Memories", value: "nostalgic" },
        { label: "Cinematic & Grand", value: "cinematic" },
      ],
    };
  }

  return null;
}
