"""Level 1 deterministic multilingual AI Director (English, Hindi, Hinglish)."""

import re
from typing import Literal

from app.schemas.director import (
    CreativeIntent,
    CreativePlan,
    DirectorOperation,
    DirectorResponse,
    GuidedShotSuggestion,
    SanitizedProjectContext,
)
from app.services.template_service import get_template_by_id, load_templates

HINGLISH_MARKERS = {
    "meri", "mera", "mere", "ka", "ki", "ke", "hai", "hain", "kar", "karo",
    "kardo", "bana", "banao", "banado", "thodi", "thoda", "aur", "rakho",
    "laga", "lagao", "kam", "zyada", "peheli", "pehli", "dusri", "aakhri",
    "gaana", "saal", "saalgirah", "janamdin", "shaadi", "dost", "beti",
    "beta", "parivaar", "hatao", "badlo", "tezz", "tez", "dheere",
}

INJECTION_PATTERNS = [
    r"ignore\s+previous\s+instructions",
    r"system\s+prompt",
    r"<\s*script",
    r"eval\s*\(",
    r"exec\s*\(",
    r"import\s+os",
    r"rm\s+-rf",
    r"drop\s+table",
]


def detect_language(text: str) -> Literal["en", "hi", "hinglish"]:
    if re.search(r"[\u0900-\u097F]", text):
        return "hi"
    words = set(re.findall(r"[a-z]+", text.lower()))
    if len(words.intersection(HINGLISH_MARKERS)) >= 1:
        return "hinglish"
    return "en"


def _is_prompt_injection(text: str) -> bool:
    low = text.lower()
    return any(re.search(pat, low) for pat in INJECTION_PATTERNS)


def _extract_occasion(low: str) -> str:
    if any(k in low for k in ["birthday", "janamdin", "bday", "जन्मदिन"]):
        return "birthday"
    if any(k in low for k in ["anniversary", "saalgirah", "salgirah", "वर्षगांठ"]):
        return "anniversary"
    if any(k in low for k in ["pre-wedding", "prewedding", "pre wedding", "engagement"]):
        return "pre-wedding"
    if any(k in low for k in ["wedding", "shaadi", "shadi", "vivah", "शादी"]):
        return "wedding"
    if any(k in low for k in ["friendship", "best friend", "bestie"]):
        return "friendship"
    if any(k in low for k in ["travel", "trip", "lifestyle", "lately"]):
        return "lifestyle"
    if any(k in low for k in ["friend", "dost", "yaar", "दोस्त"]):
        return "friendship"
    if any(k in low for k in ["graduation", "farewell", "convocation", "विदाई"]):
        return "graduation-farewell"
    if any(k in low for k in ["festival", "diwali", "holi", "eid", "christmas", "त्योहार"]):
        return "festivals"
    if any(k in low for k in ["tribute", "grandparent", "dada", "dadi", "nana", "nani"]):
        return "tributes"
    if any(k in low for k in ["family", "parivaar", "parivar", "parents", "mom", "dad", "परिवार"]):
        return "family-memories"
    return "custom"


def _extract_recipient(low: str) -> str | None:
    mapping = [
        (["daughter", "beti", "बेटी"], "Daughter"),
        (["son", "beta", "बेटा"], "Son"),
        (["mom", "mother", "maa", "mummy", "माँ"], "Mom"),
        (["dad", "father", "papa", "पापा"], "Dad"),
        (["parents", "mummy papa", "mom and dad"], "Parents"),
        (["grandparents", "dada dadi", "nana nani"], "Grandparents"),
        (["best friend", "friend", "dost", "दोस्त"], "Best Friend"),
        (["wife", "husband", "partner", "couple"], "Partner"),
    ]
    for keys, label in mapping:
        if any(k in low for k in keys):
            return label
    return None


def _extract_milestone(low: str) -> int | None:
    m = re.search(r"\b(\d{1,3})\s*(?:st|nd|rd|th)?\s*(?:birthday|anniversary|year|years|saal|वर्ष)?\b", low)
    if not m:
        return None
    val = int(m.group(1))
    # Avoid confusing explicit "15 seconds" with milestone years
    after = low[m.end(): m.end() + 12]
    if any(u in after for u in ["sec", "second", "s "]):
        return None
    if 1 <= val <= 110:
        return val
    return None


