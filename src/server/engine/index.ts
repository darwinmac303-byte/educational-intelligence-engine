// Public entry point of the EIE Intelligence Engine. The platform imports
// only from here. The engine imports nothing from the platform modules.
export { createEngine, type Engine, type EngineQuestion } from "./engine";
export {
  buildIndex,
  type Classification,
  type SyllabusEntry,
  type SyllabusIndex,
} from "./classify";
export {
  calibrate,
  estimateDifficulty,
  expectedCorrectForLevel,
  levelFromLogit,
} from "./difficulty";
export { NullProvider, ScriptedProvider, type SolverProvider } from "./provider";
export { runReferenceSolution, solveWithReference } from "./solve";
export { verifyAnswer } from "./verify";
export { equivalent } from "./symbolic";
export { parseQuantity, parseUnit } from "./units";
export type * from "./types";
