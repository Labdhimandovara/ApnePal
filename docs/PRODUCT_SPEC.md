# Product Specification — From Memories to Movies in Minutes

## 1. Product Vision
**From Memories to Movies in Minutes** is a privacy-first, AI-powered personal video director designed for people with zero video editing experience—especially parents, grandparents, senior citizens, and families celebrating special occasions.

The experience feels like talking to a friendly personal videographer rather than operating a timeline editor.

## 2. Target Audience
- Parents and grandparents
- Senior citizens
- People with no video editing experience
- Families celebrating birthdays, anniversaries, weddings, and milestones
- Couples creating wedding and pre-wedding keepsakes
- Students and casual reel creators

## 3. Core Principles
1. **Zero Technical Jargon:** No timelines, keyframes, codecs, or layer tracks in the default experience.
2. **One Clear Action Per Step:** Large, accessible controls (minimum 48px touch targets), readable typography (16–18px+), high contrast.
3. **Privacy-First by Default:** Personal photos and clips stay on the user's device in browser memory during Phase 1. No compulsory login, no server uploads of personal media, no `localStorage` persistence of personal media.
4. **Honest Capability Boundaries:** Planned features (AI editing, voice input, video rendering) are clearly marked as upcoming rather than simulated.

## 4. Phase 1 Scope (Implemented)
- Editorial, warm homepage with clear creation paths, occasion categories, 4-step overview, feature transparency, and privacy commitment.
- Interactive 5-step creation flow:
  1. Choose Creation Method (Template, Describe with Voice/Text [upcoming notice], or Trending Styles)
  2. Select Occasion
  3. Select Style (adaptive template cards with photo count guidance & guided shot previews)
  4. Add Photos (local drag-and-drop & file picker, type/size validation, local preview, reorder, remove, clear session, object URL cleanup)
  5. Project Summary (complete review of selections, photo count vs. template recommendation, honest Phase 1 status)
- FastAPI backend serving validated category and adaptive template metadata.
- Bilingual-ready UI architecture (English active, Hindi/regional language selector scaffolded).

## 5. Future Phases (Planned)
- **Phase 2:** Guided photography capture mode, local browser-based slideshow/video preview & rendering (WebCodecs / FFmpeg.wasm), audio/music selection.
- **Phase 3:** Conversational AI editing (Gemini API converting natural language like *"Starting thodi fast kar do"* into structured timeline operations with undo/redo/scene locking).
- **Phase 4:** Voice input/output (Web Speech API / Whisper), face-aware framing (MediaPipe), beat-synced music (Librosa), and Trend Intelligence module.
