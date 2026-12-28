export type SupportedLocale = "en" | "hi";

export interface LocaleOption {
  code: SupportedLocale;
  label: string;
  nativeLabel: string;
  available: boolean;
}

export const LOCALE_OPTIONS: LocaleOption[] = [
  { code: "en", label: "English", nativeLabel: "English", available: true },
  { code: "hi", label: "Hindi", nativeLabel: "हिन्दी", available: true },
];

export const UI_COPY = {
  en: {
    brandWordmark: "igedits_ai",
    tagline: "From Memories to Movies in Minutes.",
    navHome: "Home",
    navExplore: "Explore",
    navCurrentProject: "Current Creation",
    heroGreeting: "Every memory has a story.",
    heroQuestion: "What shall we create today?",
    tapToSpeak: "Tap to speak",
    inputPlaceholder: "Or tell us what you have in mind...",
    createVideoBtn: "Continue",
    inspirationHeading: "Inspiration from real moments",
    browseAllStyles: "Browse all styles",
    stage1: "Tell us your idea",
    stage2: "Choose a suggested style",
    stage3: "Add your memories",
    stage4: "Preview and download",
    recommendedHeading: "Suggested styles for your story",
    pickForMe: "Choose the best style for me",
    showAnotherStyle: "Show another style",
    addPhotosHeading: "Add your memories",
    addPhotosBtn: "Add Photos",
    guidedToggle: "Need photo ideas? (Optional)",
    createMyVideo: "Create My Video",
    privacyShort: "Photos stay on your device.",
    playAction: "Play",
    changeAction: "Tell us what to change",
    downloadAction: "Download",
    moreOptions: "Edit Details & More Options",
  },
  hi: {
    brandWordmark: "igedits_ai",
    tagline: "From Memories to Movies in Minutes.",
    navHome: "होम",
    navExplore: "स्टाइल्स देखें",
    navCurrentProject: "मौजूदा वीडियो",
    heroGreeting: "हर याद की एक कहानी होती है।",
    heroQuestion: "आज हम कौन सा वीडियो बनाएं?",
    tapToSpeak: "बोलने के लिए दबाएं",
    inputPlaceholder: "या जो मन में है यहाँ लिखें...",
    createVideoBtn: "आगे बढ़ें",
    inspirationHeading: "कुछ प्यारे वीडियो आइडियाज़",
    browseAllStyles: "सभी स्टाइल्स देखें",
    stage1: "अपना आइडिया बताएं",
    stage2: "पसंदीदा स्टाइल चुनें",
    stage3: "अपनी फ़ोटो जोड़ें",
    stage4: "देखें और डाउनलोड करें",
    recommendedHeading: "आपकी कहानी के लिए चुने हुए स्टाइल्स",
    pickForMe: "मेरे लिए सबसे अच्छा चुनें",
    showAnotherStyle: "दूसरे स्टाइल दिखाएं",
    addPhotosHeading: "अपनी यादें जोड़ें",
    addPhotosBtn: "फ़ोटो चुनें",
    guidedToggle: "फ़ोटो लेने के आइडिया चाहिए? (वैकल्पिक)",
    createMyVideo: "मेरा वीडियो बनाएं",
    privacyShort: "आपकी फ़ोटो सिर्फ़ आपके फ़ोन या कंप्यूटर पर रहती हैं।",
    playAction: "चलाएं",
    changeAction: "बताएं क्या बदलना है",
    downloadAction: "डाउनलोड करें",
    moreOptions: "अन्य बदलाव और विकल्प",
  },
} as const;