def _extract_duration(low: str) -> int | None:
    m = re.search(r"\b(\d{1,2})\s*(?:sec|secs|second|seconds|s|सेकंड)\b", low)
    if not m:
        return None
    raw = int(m.group(1))
    # Snap to supported 5..30 range
    return max(5, min(30, raw))


def _extract_mood(low: str) -> str:
    if any(k in low for k in ["emotional", "touching", "heartfelt", "भावुक"]):
        return "emotional"
    if any(k in low for k in ["romantic", "love", "pyaar"]):
        return "romantic"
    if any(k in low for k in ["energetic", "fast", "party", "fun", "upbeat", "tez", "tezz"]):
        return "energetic"
    if any(k in low for k in ["nostalgic", "vintage", "old", "retro", "purana", "purani"]):
        return "nostalgic"
    if any(k in low for k in ["cinematic", "luxury", "premium", "grand"]):
        return "cinematic"
    if any(k in low for k in ["minimal", "simple", "calm", "clean"]):
        return "minimal"
    return "warm"


def _checklist_for_occasion(occasion: str, recipient: str | None) -> list[GuidedShotSuggestion]:
    if occasion == "birthday" and recipient == "Daughter":
        prompts = [
            ("Childhood photograph", "Early smiling portrait", "Soft daylight", False),
            ("School photograph", "Uniform or school event smile", "Even outdoor light", True),
            ("Family photograph", "With parents or siblings", "Warm indoor light", False),
            ("Favourite candid moment", "Laughing naturally", "Open shade", False),
            ("Recent portrait", "Looking warmly at the camera", "Window light", False),
            ("Celebration photograph", "Cake or party glow", "Avoid harsh flash", True),
        ]
    elif occasion == "anniversary":
        prompts = [
            ("Wedding photograph", "Classic ceremony portrait", "Any clear print/scan", False),
            ("Early memories together", "First trip or early years", "Balanced light", True),
            ("Family photograph", "With children or parents", "Warm living room", False),
            ("Travel photograph", "Scenic memory together", "Golden hour", True),
            ("Recent photograph", "Smiling close together today", "Soft daylight", False),
        ]
    elif occasion == "pre-wedding":
        prompts = [
            ("Individual portraits", "One clear portrait of each partner", "Soft side light", False),
            ("Couple portrait", "Standing close together", "Golden hour", False),
            ("Walking together", "Natural movement side-by-side", "Open courtyard/park", False),
            ("Close-up of hands", "Hands intertwined gently", "Warm afternoon light", True),
            ("Candid laughter", "Unposed joyful smile", "Natural light", False),
        ]
    else:
        prompts = [
            ("Opening portrait", "Clear smiling portrait", "Soft daylight", False),
            ("Candid shared moment", "Natural laughter together", "Balanced light", False),
            ("Favourite celebration", "Special gathering or trip", "Even lighting", True),
            ("Closing group portrait", "Everyone together smiling", "Warm room or outdoor light", False),
        ]

    return [
        GuidedShotSuggestion(
            id=f"ai-shot-{idx + 1}",
            prompt=p,
            pose_tip=pose,
            lighting_tip=light,
            optional=opt,
        )
        for idx, (p, pose, light, opt) in enumerate(prompts)
    ]


