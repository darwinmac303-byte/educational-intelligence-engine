// Public entry point of the curriculum module (ADR-001). Owns tracks,
// classes, subjects, units, chapters, topics, syllabus versions and the
// track mappings. It knows nothing about students.
export * from "./syllabus-service";
export * from "./tracks";
export type * from "./syllabus-tree";
