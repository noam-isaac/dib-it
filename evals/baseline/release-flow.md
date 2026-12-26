---
name: release-flow
description: Review a change, deploy and show its working preview with the PR, then wait for approval before merging and publishing.
---

Check scope, tests, reviews, unresolved threads and current PR head. Deploy and verify the changed flow on that head. Show the PR and working preview URL to the user, include visual evidence for UI changes, explain how to try them, then wait for approval. A general merge and deploy request does not waive preview review. Skip only on an explicit waiver.

After approval recheck the version, feedback and checks, merge and publish, verify production and reconcile the original local checkout with the released result. Preserve unrelated changes and remove only verified leftovers.
