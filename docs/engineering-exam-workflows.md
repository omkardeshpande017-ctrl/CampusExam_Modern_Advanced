# Engineering-college examination workflows

## Faculty allocation
Admin creates courses and subjects, then assigns a teacher to a subject for a specific semester, section and academic year. The API validates that the subject belongs to the selected course/semester and rejects duplicate active allocations. Teacher paper submissions are rejected unless an active matching allocation exists.

## Teacher paper submission and approval
Teachers compose a paper in the web editor or attach a privately hosted PDF URL. Teachers cannot create live exam schedules directly; the examination cell schedules an approved paper. Paper metadata includes exam type, duration, marks, instructions and status. Admin/HOD can mark a submission Under Review, Approved, Changes Requested or Rejected and record review notes. Only approved papers can be scheduled through `POST /api/exams/from-approved-paper/:paperId`. The created exam is linked to the exact approved paper, and students receive its approved text/attachment metadata in the exam view.

## Tablet examination
Student tablet mode separates the official question paper and handwritten answer sheet into two tabs. The answer sheet supports touch/stylus drawing, ruled pages, page navigation, undo, clear, explicit save and submit confirmation. Each saved page is stored against the authenticated student's active attempt. Page images are size-limited and submissions are deadline-checked.

## Before live campus use
- Add file upload to private object storage with malware scanning, signed URLs and retention controls.
- Require MFA for examination-cell roles, immutable audit events and dual approval for final papers.
- Add transactional exam publishing, exam-window eligibility, invigilation controls, browser/device recovery, offline encrypted drafts, and load testing.
- Add proctoring only with institutional policy, consent, accessibility review and data minimization.
- Canvas answer sheets are image snapshots, not vector stroke recordings; production should use chunked uploads, resumable transfer and a durable object store instead of MongoDB document payloads.
