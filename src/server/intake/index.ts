// Public entry point of the intake module (PF-4: manual material ingestion).
export * from "./intake-service";
export {
  CURRICULUM_KINDS,
  INTAKE_CLASS_LEVELS,
  INTAKE_STATUSES,
  MATERIAL_TYPES,
  MAX_UPLOAD_BYTES,
  PROVENANCE_CLASSES,
  type ExtractionRun,
  type IntakeSource,
  type MaterialSegment,
  type MaterialUpload,
  type MaterialUploadDetail,
} from "./schemas";
