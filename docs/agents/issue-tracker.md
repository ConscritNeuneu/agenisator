# Issue tracker

Use GitHub Issues in `ConscritNeuneu/agenisator` for specs and tickets.
Verify the target repository before creating an issue.

- Publish a spec or ticket by creating a GitHub issue.
- Fetch a ticket by reading its body, labels, and comments.
- Search open issues by label when triaging.
- Use GitHub sub-issues to attach tickets to a parent. If unavailable, add
  `Part of #<parent>` to the child and link it from the parent.
- Use GitHub issue dependencies for blockers. If unavailable, add
  `Blocked by: #<issue>` to the ticket. A ticket is ready when its blockers
  are closed.
- Add a comment explaining the resolution before closing an issue.

For Wayfinder, use a parent issue labelled `wayfinder:map` and link the
tickets as children. Pick the first open, unassigned, unblocked ticket in
map order. Assign it before starting and record the outcome in the map
when closing it.

**PRs as a request surface: no.**
