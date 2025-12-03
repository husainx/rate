import { RatingQuestion } from "@/types/ratings";

export const DEFAULT_RATING_QUESTIONS: RatingQuestion[] = [
  {
    id: "overall-experience",
    prompt: "How was your experience today?",
    questionText: "How was your experience today?",
    questionType: "rating",
    order: 0,
  },
];
