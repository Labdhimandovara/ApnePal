"use client";

import React, { createContext, useContext, useState } from "react";
import type {
  ClarificationField,
  ClarificationPrompt,
  ConversationTurn,
} from "@/features/ai-director/conversationalFlow";
import type { TimelineHistoryState } from "@/features/timeline/operations";
import type { CreativePlan } from "@/types/director";
import type {
  CreativeStyleBlueprint,
  RecreationPreferences,
} from "@/types/referenceBlueprint";
import type { LocalMediaItem } from "@/types/template";

export interface ProjectSessionContextValue {
  hasActiveProject: boolean;
  directorPrompt: string;
  setDirectorPrompt: (v: string) => void;
  combinedDirectorPrompt: string;
  setCombinedDirectorPrompt: (v: string) => void;
  conversationTurns: ConversationTurn[];
  setConversationTurns: React.Dispatch<React.SetStateAction<ConversationTurn[]>>;
  askedFields: ClarificationField[];
  setAskedFields: React.Dispatch<React.SetStateAction<ClarificationField[]>>;
  pendingClarification: ClarificationPrompt | null;
  setPendingClarification: React.Dispatch<
    React.SetStateAction<ClarificationPrompt | null>
  >;
  creativePlan: CreativePlan | null;
  setCreativePlan: React.Dispatch<React.SetStateAction<CreativePlan | null>>;
  selectedOccasionId: string;
  setSelectedOccasionId: (v: string) => void;
  selectedTemplateId: string;
  setSelectedTemplateId: (v: string) => void;
  storyNote: string;
  setStoryNote: (v: string) => void;
  recipientName: string;
  setRecipientName: (v: string) => void;
  milestoneNumber: number;
  setMilestoneNumber: (v: number) => void;
  photos: LocalMediaItem[];
  setPhotos: React.Dispatch<React.SetStateAction<LocalMediaItem[]>>;
  history: TimelineHistoryState | null;
  setHistory: React.Dispatch<React.SetStateAction<TimelineHistoryState | null>>;
  referenceBlueprint: CreativeStyleBlueprint | null;
  setReferenceBlueprint: React.Dispatch<
    React.SetStateAction<CreativeStyleBlueprint | null>
  >;
  recreationPrefs: RecreationPreferences;
  setRecreationPrefs: React.Dispatch<
    React.SetStateAction<RecreationPreferences>
  >;
  resetProjectSession: () => void;
}

const ProjectSessionContext =
  createContext<ProjectSessionContextValue | null>(null);

export function ProjectSessionProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [directorPrompt, setDirectorPrompt] = useState("");
  const [combinedDirectorPrompt, setCombinedDirectorPrompt] = useState("");
  const [conversationTurns, setConversationTurns] = useState<
    ConversationTurn[]
  >([]);
  const [askedFields, setAskedFields] = useState<ClarificationField[]>([]);
  const [pendingClarification, setPendingClarification] =
    useState<ClarificationPrompt | null>(null);
  const [creativePlan, setCreativePlan] = useState<CreativePlan | null>(null);
  const [selectedOccasionId, setSelectedOccasionId] = useState("");
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [storyNote, setStoryNote] = useState("");
  const [recipientName, setRecipientName] = useState("");
  const [milestoneNumber, setMilestoneNumber] = useState(25);
  const [photos, setPhotos] = useState<LocalMediaItem[]>([]);
  const [history, setHistory] = useState<TimelineHistoryState | null>(null);
  const [referenceBlueprint, setReferenceBlueprint] =
    useState<CreativeStyleBlueprint | null>(null);
  const [recreationPrefs, setRecreationPrefs] = useState<RecreationPreferences>({
    keepTransitions: true,
    keepSpeed: true,
    keepColors: true,
    keepLayout: true,
    keepOpening: true,
    keepEnding: true,
    simplerMode: false,
  });

  const hasActiveProject = Boolean(
    creativePlan ||
      referenceBlueprint ||
      selectedTemplateId ||
      photos.length > 0 ||
      history ||
      conversationTurns.length > 0
  );

  const resetProjectSession = () => {
    setDirectorPrompt("");
    setCombinedDirectorPrompt("");
    setConversationTurns([]);
    setAskedFields([]);
    setPendingClarification(null);
    setCreativePlan(null);
    setSelectedOccasionId("");
    setSelectedTemplateId("");
    setStoryNote("");
    setRecipientName("");
    setMilestoneNumber(25);
    setPhotos([]);
    setHistory(null);
    setReferenceBlueprint(null);
  };

  return (
    <ProjectSessionContext.Provider
      value={{
        hasActiveProject,
        directorPrompt,
        setDirectorPrompt,
        combinedDirectorPrompt,
        setCombinedDirectorPrompt,
        conversationTurns,
        setConversationTurns,
        askedFields,
        setAskedFields,
        pendingClarification,
        setPendingClarification,
        creativePlan,
        setCreativePlan,
        selectedOccasionId,
        setSelectedOccasionId,
        selectedTemplateId,
        setSelectedTemplateId,
        storyNote,
        setStoryNote,
        recipientName,
        setRecipientName,
        milestoneNumber,
        setMilestoneNumber,
        photos,
        setPhotos,
        history,
        setHistory,
        referenceBlueprint,
        setReferenceBlueprint,
        recreationPrefs,
        setRecreationPrefs,
        resetProjectSession,
      }}
    >
      {children}
    </ProjectSessionContext.Provider>
  );
}

export function useProjectSession(): ProjectSessionContextValue | null {
  return useContext(ProjectSessionContext);
}