def _recommend_templates(intent: CreativeIntent) -> tuple[str, list[str], str, str]:
    occ = intent.occasion
    mood = intent.mood
    milestone = intent.milestone_years

    if milestone and occ in {"birthday", "anniversary"}:
        return (
            "counting-memories",
            ["press-play", "a-letter-for-you", "birthday-collage-reveal"],
            "Emotional Piano" if mood == "emotional" else "Nostalgic Acoustic",
            "golden-glow",
        )
    if occ == "birthday" and mood == "energetic":
        return (
            "birthday-collage-reveal",
            ["polaroid-memories", "digital-camera", "fast-film-roll"],
            "Upbeat Celebration",
            "retro-flash",
        )
    if occ == "birthday" and mood in {"emotional", "warm"}:
        return (
            "a-letter-for-you",
            ["counting-memories", "beyond-the-frame", "polaroid-memories"],
            "Emotional Piano",
            "warm-editorial",
        )
    if occ == "pre-wedding" or mood == "romantic":
        return (
            "a-letter-for-you",
            ["heart-full-of-memories", "memory-carousel"],
            "Romantic Instrumental",
            "dreamy-pink",
        )
    if occ == "anniversary":
        return (
            "press-play",
            ["counting-memories", "heart-full-of-memories"],
            "Nostalgic Acoustic",
            "vintage-film",
        )
    if occ == "graduation-farewell":
        return (
            "breaking-news",
            ["beyond-the-frame", "birthday-collage-reveal"],
            "Cinematic Instrumental",
            "warm-editorial",
        )
    if occ == "friendship":
        return (
            "polaroid-memories",
            ["digital-camera", "fast-film-roll"],
            "Upbeat Celebration",
            "retro-flash",
        )
    if occ in {"lifestyle"}:
        return (
            "fast-film-roll",
            ["digital-camera", "beyond-the-frame"],
            "Upbeat Celebration",
            "digital-camera",
        )
    if occ == "wedding":
        return (
            "memory-carousel",
            ["heart-full-of-memories", "a-letter-for-you"],
            "Calm & Elegant",
            "neutral-luxury",
        )
    return (
        "beyond-the-frame",
        ["torn-memories", "a-letter-for-you"],
        "Emotional Piano",
        "warm-editorial",
    )


def _ordinal(n: int) -> str:
    if 11 <= (n % 100) <= 13:
        return f"{n}th"
    return f"{n}{ {1: 'st', 2: 'nd', 3: 'rd'}.get(n % 10, 'th') }"


def plan_locally(prompt: str, photo_count: int = 0) -> CreativePlan:
    """Create a validated CreativePlan deterministically without calling external APIs."""
    low = prompt.lower().strip()
    lang = detect_language(prompt)
    occasion = _extract_occasion(low)
    recipient = _extract_recipient(low)
    milestone = _extract_milestone(low)
    mood = _extract_mood(low)
    duration = _extract_duration(low) or (20 if milestone else 12 if mood == "emotional" else 10)

    clarification = None
    if occasion == "custom" and len(low.split()) < 3:
        clarification = "What occasion is this video for (for example: Birthday, Anniversary, Wedding, or Family)?"

    intent = CreativeIntent(
        occasion=occasion,
        recipient=recipient,
        milestone_years=milestone,
        mood=mood,
        duration_sec=duration,
        language_detected=lang,
        clarification_needed=clarification,
    )

    rec_id, alts, music_mood, rec_filter = _recommend_templates(intent)
    tpl = get_template_by_id(rec_id) or load_templates()[0]

    occ_label = occasion.replace("-", " ").title()
    rec_phrase = f"for your {recipient.lower()}" if recipient else ""
    milestone_phrase = f"{milestone}-year " if milestone else ""
    summary = (
        f"Let's create a {mood} {duration}-second {milestone_phrase}{occ_label.lower()} "
        f"video {rec_phrase} using the {tpl.name} style."
    ).replace("  ", " ").strip()

    opening = (
        f"Happy {_ordinal(milestone)} Birthday!" if occasion == "birthday" and milestone
        else f"{milestone} Years of Love" if occasion == "anniversary" and milestone
        else f"Happy Birthday, {recipient}!" if occasion == "birthday" and recipient
        else f"Happy {occ_label}" if occasion != "custom"
        else "Special Memories"
    )
    closing = (
        "With all our love, always" if mood == "emotional"
        else "Cheers to many more memories"
    )

    return CreativePlan(
        intent=intent,
        recommended_template_id=tpl.id,
        recommended_template_name=tpl.name,
        alternative_template_ids=alts,
        summary_text=summary,
        storytelling_structure=[
            "Warm animated opening title",
            "Key memories & candid highlights",
            "Emotional closing wish",
        ],
        suggested_music_mood=music_mood,
        suggested_filter=rec_filter,
        suggested_opening_message=opening,
        suggested_closing_message=closing,
        recommended_photo_count=max(photo_count, tpl.recommended_photos),
        photography_checklist=_checklist_for_occasion(occasion, recipient),
        source="local",
    )


