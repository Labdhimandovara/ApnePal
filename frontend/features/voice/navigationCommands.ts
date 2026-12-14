export type NavigationCommandType =
  | "GO_BACK"
  | "NEXT_STEP"
  | "SHOW_PREVIEW"
  | "PLAY_VIDEO"
  | "PAUSE_VIDEO"
  | "CHANGE_TEMPLATE"
  | "ADD_MORE_PHOTOS"
  | "SKIP_SHOT"
  | "NEXT_PHOTO"
  | "CREATE_VIDEO"
  | "UNDO"
  | "REDO"
  | "DOWNLOAD_VIDEO"
  | "SELECT_FIRST_STYLE"
  | "SELECT_SECOND_STYLE"
  | "SELECT_THIRD_STYLE"
  | "SHOW_ANOTHER_STYLE";

export interface NavigationCommandMatch {
  type: NavigationCommandType;
  label: string;
  requiresUserActivation?: boolean;
}

const NAVIGATION_PATTERNS: {
  type: NavigationCommandType;
  label: string;
  patterns: RegExp[];
  requiresUserActivation?: boolean;
}[] = [
  {
    type: "GO_BACK",
    label: "Go back",
    patterns: [/\bgo back\b/i, /\bprevious step\b/i, /\bpichle\b/i, /\bwapas jao\b/i],
  },
  {
    type: "NEXT_STEP",
    label: "Next step",
    patterns: [/\bnext step\b/i, /\baage badho\b/i, /\bphotos select ho gayi\b/i],
  },
  {
    type: "CREATE_VIDEO",
    label: "Create my video",
    patterns: [/\bcreate my video\b/i, /\bvideo banao\b/i, /\bgenerate video\b/i],
  },
  {
    type: "SHOW_PREVIEW",
    label: "Show preview",
    patterns: [/\bshow preview\b/i, /\bpreview dikhao\b/i],
  },
  {
    type: "PLAY_VIDEO",
    label: "Play video",
    patterns: [/\bplay video\b/i, /\bvideo chalao\b/i],
  },
  {
    type: "PAUSE_VIDEO",
    label: "Pause video",
    patterns: [/\bpause video\b/i, /\bvideo roko\b/i, /\bstop video\b/i],
  },
  {
    type: "CHANGE_TEMPLATE",
    label: "Change template",
    patterns: [/\bchange template\b/i, /\bchange style\b/i, /\bdusra style\b/i],
  },
  {
    type: "ADD_MORE_PHOTOS",
    label: "Add more photos",
    patterns: [/\badd more photos\b/i, /\baur photos\b/i],
    requiresUserActivation: true,
  },
  {
    type: "SKIP_SHOT",
    label: "Skip this shot",
    patterns: [/\bskip this\b/i, /\bskip shot\b/i, /\bise skip\b/i],
  },
  {
    type: "NEXT_PHOTO",
    label: "Next photo",
    patterns: [/\bnext photo\b/i, /\bagli photo\b/i],
  },
  {
    type: "UNDO",
    label: "Undo last change",
    patterns: [/\bundo\b/i, /\bpichla change undo\b/i, /\bwapas karo\b/i],
  },
  {
    type: "REDO",
    label: "Redo change",
    patterns: [/\bredo\b/i],
  },
  {
    type: "SELECT_FIRST_STYLE",
    label: "Select first style",
    patterns: [/\bfirst one\b/i, /\bpehla\b/i, /\byeh wala\b/i, /\bfirst style\b/i],
  },
  {
    type: "SELECT_SECOND_STYLE",
    label: "Select second style",
    patterns: [/\bsecond one\b/i, /\bsecond wala\b/i, /\bdusra wala\b/i, /\bsecond style\b/i],
  },
  {
    type: "SELECT_THIRD_STYLE",
    label: "Select third style",
    patterns: [/\bthird one\b/i, /\bthird wala\b/i, /\btisra wala\b/i, /\bthird style\b/i],
  },
  {
    type: "SHOW_ANOTHER_STYLE",
    label: "Show another style",
    patterns: [/\bdusra dikhao\b/i, /\bshow another\b/i, /\bother styles?\b/i],
  },
  {
    type: "DOWNLOAD_VIDEO",
    label: "Download video",
    patterns: [/\bdownload video\b/i, /\bsave video\b/i, /\bvideo download\b/i],
    requiresUserActivation: true,
  },
];

export function matchNavigationCommand(
  transcript: string
): NavigationCommandMatch | null {
  const clean = transcript.trim();
  if (!clean) return null;

  for (const entry of NAVIGATION_PATTERNS) {
    if (entry.patterns.some((re) => re.test(clean))) {
      return {
        type: entry.type,
        label: entry.label,
        requiresUserActivation: entry.requiresUserActivation,
      };
    }
  }
  return null;
}
