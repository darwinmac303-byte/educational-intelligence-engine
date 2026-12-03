import Link from "next/link";

export default function HomePage() {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-3xl font-bold">Prepare for your exam, one track at a time</h1>
      <p className="text-ink-muted">
        EIE supports four separate tracks: CBSE, JEE Main, JEE Advanced and NEET. Each has its own
        syllabus, pattern and marking scheme.
      </p>
      <p className="text-ink-muted">
        This is an early development build. Practice, exams and analytics are not available yet.
      </p>
      <div>
        <Link
          href="/login"
          className="inline-flex min-h-11 items-center rounded-md bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-strong"
        >
          Sign in or create an account
        </Link>
      </div>
    </div>
  );
}
