export type RatingQuestion = {
  id: number | string;
  deviceProfileId?: number;
  questionText?: string;
  prompt?: string;
  questionType?: "rating" | "multiple_choice" | "text" | "yes_no";
  order?: number | null;
  required?: boolean;
  options?: string[] | null;
  description?: string | null;
};

export type RatingAnswer = {
  questionId: number | string;
  answerValue: string;
  answerData?: unknown;
};
