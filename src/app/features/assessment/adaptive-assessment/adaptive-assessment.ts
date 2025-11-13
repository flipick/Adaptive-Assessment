import { ChangeDetectorRef, Component, EventEmitter, Input, OnInit, Output } from '@angular/core';
import { FormBuilder, FormGroup, FormArray, Validators, FormControl } from '@angular/forms';
import { IAssessment } from '../../../model/assessment';
import { IQuestionBank } from '../../../model/questionbank';
import { 
  IAdaptiveAssessment, 
  IAdaptiveAssessmentConfig, 
  ItemSelectionStrategy, 
  TerminationCriterion 
} from '../../../model/adaptive-assessment.model';
import { AssessmentService } from '../../../services/assessment-service';
import { Router, ActivatedRoute } from '@angular/router';
import { QuestionBankService } from '../../../services/questionbank-service';
import { QuestionService } from '../../../services/question-service';
import { AdaptiveAssessmentService } from '../../../services/adaptive-assessment.service';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';

@Component({
  selector: 'app-adaptive-assessment',
  standalone: true,
  imports: [CommonModule, FormsModule, ReactiveFormsModule],
  templateUrl: './adaptive-assessment.html',
  styleUrl: './adaptive-assessment.css'
})
export class AdaptiveAssessment implements OnInit {
  @Input() AssessmentId: number = 0;
  @Input() QuestionBankId: number = 0;
  @Input() QuestionOption: string = '';
  @Input() EditMode: boolean = false;
  @Output() RedirectToReviewAndPublish = new EventEmitter<void>();
  
  submitted = false;
  successMessage = '';
  errorMessage: string = '';
  questionBanks: IQuestionBank[] = [];
  contentBuilderForm!: FormGroup;
  
  // Default values for adaptive assessment configuration
  minQuestions: number = 5;
  maxQuestions: number = 30;
  confidenceThreshold: number = 0.9;
  timeLimit: number = 60;
  selectionStrategy: ItemSelectionStrategy = ItemSelectionStrategy.FISHER_INFORMATION;
  terminationCriteria: TerminationCriterion[] = [
    TerminationCriterion.FIXED_LENGTH, 
    TerminationCriterion.CONFIDENCE
  ];
  
  // Enums exposed to the template
  itemSelectionStrategies = ItemSelectionStrategy;
  terminationCriterionTypes = TerminationCriterion;
  
  // For the stars rating UI
  starsArray = Array(6);

  constructor(
    private fb: FormBuilder,  
    private router: Router,  
    private acRoute: ActivatedRoute, 
    private questionBankService: QuestionBankService,
    private questionService: QuestionService,
    private adaptiveAssessmentService: AdaptiveAssessmentService,
    private cdRef: ChangeDetectorRef 
  ) { }

  ngOnInit(): void {
    this.questionBankService.getQuestionBanks().subscribe((response: any) => {
      if (response.success && response.result) {
        this.questionBanks = response.result;
        if (this.QuestionBankId > 0) {
          this.getAdaptiveAssessmentDetails(this.QuestionBankId);
        }
      }
    });

    this.initForm();
  }
  
  /**
   * Initialize the form with default values
   */
  initForm() {
    this.contentBuilderForm = this.fb.group({
      assessmentId: [this.AssessmentId, Validators.required],
      questionBankId: [
        { value: this.QuestionBankId == 0 ? "" : this.QuestionBankId, disabled: this.EditMode }, 
        Validators.required
      ],
      adaptiveAssessments: this.fb.array([]),
      
      // New adaptive assessment configuration fields
      minQuestions: [
        this.minQuestions, 
        [Validators.required, Validators.min(1), Validators.max(100)]
      ],
      maxQuestions: [
        this.maxQuestions, 
        [Validators.required, Validators.min(5), Validators.max(100)]
      ],
      confidenceThreshold: [
        this.confidenceThreshold, 
        [Validators.required, Validators.min(0.5), Validators.max(0.99)]
      ],
      timeLimit: [
        this.timeLimit, 
        [Validators.required, Validators.min(5), Validators.max(180)]
      ],
      selectionStrategy: [this.selectionStrategy, Validators.required],
      terminationCriteria: this.fb.array(
        this.terminationCriteria.map(() => new FormControl(true))
      )
    });
  }

