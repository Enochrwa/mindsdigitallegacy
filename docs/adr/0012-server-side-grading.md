# ADR 0012: Quizzes are graded on the server, and only a result completes a quiz lesson

Status: accepted (December 2026). Sprint 8, L2 and L3.

## Context

Sprint 8 adds quiz and assignment lessons. A quiz is only worth anything if a learner cannot read the answers
beforehand or mark the lesson done without passing. The browser is not a safe place for either.

## Decision

1. **The answer key never leaves the server toward a learner.** A quiz is stored with `correctOptionIds` and an
   optional `explanation` per question. The learner shape is built field by field (`toLearnerQuiz`), so a field added
   later cannot leak by accident. It carries the question, the options and a `multiple` flag ("select all that
   apply"). Tests fail if `correctOptionIds` or `explanation` appears in any learner response before the reveal.
2. **A reveal happens only after a pass or the last attempt.** After either, the lesson response carries the correct
   options and the explanations. During the attempts the learner is told the score and which questions to revisit,
   not what the answers are.
3. **Grading is exact.** A question counts only if the chosen set equals the correct set (no partial credit, so
   ticking every option never helps). The pass test is integer arithmetic (`correct * 100 >= passMark * total`), so
   70% passes at exactly 7 of 10.
4. **Attempts are immutable records** (`quizattempts`), numbered per learner and lesson. Two unique indexes carry the
   rules: `(userId, lessonId, attemptNumber)` is the attempts cap even when two requests race (the loser counts again,
   up to three times), and `(userId, lessonId, idempotencyKey)` makes a replayed submit return the stored attempt with
   `200` instead of counting twice. After a pass no further attempts are accepted.
5. **A quiz or assignment lesson is completed only by its result.** `PUT .../progress` refuses these lessons
   (`ASSESSED_LESSON`). A passed attempt, or an assignment a person accepted, writes the completed progress row.
6. **Completion needs evidence, not just a row.** A required quiz or assignment counts as done only if a passed attempt
   or an accepted submission exists. A forged progress row alone never completes a course (tested).
7. **Competencies** are short statements on lessons. They are recorded on the enrolment at completion (so later edits
   do not rewrite what a learner showed) and shown in My learning and on the certificate.
8. **Assignments are reviewed by a person.** The learner sends text or an https link; staff accept or ask for changes
   with feedback the learner sees. Accepting finishes the lesson; asking for changes after an acceptance takes the
   credit back and re-checks the course. Reviewer ids are never sent to learners.

## Consequences

- A learner who has used every attempt can see the answers and cannot pass; an administrator can add attempts only by
  editing the quiz (a per-learner reset is a later story).
- A quiz that is edited after learners passed it does not change old results: attempts store the questions that were
  wrong at grading time.
- Quizzes and assignments cannot be free previews, because they need an enrolment.
- The submit routes have their own tighter rate limit (20 a minute) beside the general learning limit.
