import type {
  MatchConfig,
  MatchPhase,
  MatchSource,
  PublicAnswer,
  PublicQuestion,
  QuestionAttempt,
  QuestionType,
  RevealedQuestion,
  ScoreBreakdown,
  TopicId,
  TopicPerformance,
  CodingProgress,
} from "../../../shared/domain";
export type {
  MatchConfig,
  MatchPhase,
  MatchSource,
  PublicAnswer,
  PublicQuestion,
  QuestionAttempt,
  QuestionType,
  RevealedQuestion,
  ScoreBreakdown,
  TopicId,
  TopicPerformance,
  CodingProgress,
};
export type { TOPICS } from "../../../shared/domain";

export type RoomMetadata = { roomId: string; source: MatchSource; hostSeatId: string; config: MatchConfig };
export type RoomSeat = { seatId: string; name: string; connected: boolean };
export type RoomState = { metadata: RoomMetadata; seats: RoomSeat[] };
export type SubmissionPublic = {
  submitted: boolean;
  correct: boolean | null;
  score: ScoreBreakdown | null;
  answer: PublicAnswer | null;
};
export type RoundHistory = { round: number; question: RevealedQuestion; submissions: Record<string, SubmissionPublic> };
export type SavedDraft = { answer: QuestionAttempt["answer"]; revision: number };
export type MatchPublicState = {
  roomId: string;
  source: MatchSource;
  phase: MatchPhase;
  config: MatchConfig;
  roundIndex: number;
  totalRounds: number;
  question: PublicQuestion | null;
  ownDraft: SavedDraft | null;
  revealedQuestion: RevealedQuestion | null;
  questionStartedAt: number | null;
  questionEndsAt: number | null;
  countdownEndsAt: number | null;
  revealStartedAt: number | null;
  revealEndsAt: number | null;
  revealSkips: Record<string, boolean>;
  rematchRequests: Record<string, boolean>;
  pause: { seatName: string; expiresAt: number } | null;
  ready: Record<string, boolean>;
  codingReady: Record<string, boolean>;
  codingProgress: Record<string, CodingProgress>;
  submissions: Record<string, SubmissionPublic>;
  scores: Record<string, { total: number; correct: number; responseMs: number }>;
  topicSummary: Record<string, TopicPerformance>;
  winnerSeatId: string | null;
  endReason: "completed" | "forfeit" | "abandoned" | "expired" | null;
  history: RoundHistory[];
};
export type ChatMessage = { type: "system" | "user"; sender: string; text: string; sentAt: number; id: string };
