export interface OccasionPreset {
  id: string;
  name: string;
  suggestedTitle: string;
  closingMessage: string;
  suggestedCaptions: string[];
  recommendedMusicMood: string;
  recommendedColor: string;
  guidedShots: string[];
}

export const OCCASION_PRESETS: OccasionPreset[] = [
  {
    id: "birthday",
    name: "Birthday",
    suggestedTitle: "Happy Birthday!",
    closingMessage: "Cheers to another wonderful year",
    suggestedCaptions: ["Growing up so fast", "Wish big today", "Celebration time"],
    recommendedMusicMood: "Upbeat Celebration",
    recommendedColor: "#EBC6D4",
    guidedShots: [
      "A smiling portrait of the birthday person",
      "A favourite childhood or throwback photo",
      "Cake cutting or candle-blowing moment",
    ],
  },
  {
    id: "anniversary",
    name: "Anniversary",
    suggestedTitle: "Happy Anniversary",
    closingMessage: "Here is to many more years together",
    suggestedCaptions: ["Where it began", "Every season with you", "Forever grateful"],
    recommendedMusicMood: "Nostalgic Acoustic",
    recommendedColor: "#D8C9ED",
    guidedShots: [
      "An early photo from your wedding or first year",
      "A recent warm portrait together",
      "A favourite trip or family celebration",
    ],
  },
  {
    id: "wedding",
    name: "Wedding",
    suggestedTitle: "Together Forever",
    closingMessage: "Two families, one home",
    suggestedCaptions: ["Moments of grace", "Sacred promises", "Blessed & grateful"],
    recommendedMusicMood: "Cinematic Instrumental",
    recommendedColor: "#CBD8EE",
    guidedShots: [
      "Ceremony or garland-exchange moment",
      "Close-up of rings, henna, or floral details",
      "Warm portrait with parents and elders",
    ],
  },
  {
    id: "pre-wedding",
    name: "Pre-wedding",
    suggestedTitle: "Our Love Story",
    closingMessage: "Forever begins soon",
    suggestedCaptions: ["In every quiet glance", "Walking into forever", "Save the date"],
    recommendedMusicMood: "Romantic Instrumental",
    recommendedColor: "#EBC6D4",
    guidedShots: [
      "Close-up of hands together",
      "Walking together naturally in golden hour",
      "A candid laughing moment",
    ],
  },
  {
    id: "friendship",
    name: "Friendship",
    suggestedTitle: "To the Best Days",
    closingMessage: "Grateful for friends like family",
    suggestedCaptions: ["Unfiltered laughs", "Late-night talks", "Always got your back"],
    recommendedMusicMood: "Upbeat Celebration",
    recommendedColor: "#CBD8EE",
    guidedShots: [
      "Group candid laugh together",
      "A road trip or café memory",
      "An old throwback photo vs today",
    ],
  },
  {
    id: "family-memories",
    name: "Family",
    suggestedTitle: "Home Is a Person",
    closingMessage: "Always together, always home",
    suggestedCaptions: ["Little moments", "Around the table", "Our favourite people"],
    recommendedMusicMood: "Emotional Piano",
    recommendedColor: "#CBD8EE",
    guidedShots: [
      "Multi-generation photo with grandparents and kids",
      "A candid meal or living-room smile",
      "Everyday porch or garden moment",
    ],
  },
  {
    id: "graduation-farewell",
    name: "Farewell & Graduation",
    suggestedTitle: "Proud of You",
    closingMessage: "Wishing you bright new beginnings",
    suggestedCaptions: ["Hard work paid off", "Memories we keep", "Until we meet again"],
    recommendedMusicMood: "Cinematic Instrumental",
    recommendedColor: "#CBD8EE",
    guidedShots: [
      "Milestone portrait in gown or farewell attire",
      "Smiling with classmates or colleagues",
      "Proud moment with family",
    ],
  },
  {
    id: "festivals",
    name: "Festivals",
    suggestedTitle: "Festive Glow",
    closingMessage: "Light, warmth & togetherness",
    suggestedCaptions: ["Diyas & laughter", "Traditions we love", "Sweet celebrations"],
    recommendedMusicMood: "Nostalgic Acoustic",
    recommendedColor: "#EBC6D4",
    guidedShots: [
      "Warm lamps, rangoli, or festive lights",
      "Family dressed in traditional wear",
      "Candid sweets or gift-sharing moment",
    ],
  },
  {
    id: "tributes",
    name: "Tribute",
    suggestedTitle: "A Lifetime of Love",
    closingMessage: "With deepest gratitude & love",
    suggestedCaptions: ["Thank you for everything", "Years of kindness", "Forever cherished"],
    recommendedMusicMood: "Calm & Elegant",
    recommendedColor: "#D8C9ED",
    guidedShots: [
      "A warm classic portrait",
      "An earlier family album photograph",
      "A gentle moment with loved ones",
    ],
  },
  {
    id: "lifestyle",
    name: "Lifestyle",
    suggestedTitle: "Life Lately",
    closingMessage: "Small joys, every day",
    suggestedCaptions: ["Morning light", "Slow afternoons", "Weekend recap"],
    recommendedMusicMood: "Calm & Elegant",
    recommendedColor: "#FAF6EF",
    guidedShots: [
      "Morning tea or coffee in sunlight",
      "A peaceful walk or favourite corner",
      "A candid smile",
    ],
  },
  {
    id: "travel",
    name: "Travel",
    suggestedTitle: "Places We Loved",
    closingMessage: "Every mile was a memory",
    suggestedCaptions: ["Golden horizons", "Wandering together", "Wish we were back"],
    recommendedMusicMood: "Nostalgic Acoustic",
    recommendedColor: "#CBD8EE",
    guidedShots: [
      "A wide scenic view or landmark together",
      "Candid street or café moment",
      "Sunset or golden-hour portrait",
    ],
  },
  {
    id: "custom",
    name: "Custom Occasion",
    suggestedTitle: "Special Memories",
    closingMessage: "Made with love",
    suggestedCaptions: ["A moment worth keeping", "Remembering today", "Our story"],
    recommendedMusicMood: "Emotional Piano",
    recommendedColor: "#D8C9ED",
    guidedShots: [
      "An opening portrait or scene setter",
      "3 to 6 favourite snapshots from the day",
      "A warm closing smile",
    ],
  },
];

