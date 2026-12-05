// Public entry point of the EIE Intelligence Engine. The platform imports
// only from here. The engine imports nothing from the platform modules.
export { createEngine, type Engine, type EngineQuestion } from "./engine.ts";
export {
  buildIndex,
  classify,
  classifyHierarchical,
  classifySubject,
  type SubjectClassification,
  type Classification,
  type SyllabusEntry,
  type SyllabusIndex,
} from "./classify.ts";
export {
  classifyQuestion,
  V3_PARAMS,
  CLASSIFIER_RELEASE_GATE,
  type AbstainReason,
  type QuestionClassification,
} from "./question-classifier.ts";
export { CONCEPT_CARDS, type TrackCode } from "./concepts/cards.ts";
export { extractConcepts, type ConceptEvidence } from "./concepts/features.ts";
export {
  calibrate,
  estimateDifficulty,
  expectedCorrectForLevel,
  levelFromLogit,
} from "./difficulty.ts";
export { NullProvider, ScriptedProvider, type SolverProvider } from "./provider.ts";
export { runReferenceSolution, solveWithReference } from "./solve.ts";
export { verifyAnswer, type VerifyOptions } from "./verify.ts";
export { equivalent } from "./symbolic.ts";
export { hasUnitText, parseQuantity, parseUnit, sameDimension, type Dimension } from "./units.ts";
export { evaluate as evaluateExpression } from "./expr/evaluate.ts";
export { parse as parseExpression, freeVariables, type Node as ExprNode } from "./expr/parser.ts";
export { CONCEPTS, CONCEPT_BY_ID, type Concept } from "./concepts/library.ts";
export * from "./qr/types.ts";
export {
  inheritUses,
  qrId,
  showableAsCorrect,
  solutionHash,
  validateGraph,
  validateQR,
  withPart,
  type Problem as QRProblem,
} from "./qr/invariants.ts";
export type * from "./types.ts";
export {
  analyseTrack,
  WEAKNESS_CONFIG,
  type AttemptWindow,
  type Confidence,
  type ResponseEvent,
  type UnitStats,
  type WeaknessReport,
} from "./weakness.ts";
export { checkOptionConsistency, type ConsistencyOutcome } from "./consistency.ts";
export {
  detectFormat,
  detectTarget,
  extractQuantities,
  MAX_STEM_LENGTH,
  toSI as quantityToSI,
  understand,
  // understand() and its helpers throw UnderstandingInputError for stems over
  // MAX_STEM_LENGTH; a service caller maps it to a typed Result.
  UnderstandingInputError,
  UNDERSTANDING_RELEASE_GATE,
  UNDERSTANDING_VERSION,
  type Format as QuestionFormat,
  type FormatConfidence,
  type Understanding,
} from "./understand/understand.ts";
export {
  inHouseEngine as symbolicEngine,
  printExpression,
  type CasResult,
  type Domain as SymbolicDomain,
  type Roots,
  type SymbolicEngine,
} from "./cas/index.ts";
export { INTEGRATED_CLASSIFIER_VERSION } from "./integrate/classify-solved.ts";
export { SOLVER_VERSION } from "./solver/solver.ts";
export { VERIFIER_VERSION } from "./verifier/verify.ts";
export { COMPOSER_VERSION } from "./explain/compose.ts";
export { COMPLEXITY_VERSION } from "./complexity/profile.ts";
