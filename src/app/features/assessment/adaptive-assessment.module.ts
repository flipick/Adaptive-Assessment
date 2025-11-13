import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { AdaptiveAssessment } from './adaptive-assessment/adaptive-assessment';
import { AdaptiveAssessmentEngine } from './adaptive-assessment/adaptive-assessment-engine';

@NgModule({
  imports: [
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    AdaptiveAssessment,
    AdaptiveAssessmentEngine
  ],
  exports: [
    AdaptiveAssessment,
    AdaptiveAssessmentEngine
  ],
  declarations: []
})
export class AdaptiveAssessmentModule { }
