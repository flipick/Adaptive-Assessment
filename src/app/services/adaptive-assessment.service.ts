import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, of, throwError } from 'rxjs';
import { catchError, map, tap } from 'rxjs/operators';
import {
  IAdaptiveAssessmentConfig,
  IAdaptiveAssessment,
  IAdaptiveItem,
  IAdaptiveAssessmentSession,
  IAdaptiveResponse,
  ItemSelectionStrategy,
  TerminationCriterion,
  AssessmentSessionStatus
} from '../model/adaptive-assessment.model';

@Injectable({
  providedIn: 'root'
})
export class AdaptiveAssessmentService {
  private apiUrl = 'api/adaptiveassessments';
  private itemApiUrl = 'api/items';
  private questionBankApiUrl = 'api/questionbanks';

  constructor(private http: HttpClient) { }

  /**
   * Create or update an adaptive assessment configuration
   */
  saveAdaptiveAssessmentConfig(config: IAdaptiveAssessmentConfig): Observable<any> {
    if (!config.assessmentId) {
      return this.http.post(this.apiUrl, config).pipe(
        catchError(this.handleError)
      );
    } else {
      return this.http.put(`${this.apiUrl}/${config.assessmentId}`, config).pipe(
        catchError(this.handleError)
      );
    }
  }

  /**
   * Get adaptive assessment configuration
   */
  getAdaptiveAssessmentConfig(assessmentId: number): Observable<IAdaptiveAssessmentConfig> {
    return this.http.get<IAdaptiveAssessmentConfig>(`${this.apiUrl}/${assessmentId}`).pipe(
      catchError(this.handleError)
    );
  }

  /**
   * Get adaptive assessment levels for a question bank and assessment
   */
  getAdaptiveAssementByQBankAndAssessmentId(
    questionBankId: number, 
    assessmentId: number
  ): Observable<any> {
    return this.http.get<any>(
      `${this.apiUrl}/byQBankAndAssessment?questionBankId=${questionBankId}&assessmentId=${assessmentId}`
    ).pipe(
      catchError(this.handleError)
    );
  }

  /**
   * Save adaptive assessments for a given assessment and question bank
   */
  saveAdaptiveAssessments(payload: any): Observable<any> {
    return this.http.post<any>(`${this.apiUrl}/saveAssessments`, payload).pipe(
      catchError(this.handleError)
    );
  }

  /**
   * Start a new adaptive assessment session
   */
  startAssessment(assessmentId: number, learnerId: number): Observable<IAdaptiveAssessmentSession> {
    return this.http.post<IAdaptiveAssessmentSession>(`${this.apiUrl}/${assessmentId}/start`, {
      learnerId
    }).pipe(
      catchError(this.handleError)
    );
  }

  /**
   * Get the next question in the adaptive sequence
   */
  getNextQuestion(sessionId: number): Observable<IAdaptiveItem> {
    return this.http.get<IAdaptiveItem>(`${this.apiUrl}/sessions/${sessionId}/next`).pipe(
      catchError(this.handleError)
    );
  }

  /**
   * Submit a response to a question
   */
  submitResponse(
    sessionId: number, 
    itemId: number, 
    response: any
  ): Observable<IAdaptiveResponse> {
    return this.http.post<IAdaptiveResponse>(`${this.apiUrl}/sessions/${sessionId}/respond`, {
      itemId,
      response
    }).pipe(
      catchError(this.handleError)
    );
  }

  /**
   * Complete an assessment session
   */
  completeAssessment(sessionId: number): Observable<IAdaptiveAssessmentSession> {
    return this.http.post<IAdaptiveAssessmentSession>(
      `${this.apiUrl}/sessions/${sessionId}/complete`, 
      {}
    ).pipe(
      catchError(this.handleError)
    );
  }

  /**
   * Get assessment results
   */
  getAssessmentResults(sessionId: number): Observable<IAdaptiveAssessmentSession> {
    return this.http.get<IAdaptiveAssessmentSession>(
      `${this.apiUrl}/sessions/${sessionId}/results`
    ).pipe(
      catchError(this.handleError)
    );
  }

  /**
   * Get items for a question bank with IRT parameters
   */
  getItemsByQuestionBank(questionBankId: number): Observable<IAdaptiveItem[]> {
    return this.http.get<IAdaptiveItem[]>(
      `${this.questionBankApiUrl}/${questionBankId}/items`
    ).pipe(
      catchError(this.handleError)
    );
  }

  /**
   * Calculate probability of correct response using 3PL model
   * P(correct) = c + (1-c) * (1 / (1 + e^(-a(θ-b))))
   * 
   * @param ability - Learner ability (θ)
   * @param difficulty - Item difficulty (b)
   * @param discrimination - Item discrimination (a)
   * @param guessing - Guessing parameter (c)
   */
  calculateProbability(
    ability: number, 
    difficulty: number, 
    discrimination: number = 1, 
    guessing: number = 0.25
  ): number {
    return guessing + (1 - guessing) * (1 / (1 + Math.exp(-discrimination * (ability - difficulty))));
  }

