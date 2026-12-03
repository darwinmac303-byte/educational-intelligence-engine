-- Official marking schemes, copied from the draft pattern maps in
-- eval/syllabus/{jee_main,neet}.yaml (EIE-Bench), which cite the bulletins.
-- Non-production seed (CLAUDE.md §4). CBSE has no pattern or marking yet:
-- the Sample Question Papers have not been collected, so CBSE has no exam
-- mode. JEE (Advanced) documents have not been collected either.
insert into public.marking_schemes
  (code, track_id, applies_to, correct, incorrect, unanswered, is_official, source_id, source_page, source_section, description)
select x.code, t.id, x.applies_to::public.question_type[], x.correct, x.incorrect, x.unanswered, true, s.id, x.page, x.section, x.description
from (values
  ('jm-mcq', 'JEE_MAIN', '{mcq_single}', 4, -1, 0, 'jm27-bulletin', 17,
   '2.4 Pattern of Examination, Paper 1 (B.E./B.Tech.), item 2',
   'Correct answer or the most appropriate answer: four marks (+4). Incorrect answer: minus one mark (-1). Unanswered or marked for review without selecting any option: no mark (0).'),
  ('jm-numerical', 'JEE_MAIN', '{integer}', 4, -1, 0, 'jm27-bulletin', 17,
   '2.4 Pattern of Examination, Paper 1 (B.E./B.Tech.), item 3',
   'Questions for which the answer is a numerical value. Correct answer: four marks (+4). Incorrect answer: minus one mark (-1). Unanswered or marked for review without filling any numerical value: no mark (0).'),
  ('neet-mcq', 'NEET_UG', '{mcq_single}', 4, -1, 0, 'neet26-bulletin', null,
   'Chapter 4, 3. Important Points to Note',
   'Correct answer or the most appropriate answer: four marks (+4). Any incorrect option marked: minus one mark (-1). Unanswered: no mark (0).')
) as x(code, track, applies_to, correct, incorrect, unanswered, source, page, section, description)
join public.exam_tracks t on t.code = x.track
join public.sources s on s.code = x.source;