export function getOccasionPreset(occasionId: string): OccasionPreset {
  return (
    OCCASION_PRESETS.find((o) => o.id === occasionId) ??
    OCCASION_PRESETS[OCCASION_PRESETS.length - 1]
  );
}

export interface PersonalizedOccasionContext {
  occasionId: string;
  occasionLabel: string;
  titleText: string;
  closingText: string;
  recommendedMusicMood: string;
  recommendedColor: string;
  recipientName?: string;
  milestoneNumber?: number;
}

/**
 * Dynamically personalizes opening/closing messages, music mood, and color
 * treatment for any occasion without altering the underlying animation style.
 */
export function personalizeOccasionContext(params: {
  occasionId?: string;
  recipientName?: string;
  milestoneNumber?: number;
  customOpening?: string;
  customClosing?: string;
}): PersonalizedOccasionContext {
  const occasionId = params.occasionId?.trim() || "custom";
  const preset = getOccasionPreset(occasionId);
  const milestone =
    typeof params.milestoneNumber === "number" && params.milestoneNumber > 0
      ? params.milestoneNumber
      : undefined;
  const recipient = params.recipientName?.trim() || undefined;

  let titleText = params.customOpening?.trim() || preset.suggestedTitle;
  if (!params.customOpening?.trim()) {
    if (occasionId === "anniversary" && milestone) {
      titleText = `${milestone} Years Together`;
    } else if (occasionId === "birthday" && milestone) {
      titleText = `${milestone} Wonderful Years`;
    } else if (recipient && occasionId === "birthday") {
      titleText = `Happy Birthday, ${recipient}`;
    } else if (recipient && occasionId === "anniversary") {
      titleText = `Celebrating ${recipient}`;
    } else if (recipient) {
      titleText = `${preset.suggestedTitle} · ${recipient}`;
    }
  }

  let closingText = params.customClosing?.trim() || preset.closingMessage;
  if (!params.customClosing?.trim() && recipient) {
    closingText = `Made with love for ${recipient}`;
  }

  return {
    occasionId,
    occasionLabel: preset.name,
    titleText,
    closingText,
    recommendedMusicMood: preset.recommendedMusicMood,
    recommendedColor: preset.recommendedColor,
    recipientName: recipient,
    milestoneNumber: milestone,
  };
}