  get adaptiveAssessments(): FormArray {
    return this.contentBuilderForm.get('adaptiveAssessments') as FormArray;
  }
  
  /**
   * Get the form control for termination criteria
   */
  get terminationCriteriaFormArray(): FormArray {
    return this.contentBuilderForm.get('terminationCriteria') as FormArray;
  }
  
  /**
   * Check if a termination criterion is selected
   */
  isTerminationCriterionSelected(index: number): boolean {
    return this.terminationCriteriaFormArray.at(index).value;
  }
  
  /**
   * Convert termination criteria form values to string array
   */
  getSelectedTerminationCriteria(): TerminationCriterion[] {
    const selected: TerminationCriterion[] = [];
    const criteriaValues = Object.values(TerminationCriterion);
    
    this.terminationCriteriaFormArray.controls.forEach((control, index) => {
      if (control.value) {
        selected.push(criteriaValues[index] as TerminationCriterion);
      }
    });
    
    return selected;
  }

  onQuestionBankChange(event: Event): void {
    const selectedQbankId = (event.target as HTMLSelectElement).value;
    this.getAdaptiveAssessmentDetails(selectedQbankId);
  }

  getAdaptiveAssessmentDetails(qbankId: any): void {
    // Clear current values when changing question bank
    this.adaptiveAssessments.clear();
    
    // Get adaptive assessment configuration
    if (this.AssessmentId > 0) {
      this.adaptiveAssessmentService.getAdaptiveAssessmentConfig(this.AssessmentId).subscribe({
        next: (config: IAdaptiveAssessmentConfig) => {
          // Update form with configuration values
          if (config) {
            this.contentBuilderForm.patchValue({
              minQuestions: config.minQuestions,
              maxQuestions: config.maxQuestions,
              confidenceThreshold: config.confidenceThreshold,
              timeLimit: config.timeLimit,
              selectionStrategy: config.selectionStrategy
            });
            
            // Update termination criteria
            const criteriaValues = Object.values(TerminationCriterion);
            this.terminationCriteriaFormArray.controls.forEach((control, index) => {
              const criterion = criteriaValues[index] as TerminationCriterion;
              control.setValue(config.terminationCriteria.includes(criterion));
            });
          }
        },
        error: (err: any) => console.error('Error fetching adaptive configuration:', err)
      });
    }

    // Get difficulty levels for this question bank
    this.questionService.getAdaptiveAssementByQBankAndAssessmentId(parseInt(qbankId), this.AssessmentId).subscribe({
      next: (res: any) => {
        if (res?.success && Array.isArray(res.result)) {
          this.loadAdaptiveAssessmentForm(res.result);
          this.cdRef.detectChanges();
        }
      },
      error: (err: any) => console.error('Error fetching adaptive assessments:', err)
    });
  }
  
  loadAdaptiveAssessmentForm(adaptiveAssessmentsFromApi: IAdaptiveAssessment[]) {
    const controls = adaptiveAssessmentsFromApi.map(a => {
      return this.fb.group({
        adaptiveAssessmentId: [a.adaptiveAssessmentId],
        assessmentId: [a.assessmentId],
        difficultyLevel: [a.difficultyLevel],
        correctAnswerMarks: [a.correctAnswerMarks, a.isSelected ? Validators.required : []],
        incorrectAnswerMarks: [a.incorrectAnswerMarks],
        isSelected: [a.isSelected],
        flag: [a.flag],
        totalRowCount: [a.totalRowCount]
      });
    });

    this.contentBuilderForm.setControl('adaptiveAssessments', this.fb.array(controls));

    // Set dynamic validation on isSelected change
    this.adaptiveAssessments.controls.forEach(ctrl => {
      ctrl.get('isSelected')?.valueChanges.subscribe(isSelected => {
        const correctMarksCtrl = ctrl.get('correctAnswerMarks');
        if (isSelected) {
          correctMarksCtrl?.setValidators([Validators.required]);
        } else {
          correctMarksCtrl?.clearValidators();
        }
        correctMarksCtrl?.updateValueAndValidity();
      });
    });

    this.cdRef.detectChanges();
  }

