import { subjectClasses } from "./subjects";

export function SubjectMark({ code, name }: { code: string; name: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-sm font-medium text-ink">
      <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-sm ${subjectClasses(code).dot}`} />
      {name}
    </span>
  );
}
