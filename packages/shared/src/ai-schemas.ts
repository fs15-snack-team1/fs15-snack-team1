import { z } from 'zod';

export const CompetencyAxisSchema = z.enum([
  'PROBLEM_ANALYSIS',
  'DOMAIN_DESIGN',
  'EXECUTION_QUALITY',
  'DATA_IMPACT',
  'COLLAB_COMM',
  'OWNERSHIP_GROWTH',
]);

export const JobRoleCategorySchema = z.enum([
  'DEV',
  'PM',
  'DESIGN',
  'DATA',
  'QA',
  'ETC',
]);

// 1. experiences.tools_and_skills & source_metadata
export const ToolsAndSkillsSchema = z.array(z.string().min(1).max(50)).max(30);

export const ExperienceSourceMetadataSchema = z.object({
  githubAuthor: z.string().optional(),
  isVerifiedOwner: z.boolean().optional(),
  analyzedPrCount: z.number().int().nonnegative().optional(),
  analyzedIssueCount: z.number().int().nonnegative().optional(),
});

// 2. job_gap_analyses (radar_scores, requirement_checks, recommended_experiences)
export const RadarAxisScoreSchema = z.object({
  axis: CompetencyAxisSchema,
  requiredScore: z.number().int().min(0).max(100),
  myScore: z.number().int().min(0).max(100),
});

export const RequirementCheckSchema = z.object({
  requirementType: z.enum(['REQUIRED', 'PREFERRED']),
  requirementText: z.string().min(1),
  isMet: z.boolean(),
  evidenceSummary: z.string().min(1),
  relatedExperienceId: z.string().uuid().nullable(),
  defenseGuide: z.string().nullable(),
});

export const RecommendedExperienceItemSchema = z.object({
  experienceId: z.string().uuid(),
  matchScore: z.number().int().min(0).max(100),
  reason: z.string().min(1),
});

export const JobGapAnalysisResultSchema = z.object({
  overallFitScore: z.number().int().min(0).max(100),
  radarScores: z.array(RadarAxisScoreSchema).length(6),
  requirementChecks: z.array(RequirementCheckSchema),
  recommendedExperiences: z.array(RecommendedExperienceItemSchema),
});

// 3. cover_letter_fact_checks.warnings (P1)
export const FactCheckWarningSchema = z.object({
  targetSentence: z.string().min(1),
  warningType: z.enum([
    'UNVERIFIED_ROLE',
    'UNVERIFIED_SKILL',
    'EXAGGERATED_METRIC',
    'UNSUPPORTED_CLAIM',
  ]),
  reason: z.string().min(1),
  relatedExperienceId: z.string().uuid().nullable(),
  suggestionGuide: z.string().min(1),
});

// 4. mock_interview_sessions.context_snapshot
export const InterviewContextSnapshotSchema = z.object({
  jobPosting: z.object({
    companyName: z.string(),
    positionTitle: z.string(),
    roleCategory: JobRoleCategorySchema,
    requiredSkills: z.array(z.string()),
    mainTasks: z.array(z.string()),
    qualifications: z.array(z.string()),
    preferredQualifications: z.array(z.string()),
  }),
  gapAnalysis: z
    .object({
      overallFitScore: z.number().int().min(0).max(100),
      weakRequirements: z.array(z.string()),
    })
    .nullable(),
  coverLetters: z.array(
    z.object({
      coverLetterId: z.string().uuid(),
      questionOrder: z.number().int().min(1),
      questionText: z.string(),
      content: z.string(),
    }),
  ),
  experiences: z
    .array(
      z.object({
        experienceId: z.string().uuid(),
        title: z.string(),
        roleTitle: z.string().nullable(),
        toolsAndSkills: z.array(z.string()),
        situation: z.string(),
        task: z.string(),
        action: z.string(),
        result: z.string(),
      }),
    )
    .min(1),
});

// 5. mock_interview_messages.cited_context
export const CitedContextSchema = z.object({
  sourceType: z.enum(['COVER_LETTER', 'GAP_ANALYSIS', 'EXPERIENCE']),
  sourceId: z.string().uuid().nullable(),
  excerpt: z.string().min(1),
});

// 6. mock_interview_sessions.feedback_report
export const MockInterviewFeedbackReportSchema = z.object({
  overallComment: z.string().min(1),
  starScores: z.object({
    situation: z.number().int().min(1).max(5),
    task: z.number().int().min(1).max(5),
    action: z.number().int().min(1).max(5),
    result: z.number().int().min(1).max(5),
    overall: z.number().min(1).max(5),
  }),
  strengths: z.array(z.string()),
  improvements: z.array(z.string()),
  turnFeedbacks: z.array(
    z.object({
      turnNumber: z.number().int().min(1),
      questionSummary: z.string(),
      answerAssessment: z.string(),
      improvementTip: z.string(),
    }),
  ),
  actionItems: z.array(
    z.object({
      targetType: z.enum(['EXPERIENCE', 'COVER_LETTER']),
      targetId: z.string().uuid(),
      targetTitle: z.string(),
      suggestion: z.string(),
      deepLinkPath: z.string(),
    }),
  ),
});
