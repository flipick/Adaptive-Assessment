/**
 * Models for the Adaptive Assessment functionality
 * Based on Item Response Theory (IRT) and the GMAT approach to adaptive testing
 */

// Core model for adaptive assessment configuration
export interface IAdaptiveAssessmentConfig {
  assessmentId: number;
  questionBankId: number;
  minQuestions: number;         // Minimum questions to administer
  maxQuestions: number;         // Maximum questions to administer
  confidenceThreshold: number;  // Required confidence level (0.5-0.99)
  timeLimit: number;            // Time limit in minutes
  selectionStrategy: ItemSelectionStrategy;
  terminationCriteria: TerminationCriterion[];
  adaptiveAssessments: IAdaptiveAssessment[]; // Difficulty levels with scoring
}

// Existing model for different difficulty levels
export interface IAdaptiveAssessment {
  adaptiveAssessmentId: number;
  assessmentId: number;
  difficultyLevel: number;      // 1-6 stars as in UI
  correctAnswerMarks: number;   // Points for correct answer
  incorrectAnswerMarks: number; // Points for incorrect answer (usually negative or zero)
  isSelected: boolean;          // Whether this difficulty level is enabled
  flag?: number;                // For internal use
  totalRowCount?: number;       // For internal use
}

// Enhanced model for items (questions) with IRT parameters
export interface IAdaptiveItem {
  itemId: number;
  questionId: number;
  questionBankId: number;
  text: string;
  options?: IItemOption[];
  difficultyLevel: number;      // b-parameter in IRT (mapped from 1-6 stars)
  discrimination: number;       // a-parameter in IRT (default: 1.0)
  guessing: number;             // c-parameter in IRT (default: 0.25 for MCQ)
  exposureCount: number;        // Number of times this item has been administered
  tags: string[];               // For content balancing
  bloomLevel?: string;          // Cognitive level from Bloom's taxonomy
}

// Options for multiple-choice questions
export interface IItemOption {
  optionId: number;
  questionId: number;
  text: string;
  isCorrect: boolean;
}

// Model for tracking an assessment session
export interface IAdaptiveAssessmentSession {
  sessionId: number;
  assessmentId: number;
  learnerId: number;
  startTime: Date;
  endTime?: Date;
  initialAbility: number;
  currentAbility: number;       // θ-parameter in IRT
  abilityStandardError: number; // SE of ability estimate
  questionsAnswered: number;
  score: number;
  status: AssessmentSessionStatus;
  responses: IAdaptiveResponse[];
}

// Model for tracking responses within a session
export interface IAdaptiveResponse {
  responseId: number;
  sessionId: number;
  questionId: number;
  itemId: number;
  responseTime: Date;
  isCorrect: boolean;
  userAnswer: string | number;
  difficultyLevel: number;
  abilityEstimateAfter: number;
  standardErrorAfter: number;
}

// Enum for item selection strategies
export enum ItemSelectionStrategy {
  FISHER_INFORMATION = 'fisher',        // Maximum information at current ability
  BAYESIAN = 'bayesian',                // Bayesian criteria (posterior weighted)
  RULE_BASED = 'rule-based'             // Simple rule-based (difficulty matching)
}

// Enum for termination criteria
export enum TerminationCriterion {
  CONFIDENCE = 'confidence',            // Stop when SE is below threshold
  FIXED_LENGTH = 'fixed-length',        // Stop after fixed number of questions
  TIME_LIMIT = 'time'                   // Stop after time limit
}

// Enum for session status
export enum AssessmentSessionStatus {
  CREATED = 'created',
  IN_PROGRESS = 'in-progress',
  COMPLETED = 'completed',
  TERMINATED = 'terminated',            // Terminated abnormally
  TIMED_OUT = 'timed-out'               // Ran out of time
}
