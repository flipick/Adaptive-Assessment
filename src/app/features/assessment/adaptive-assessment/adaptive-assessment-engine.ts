import { ChangeDetectorRef, Component, EventEmitter, Input, OnDestroy, OnInit, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { Subject, interval, takeUntil, timer } from 'rxjs';

import { 
  IAdaptiveAssessmentConfig,
  IAdaptiveAssessmentSession,
  IAdaptiveItem,
  IAdaptiveResponse,
  ItemSelectionStrategy,
  TerminationCriterion,
  AssessmentSessionStatus
} from '../../../model/adaptive-assessment.model';
import { AdaptiveAssessmentService } from '../../../services/adaptive-assessment.service';

@Component({
  selector: 'app-adaptive-assessment-engine',
  standalone: true,
  imports: [CommonModule, FormsModule, ReactiveFormsModule],
  templateUrl: './adaptive-assessment-engine.html',
  styleUrl: './adaptive-assessment-engine.css'
})
export class AdaptiveAssessmentEngine implements OnInit, OnDestroy {
  @Input() assessmentId!: number;
  @Input() learnerId!: number;
  @Output() assessmentCompleted = new EventEmitter<IAdaptiveAssessmentSession>();
  
  // Assessment state
  config!: IAdaptiveAssessmentConfig;
  session!: IAdaptiveAssessmentSession;
  currentQuestion?: IAdaptiveItem;
  currentAnswer: any = null;
  
  // Items/Questions bank
  availableItems: IAdaptiveItem[] = [];
  answeredItems: IAdaptiveItem[] = [];
  responses: IAdaptiveResponse[] = [];
  
  // UI state
  loading = true;
  error = '';
  showResults = false;
  
  // Timer
  startTime!: Date;
  elapsedSeconds = 0;
  formattedTime = '00:00:00';
  
  // Session metrics
  currentAbility = 0;
  abilityConfidence = 0;
  
  // Component lifecycle
  private destroy$ = new Subject<void>();

  constructor(
    private adaptiveService: AdaptiveAssessmentService,
    private cdRef: ChangeDetectorRef
  ) { }

  ngOnInit(): void {
    this.initAssessment();
  }
  
  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }
  
  /**
   * Initialize the assessment
   */
  initAssessment(): void {
    this.loading = true;
    this.error = '';
    
    // Load assessment configuration
    this.adaptiveService.getAdaptiveAssessmentConfig(this.assessmentId).subscribe({
      next: (config) => {
        this.config = config;
        
        // Load items for the question bank
        this.adaptiveService.getItemsByQuestionBank(config.questionBankId).subscribe({
          next: (items) => {
            this.availableItems = items;
            
            // Start a new assessment session
            this.startSession();
          },
          error: (err) => {
            console.error('Error loading items:', err);
            this.error = 'Failed to load assessment questions. Please try again.';
            this.loading = false;
          }
        });
      },
      error: (err) => {
        console.error('Error loading assessment configuration:', err);
        this.error = 'Failed to load assessment configuration. Please try again.';
        this.loading = false;
      }
    });
  }
  
  /**
   * Start a new assessment session
   */
  startSession(): void {
    this.adaptiveService.startAssessment(this.assessmentId, this.learnerId).subscribe({
      next: (session) => {
        this.session = session;
        this.startTime = new Date();
        this.currentAbility = session.initialAbility;
        this.abilityConfidence = 1 - session.abilityStandardError;
        
        // Start the timer
        this.startTimer();
        
        // Select the first question
        this.selectNextQuestion();
        
        this.loading = false;
      },
      error: (err) => {
        console.error('Error starting assessment session:', err);
        this.error = 'Failed to start assessment session. Please try again.';
        this.loading = false;
      }
    });
  }
  
  /**
   * Start the timer
   */
  startTimer(): void {
    interval(1000)
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => {
        const now = new Date();
        this.elapsedSeconds = Math.floor((now.getTime() - this.startTime.getTime()) / 1000);
        this.formattedTime = this.formatTime(this.elapsedSeconds);
        
        // Check if time limit is reached
        const elapsedMinutes = this.elapsedSeconds / 60;
        if (
          this.config.terminationCriteria.includes(TerminationCriterion.TIME_LIMIT) && 
          elapsedMinutes >= this.config.timeLimit
        ) {
          this.completeAssessment(true);
        }
        
        this.cdRef.detectChanges();
      });
  }
  
  /**
   * Format seconds into HH:MM:SS
   */
  formatTime(seconds: number): string {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const remainingSeconds = seconds % 60;
    
    return [hours, minutes, remainingSeconds]
      .map(v => v < 10 ? "0" + v : v)
      .join(":");
  }
  
  /**
   * Select the next question based on current ability estimate
   */
  selectNextQuestion(): void {
    // Check if we should terminate
    if (this.shouldTerminate()) {
      this.completeAssessment();
      return;
    }
    
    this.loading = true;
    
    // Get all unanswered items
    const unansweredItems = this.availableItems.filter(item => 
      !this.answeredItems.some(ai => ai.itemId === item.itemId)
    );
    
    // If no more questions, complete the assessment
    if (unansweredItems.length === 0) {
      this.completeAssessment();
      return;
    }
    
    // Select best next item based on current ability
    this.currentQuestion = this.adaptiveService.selectNextItem(
      unansweredItems,
      this.currentAbility,
      this.config.selectionStrategy
    );
    
    this.currentAnswer = null;
    this.loading = false;
  }
  
  /**
   * Submit an answer to the current question
   */
  submitAnswer(isCorrect: boolean): void {
    if (!this.currentQuestion) {
      return;
    }
    
    this.loading = true;
    
    // Add to answered items
    this.answeredItems.push(this.currentQuestion);
    
    // Update ability estimate
    const oldAbility = this.currentAbility;
    this.currentAbility = this.adaptiveService.updateAbilityEstimate(
      this.currentAbility,
      isCorrect,
      this.currentQuestion.difficultyLevel,
      this.currentQuestion.discrimination,
      this.currentQuestion.guessing
    );
    
    // Create response object
    const response: IAdaptiveResponse = {
      responseId: 0, // Will be set by server
      sessionId: this.session.sessionId,
      questionId: this.currentQuestion.questionId,
      itemId: this.currentQuestion.itemId,
      responseTime: new Date(),
      isCorrect: isCorrect,
      userAnswer: this.currentAnswer,
      difficultyLevel: this.currentQuestion.difficultyLevel,
      abilityEstimateAfter: this.currentAbility,
      standardErrorAfter: this.calculateStandardError()
    };
    
    // Add to responses
    this.responses.push(response);
    
    // Update session data
    this.session.currentAbility = this.currentAbility;
    this.session.abilityStandardError = response.standardErrorAfter;
    this.session.questionsAnswered++;
    this.abilityConfidence = 1 - response.standardErrorAfter;
    
    // Submit to server (for record keeping)
    this.adaptiveService.submitResponse(
      this.session.sessionId,
      this.currentQuestion.itemId,
      {
        answer: this.currentAnswer,
        isCorrect: isCorrect
      }
    ).subscribe({
      next: () => {
        // Select next question
        this.selectNextQuestion();
      },
      error: (err) => {
        console.error('Error submitting response:', err);
        // Continue anyway - we have the data locally
        this.selectNextQuestion();
      }
    });
  }
  
  /**
   * Calculate the standard error of the current ability estimate
   */
  calculateStandardError(): number {
    const answeredItemsArray = this.answeredItems;
    const responsesArray = this.responses.map(r => r.isCorrect);
    
    return this.adaptiveService.calculateStandardError(
      this.currentAbility,
      answeredItemsArray,
      responsesArray
    );
  }
  
  /**
   * Check if we should terminate the assessment
   */
  shouldTerminate(): boolean {
    const elapsedMinutes = this.elapsedSeconds / 60;
    
    return this.adaptiveService.shouldTerminate(
      this.session,
      this.config,
      elapsedMinutes
    );
  }
  
  /**
   * Complete the assessment
   */
  completeAssessment(timedOut: boolean = false): void {
    this.loading = true;
    
    // Update session status
    if (timedOut) {
      this.session.status = AssessmentSessionStatus.TIMED_OUT;
    } else {
      this.session.status = AssessmentSessionStatus.COMPLETED;
    }
    
    this.session.endTime = new Date();
    
    // Calculate final score
    this.calculateFinalScore();
    
    // Submit completion to server
    this.adaptiveService.completeAssessment(this.session.sessionId).subscribe({
      next: (finalSession) => {
        // Merge any server updates
        this.session = { ...this.session, ...finalSession };
        
        // Show results
        this.showResults = true;
        this.loading = false;
        
        // Emit completion event
        this.assessmentCompleted.emit(this.session);
      },
      error: (err) => {
        console.error('Error completing assessment:', err);
        // Show results anyway - we have the data locally
        this.showResults = true;
        this.loading = false;
        
        // Emit completion event
        this.assessmentCompleted.emit(this.session);
      }
    });
  }
  
  /**
   * Calculate the final score based on ability estimate
   */
  calculateFinalScore(): void {
    // Map ability (-3 to +3 scale) to a percentage (0-100)
    // Note: This is a simplified scoring approach
    const normalizedAbility = (this.currentAbility + 3) / 6;
    this.session.score = Math.round(normalizedAbility * 100);
    
    // Ensure score is within bounds
    if (this.session.score < 0) {
      this.session.score = 0;
    } else if (this.session.score > 100) {
      this.session.score = 100;
    }
  }
  
  /**
   * Get correct answer marks for a given difficulty level
   */
  getMarksForDifficulty(difficultyLevel: number): number {
    const level = this.config.adaptiveAssessments.find(
      a => a.difficultyLevel === Math.round(difficultyLevel)
    );
    return level ? level.correctAnswerMarks : 0;
  }
  
  /**
   * Restart the assessment
   */
  restartAssessment(): void {
    this.showResults = false;
    this.currentQuestion = undefined;
    this.currentAnswer = null;
    this.availableItems = [];
    this.answeredItems = [];
    this.responses = [];
    this.initAssessment();
  }
}
