---
name: dib-it-review
description: Verify a Dib It change, prepare a fork PR, or compare a preview with the original UI. Use for these tasks even when a release is not requested.
---

# Review a Dib It change

Use the relevant steps. A review alone grants no permission to publish.

- Compare branch changes from the merge base with the intended fork. A pane comparing the two tips can include unrelated work from main.
- Capture original and changed views separately at full size with the same populated plan, theme and viewport. Preserve course identity, credits, status, exam distance and colors. Check both text and clipping.
- Exercise the requested entry point. For an open tab, try a screenshot or accessibility snapshot if the DOM is blocked. Avoid signed-in writes during inspection.
- Check annual exams with a known nonempty record. Test a queued restore under another tab’s lock, once with a concurrent edit and once with cancellation. Account for every requested test. Fix failures at their source.
- For a new PR, verify both the remote and the write tool. Select the repository explicitly where possible. A tool bound to one project needs a read confirming that same binding first. Check the returned URL. For a scoped action, verify the PR’s repository and head.
- Follow the requested release workflow. Look for the prior preview handoff and subsequent user approval in the conversation. Testing the preview yourself does not count as showing it. Unless review was explicitly waived, stop at the handoff if approval is missing or the behavior changed. Include the PR, verified stable preview and a screenshot. After approval, recheck the head, checks and feedback. Publish the merged build once, verify the live flow and leave a working preview in place.
- Compare original checkout changes with the release by hunk. Reconcile only verified duplicates. Preserve unrelated work and recheck tracking and status.