  saveAdaptiveAssessments(): void {
    this.submitted = true;
    this.errorMessage = '';
    this.successMessage = '';
    
    if (this.contentBuilderForm.invalid) {
      return;
    }

    // Get selected difficulty levels
    const selectedAssessments = this.adaptiveAssessments.controls
      .filter(c => c.value.isSelected)
      .map(c => ({
        adaptiveAssessmentId: c.value.adaptiveAssessmentId,
        assessmentId: c.value.assessmentId,
        difficultyLevel: c.value.difficultyLevel,
        correctAnswerMarks: c.value.correctAnswerMarks,
        incorrectAnswerMarks: c.value.incorrectAnswerMarks,
        isSelected: c.value.isSelected,
        flag: c.value.flag,
        totalRowCount: c.value.totalRowCount
      }));

    // Get termination criteria
    const terminationCriteria = this.getSelectedTerminationCriteria();
    
    // Create complete config
    const config: IAdaptiveAssessmentConfig = {
      assessmentId: parseInt(this.contentBuilderForm.get('assessmentId')?.value),
      questionBankId: parseInt(this.contentBuilderForm.get('questionBankId')?.value),
      minQuestions: this.contentBuilderForm.get('minQuestions')?.value,
      maxQuestions: this.contentBuilderForm.get('maxQuestions')?.value,
      confidenceThreshold: this.contentBuilderForm.get('confidenceThreshold')?.value,
      timeLimit: this.contentBuilderForm.get('timeLimit')?.value,
      selectionStrategy: this.contentBuilderForm.get('selectionStrategy')?.value,
      terminationCriteria: terminationCriteria,
      adaptiveAssessments: selectedAssessments
    };

    // For backward compatibility with existing API
    const payload = {
      assessmentId: config.assessmentId,
      questionBankId: config.questionBankId,
      adaptiveAssessments: selectedAssessments,
      questionOption: this.QuestionOption,
      // New properties
      adaptiveConfig: {
        minQuestions: config.minQuestions,
        maxQuestions: config.maxQuestions,
        confidenceThreshold: config.confidenceThreshold,
        timeLimit: config.timeLimit,
        selectionStrategy: config.selectionStrategy,
        terminationCriteria: terminationCriteria
      }
    };

    // Save using existing service for backward compatibility
    this.questionService.saveAdaptiveAssessments(payload).subscribe({
      next: (res: any) => {
        if (res.success) {
          // Also save the full configuration using new service
          this.adaptiveAssessmentService.saveAdaptiveAssessmentConfig(config).subscribe({
            next: () => {
              this.successMessage = "Adaptive Assessments saved successfully";
              this.RedirectToReviewAndPublish.next();
            },
            error: (err) => {
              console.error('Error saving adaptive configuration:', err);
              this.successMessage = "Adaptive Assessments saved with basic configuration. Advanced settings may not be applied.";
              this.RedirectToReviewAndPublish.next();
            }
          });
        } else {
          this.errorMessage = 'Unknown error occurred';
        }
      },
      error: (err: any) => {
        console.error('Save error:', err);
        this.errorMessage = 'Unknown error occurred';
      }
    });
  }
  
  /**
   * Validate that min questions is less than max questions
   */
  validateMinMax() {
    const min = this.contentBuilderForm.get('minQuestions')?.value;
    const max = this.contentBuilderForm.get('maxQuestions')?.value;
    
    if (min > max) {
      this.contentBuilderForm.get('minQuestions')?.setErrors({ minMaxError: true });
    } else {
      this.contentBuilderForm.get('minQuestions')?.setErrors(null);
    }
  }
  
  /**
   * Ensure at least one termination criterion is selected
   */
  validateTerminationCriteria() {
    const hasSelected = this.terminationCriteriaFormArray.controls.some(control => control.value);
    
    if (!hasSelected) {
      this.terminationCriteriaFormArray.setErrors({ noCriteriaSelected: true });
    } else {
      this.terminationCriteriaFormArray.setErrors(null);
    }
  }
}