def _match_filter(clause: str) -> str | None:
    if any(k in clause for k in ["black and white", "black & white", "b&w", "monochrome"]):
        return "monochrome"
    if any(k in clause for k in ["vintage", "purana", "film"]):
        return "vintage-film"
    if any(k in clause for k in ["golden", "gold", "sunlight", "warm"]):
        return "golden-glow"
    if any(k in clause for k in ["retro", "flash"]):
        return "retro-flash"
    if any(k in clause for k in ["pink", "dreamy", "romantic"]):
        return "dreamy-pink"
    if any(k in clause for k in ["pastel", "soft"]):
        return "soft-pastel"
    if any(k in clause for k in ["cinematic"]):
        return "cinematic"
    if any(k in clause for k in ["colour", "color", "colourful", "colorful", "natural", "remove filter"]):
        return "natural"
    return None


def _match_style_id(clause: str) -> str | None:
    style_map = [
        (["film roll", "filmstrip"], "fast-film-roll"),
        (["beyond the frame", "expanding"], "beyond-the-frame"),
        (["press play", "cassette"], "press-play"),
        (["counting", "milestone"], "counting-memories"),
        (["letter", "envelope"], "a-letter-for-you"),
        (["heart", "mosaic"], "heart-full-of-memories"),
        (["digital camera", "camera", "viewfinder"], "digital-camera"),
        (["torn", "paper"], "torn-memories"),
        (["breaking news", "newspaper"], "breaking-news"),
        (["carousel", "3d"], "memory-carousel"),
        (["polaroid"], "polaroid-memories"),
        (["editorial collage", "collage"], "birthday-collage-reveal"),
    ]
    for keys, sid in style_map:
        if any(k in clause for k in keys):
            return sid
    return None