  /**
   * Calculate Fisher information for an item at a given ability level
   * I(θ) = a²[P(1-P)][(P-c)/(1-c)]²
   * 
   * @param ability - Learner ability (θ)
   * @param difficulty - Item difficulty (b)
   * @param discrimination - Item discrimination (a)
   * @param guessing - Guessing parameter (c)
   */
  calculateFisherInformation(
    ability: number, 
    difficulty: number, 
    discrimination: number = 1, 
    guessing: number = 0.25
  ): number {
    const p = this.calculateProbability(ability, difficulty, discrimination, guessing);
    const q = 1 - p;
    return Math.pow(discrimination, 2) * p * q * Math.pow((p - guessing) / (1 - guessing), 2);
  }

  /**
   * Select next item based on strategy
   */
  selectNextItem(
    items: IAdaptiveItem[], 
    ability: number, 
    strategy: ItemSelectionStrategy
  ): IAdaptiveItem {
    switch (strategy) {
      case ItemSelectionStrategy.FISHER_INFORMATION:
        return this.selectItemByFisherInformation(items, ability);
      case ItemSelectionStrategy.BAYESIAN:
        return this.selectItemByBayesian(items, ability);
      case ItemSelectionStrategy.RULE_BASED:
      default:
        return this.selectItemByRuleBased(items, ability);
    }
  }

  /**
   * Select item by maximizing Fisher information
   */
  private selectItemByFisherInformation(items: IAdaptiveItem[], ability: number): IAdaptiveItem {
    let maxInfo = -1;
    let selectedItem = items[0];
    
    items.forEach(item => {
      const info = this.calculateFisherInformation(
        ability, 
        item.difficultyLevel, 
        item.discrimination, 
        item.guessing
      );
      
      if (info > maxInfo) {
        maxInfo = info;
        selectedItem = item;
      }
    });
    
    return selectedItem;
  }

  /**
   * Select item by Bayesian criteria
   */
  private selectItemByBayesian(items: IAdaptiveItem[], ability: number): IAdaptiveItem {
    // Simplified implementation - in a real system, this would be more complex
    // Bayesian item selection considers prior distribution of ability
    return this.selectItemByFisherInformation(items, ability);
  }

  /**
   * Select item by simple rule-based approach
   */
  private selectItemByRuleBased(items: IAdaptiveItem[], ability: number): IAdaptiveItem {
    let minDiff = Number.MAX_VALUE;
    let selectedItem = items[0];
    
    items.forEach(item => {
      const diff = Math.abs(ability - item.difficultyLevel);
      if (diff < minDiff) {
        minDiff = diff;
        selectedItem = item;
      }
    });
    
    return selectedItem;
  }

  /**
   * Update ability estimate based on response using EAP (Expected a Posteriori)
   * This is a simplified implementation - a real system would use more complex math
   */
  updateAbilityEstimate(
    currentAbility: number, 
    response: boolean, 
    difficulty: number, 
    discrimination: number = 1, 
    guessing: number = 0.25
  ): number {
    // Simple implementation - weight by difference from difficulty
    const direction = response ? 1 : -1;
    const distance = Math.abs(currentAbility - difficulty);
    const step = 0.1 * distance * direction;
    
    return currentAbility + step;
  }

  /**
   * Calculate standard error of ability estimate using Fisher information
   */
  calculateStandardError(
    ability: number, 
    items: IAdaptiveItem[], 
    responses: boolean[]
  ): number {
    if (items.length === 0) {
      return 1.0; // Default high error when no items
    }
    
    let totalInfo = 0;
    
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      totalInfo += this.calculateFisherInformation(
        ability, 
        item.difficultyLevel, 
        item.discrimination, 
        item.guessing
      );
    }
    
    return 1 / Math.sqrt(totalInfo);
  }

  /**
   * Check if assessment should terminate based on criteria
   */
  shouldTerminate(
    session: IAdaptiveAssessmentSession, 
    config: IAdaptiveAssessmentConfig,
    elapsedTimeInMinutes: number
  ): boolean {
    // Check fixed length criterion
    if (
      config.terminationCriteria.includes(TerminationCriterion.FIXED_LENGTH) && 
      session.questionsAnswered >= config.maxQuestions
    ) {
      return true;
    }
    
    // Check confidence criterion
    if (
      config.terminationCriteria.includes(TerminationCriterion.CONFIDENCE) && 
      session.abilityStandardError <= (1 - config.confidenceThreshold) &&
      session.questionsAnswered >= config.minQuestions
    ) {
      return true;
    }
    
    // Check time limit criterion
    if (
      config.terminationCriteria.includes(TerminationCriterion.TIME_LIMIT) && 
      elapsedTimeInMinutes >= config.timeLimit
    ) {
      return true;
    }
    
    return false;
  }

  /**
   * Error handler for HTTP requests
   */
  private handleError(error: any) {
    console.error('An error occurred:', error);
    return throwError(() => error);
  }
}