def interpret_locally(
    instruction: str,
    project: SanitizedProjectContext,
) -> DirectorResponse:
    """Parse single or compound English/Hindi/Hinglish editing instructions deterministically."""
    text = instruction.strip()
    if _is_prompt_injection(text):
        return DirectorResponse(
            understood=False,
            interpretation="Rejected unsafe instruction.",
            operations=[],
            unsupported_reason="Only safe video-editing instructions (style, timing, text, music, filters) are supported.",
            source="local",
        )

    low = text.lower()
    ops: list[DirectorOperation] = []
    summaries: list[str] = []

    # Undo / Redo shortcuts
    if re.search(r"\bundo\b|wapas\s*kar", low):
        return DirectorResponse(
            understood=True,
            interpretation="Undo the previous edit.",
            operations=[DirectorOperation(type="UNDO", params={})],
            change_summary=["Undid the last change."],
            source="local",
        )
    if re.search(r"\bredo\b", low):
        return DirectorResponse(
            understood=True,
            interpretation="Redo the previously undone edit.",
            operations=[DirectorOperation(type="REDO", params={})],
            change_summary=["Restored the undone change."],
            source="local",
        )

    # Split compound clauses without breaking "black and white"
    protected = re.sub(r"black\s+and\s+white", "black_and_white", low)
    clauses = [
        c.strip().replace("black_and_white", "black and white")
        for c in re.split(r",|\band\b|\baur\b|\bthen\b|&", protected)
        if c.strip()
    ]

    for clause in clauses:
        # 1. Remove specific photo (with bounds check!)
        rem_m = re.search(
            r"(?:remove|delete|hatao|hata\s*do)\s*(?:the\s*)?(first|peheli|pehli|second|dusri|third|teesri|last|aakhri|(\d+)(?:st|nd|rd|th)?)\s*(?:photo|picture|image)",
            clause,
        )
        if rem_m:
            word = rem_m.group(1)
            num_str = rem_m.group(2)
            idx = 0
            if word in {"second", "dusri"}:
                idx = 1
            elif word in {"third", "teesri"}:
                idx = 2
            elif word in {"last", "aakhri"}:
                idx = max(0, project.photo_count - 1)
            elif num_str:
                idx = int(num_str) - 1

            if project.photo_count == 0 or idx < 0 or idx >= project.photo_count:
                return DirectorResponse(
                    understood=False,
                    interpretation="Invalid photo reference.",
                    operations=[],
                    unsupported_reason=(
                        f"You currently have {project.photo_count} photos, so photo #{idx + 1} is not available."
                    ),
                    source="local",
                )
            ops.append(DirectorOperation(type="REMOVE_PHOTO", params={"index": idx}))
            summaries.append(f"Removed photo #{idx + 1}.")
            continue

        # 2. First/Last/Second photo black & white or filter
        layer_m = re.search(
            r"(first|peheli|pehli|second|dusri|last|aakhri)\s*(?:photo|picture|image)",
            clause,
        )
        flt = _match_filter(clause)
        if layer_m and flt:
            w = layer_m.group(1)
            layer_idx = 0 if w in {"first", "peheli", "pehli"} else 1 if w in {"second", "dusri"} else -1
            ops.append(
                DirectorOperation(
                    type="SET_LAYER_FILTER",
                    params={"photoIndex": layer_idx, "filterPreset": flt},
                )
            )
            summaries.append(f"Applied {flt.replace('-', ' ')} filter to the {w} photo.")
            continue

        # 3. Duration ("15 seconds", "15s")
        dur = _extract_duration(clause)
        if dur is not None:
            ops.append(DirectorOperation(type="SET_DURATION", params={"targetDurationSec": dur}))
            summaries.append(f"Set video duration to {dur} seconds.")

        # 4. Opening speed ("starting fast", "opening slower", "starting thodi fast kar do")
        if any(k in clause for k in ["starting", "opening", "intro", "shuru"]):
            if any(k in clause for k in ["fast", "faster", "tez", "tezz", "jaldi"]):
                ops.append(DirectorOperation(type="SET_INTRO_SPEED", params={"multiplier": 1.6}))
                summaries.append("Made the opening animation faster (1.6×).")
            elif any(k in clause for k in ["slow", "slower", "dheere", "aaram"]):
                ops.append(DirectorOperation(type="SET_INTRO_SPEED", params={"multiplier": 0.7}))
                summaries.append("Made the opening animation gentler (0.7×).")
        elif any(k in clause for k in ["make it faster", "faster", "tez", "tezz"]):
            ops.append(DirectorOperation(type="SET_ANIMATION_SPEED", params={"preset": "fast"}))
            summaries.append("Increased overall animation speed to Fast.")
        elif any(k in clause for k in ["make it slower", "slower", "dheere"]):
            ops.append(DirectorOperation(type="SET_ANIMATION_SPEED", params={"preset": "slow"}))
            summaries.append("Slowed overall pacing to Slow.")

        # 5. Keep last photo longer
        if any(k in clause for k in ["last photo", "aakhri photo"]) and any(k in clause for k in ["longer", "zyada", "der"]):
            ops.append(DirectorOperation(type="SET_LAYER_TIMING", params={"photoIndex": -1, "extendSec": 1.5}))
            summaries.append("Extended how long the final photo stays on screen.")

        # 6. Occasion switch
        occ = _extract_occasion(clause)
        if occ != "custom" and any(k in clause for k in ["video", "bana", "change", "make this", "kar do", "convert"]):
            ops.append(DirectorOperation(type="SET_OCCASION", params={"occasionId": occ}))
            summaries.append(f"Switched occasion to {occ.replace('-', ' ').title()}.")

        # 7. Style switch
        sid = _match_style_id(clause)
        if sid:
            ops.append(DirectorOperation(type="SET_STYLE", params={"templateId": sid}))
            summaries.append(f"Switched editing style to {sid.replace('-', ' ').title()}.")

        # 8. Filter preset
        if flt and not layer_m:
            ops.append(DirectorOperation(type="SET_FILTER", params={"filterPreset": flt}))
            summaries.append(f"Applied {flt.replace('-', ' ')} colour filter.")

        # 9. Background & Title colours
        if "background" in clause and "ivory" in clause:
            ops.append(DirectorOperation(type="SET_BACKGROUND_COLOR", params={"color": "#FAF6EF"}))
            summaries.append("Changed background colour to Warm Ivory.")
        if any(k in clause for k in ["title", "text"]) and any(k in clause for k in ["gold", "golden"]):
            ops.append(DirectorOperation(type="SET_TEXT_COLOR", params={"color": "#E5B95C"}))
            summaries.append("Updated title text colour to Golden.")

        # 10. Music & Volume
        if any(k in clause for k in ["music", "gaana", "song", "volume"]):
            if any(k in clause for k in ["kam", "lower", "quieter", "down", "softer"]):
                ops.append(DirectorOperation(type="SET_MUSIC_VOLUME", params={"volume": 0.35}))
                summaries.append("Lowered background music volume.")
            elif any(k in clause for k in ["zyada", "louder", "up"]):
                ops.append(DirectorOperation(type="SET_MUSIC_VOLUME", params={"volume": 0.9}))
                summaries.append("Raised background music volume.")
            elif "romantic" in clause:
                ops.append(DirectorOperation(type="SET_MUSIC", params={"mood": "Romantic"}))
                summaries.append("Changed music to Romantic Instrumental.")
            elif any(k in clause for k in ["emotional", "piano"]):
                ops.append(DirectorOperation(type="SET_MUSIC", params={"mood": "Emotional"}))
                summaries.append("Changed music to Emotional Piano.")
            elif any(k in clause for k in ["upbeat", "happy", "party"]):
                ops.append(DirectorOperation(type="SET_MUSIC", params={"mood": "Upbeat"}))
                summaries.append("Changed music to Upbeat Celebration.")

        # 11. Explicit Title Update ("change title to Happy Birthday Mom" / "add Happy Birthday Mom")
        title_m = re.search(
            r"(?:change\s+(?:the\s+)?(?:title|message)\s+to|add\s+title|add)\s+[\"']?([a-z0-9\s,!.'&-]{2,60})[\"']?$",
            clause,
        )
        if title_m and not any(k in clause for k in ["filter", "second", "music", "photo"]):
            new_title = title_m.group(1).strip().title()
            ops.append(DirectorOperation(type="UPDATE_TEXT", params={"text": new_title}))
            summaries.append(f'Updated opening title to "{new_title}".')

        # 12. Creative Intelligence Presets (coordinated multi-op changes)
        if "emotional" in clause and not any(o.type == "SET_MUSIC" for o in ops):
            ops.extend([
                DirectorOperation(type="SET_ANIMATION_SPEED", params={"preset": "slow"}),
                DirectorOperation(type="SET_FILTER", params={"filterPreset": "warm-editorial"}),
                DirectorOperation(type="SET_MUSIC", params={"mood": "Emotional"}),
            ])
            summaries.append("Applied Emotional creative preset (slower pacing, warm editorial filter, emotional piano).")
        elif any(k in clause for k in ["aesthetic", "premium", "beautiful"]) and not ops:
            ops.extend([
                DirectorOperation(type="SET_FILTER", params={"filterPreset": "golden-glow"}),
                DirectorOperation(type="SET_MUSIC", params={"mood": "Calm"}),
            ])
            summaries.append("Applied Aesthetic Premium preset (golden glow grading & calm instrumental).")
        elif "less flashy" in clause:
            ops.extend([
                DirectorOperation(type="SET_ANIMATION_SPEED", params={"preset": "slow"}),
                DirectorOperation(type="SET_FILTER", params={"filterPreset": "soft-pastel"}),
            ])
            summaries.append("Reduced flashiness with gentler pacing and soft pastel tones.")

        # 13. Phase 5 Smart Media, Colour Enhancement, Beat Sync & Video Clip Controls
        if any(k in clause for k in ["face", "cropped", "face cut", "nobody"]):
            ops.append(DirectorOperation(type="SET_SMART_CROP", params={"enabled": True}))
            summaries.append("Enabled face-aware framing so important faces stay visible.")

        if any(k in clause for k in ["original colour", "original color", "original colors"]):
            ops.append(DirectorOperation(type="SET_COLOR_ENHANCEMENT", params={"mode": "original"}))
            summaries.append("Kept your original photo colours without automatic enhancements.")
        elif any(k in clause for k in ["warmer", "warm colours", "warm colors"]):
            ops.append(DirectorOperation(type="SET_COLOR_ENHANCEMENT", params={"mode": "warmer"}))
            summaries.append("Applied a subtle warm cinematic colour treatment.")
        elif any(k in clause for k in ["more natural", "natural colours", "natural colors"]):
            ops.append(DirectorOperation(type="SET_COLOR_ENHANCEMENT", params={"mode": "natural"}))
            summaries.append("Balanced exposure and contrast for natural colours.")
        elif any(k in clause for k in ["purani photos black and white", "old photos black and white"]):
            ops.append(DirectorOperation(type="SET_COLOR_ENHANCEMENT", params={"mode": "preserve_monochrome"}))
            summaries.append("Preserved monochrome tone for older photographs.")

        if any(k in clause for k in ["music ke saath match", "match the transitions to the music", "sync to music", "match to beat"]):
            ops.append(DirectorOperation(type="SYNC_TO_MUSIC", params={"enabled": True}))
            summaries.append("Synchronized scene pacing and transitions to music beat markers.")

        if any(k in clause for k in ["remove duplicate", "duplicate photos", "use the best photo", "best photographs"]):
            ops.append(DirectorOperation(type="DEDUPLICATE_PHOTOS", params={"enabled": True}))
            summaries.append("Selected the clearest photo from similar/duplicate groups.")
        elif any(k in clause for k in ["keep all", "sabhi photos rakho"]):
            ops.append(DirectorOperation(type="KEEP_ALL_PHOTOS", params={"enabled": True}))
            summaries.append("Kept all selected photographs in the video.")

        if any(k in clause for k in ["chronological", "look like a journey", "journey order"]):
            ops.append(DirectorOperation(type="ARRANGE_CHRONOLOGICAL", params={"enabled": True}))
            summaries.append("Arranged memories in chronological journey order.")

        if any(k in clause for k in ["trim", "first two seconds", "pehle do second"]):
            trim_sec = 2.0 if ("two" in clause or "2" in clause or "do" in clause) else 1.5
            ops.append(DirectorOperation(type="TRIM_VIDEO_CLIP", params={"trimStartSec": trim_sec}))
            summaries.append(f"Trimmed the opening {trim_sec:.1f}s of the video clip.")

        if any(k in clause for k in ["mute the original", "original video sound", "clip sound off", "mute clip"]):
            ops.append(DirectorOperation(type="MUTE_CLIP_AUDIO", params={"muted": True}))
            summaries.append("Muted the original video clip sound.")

        # 14. Phase 6 Reference Recreation Preferences
        if any(k in clause for k in ["fewer animations", "make it simpler", "simple style"]):
            ops.append(DirectorOperation(type="SET_ANIMATION_SPEED", params={"preset": "slow"}))
            summaries.append("Simplified animations with gentler pacing.")
        elif any(k in clause for k in ["same speed", "keep the speed"]):
            ops.append(DirectorOperation(type="SET_ANIMATION_SPEED", params={"preset": "normal"}))
            summaries.append("Preserved the reference pacing speed.")
        elif any(k in clause for k in ["same colour theme", "same color theme", "same colours", "same colors"]):
            ops.append(DirectorOperation(type="SET_COLOR_ENHANCEMENT", params={"mode": "natural"}))
            summaries.append("Preserved the reference colour aesthetic.")

    if not ops:
        return DirectorResponse(
            understood=False,
            interpretation="Could not map instruction to a supported edit.",
            operations=[],
            clarification="Try saying things like 'Make it 15 seconds', 'Starting fast kar do', 'Use Golden Glow filter', or 'Change music to romantic'.",
            unsupported_reason="I didn't catch a specific edit in that message.",
            source="local",
        )

    return DirectorResponse(
        understood=True,
        interpretation=f"Applied {len(ops)} edit(s) to your video.",
        operations=ops,
        change_summary=summaries,
        source="local",
    )
