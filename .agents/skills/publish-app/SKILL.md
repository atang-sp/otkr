---
name: publish-app
description: >-
  Use this skill when the user asks to publish, release, deploy, or finalize changes for the app. Trigger keywords include: 发版, 部署, 总结进展, 提交代码, 提交MR, 合并MR, git commit, push, merge, deploy, release, tag. This skill automates the release process on the master branch, including committing, ensuring CI passes, pushing, and tagging.
---

# Publish App Workflow (发版流程)

When the user triggers the "发版" (Release) keyword, strictly follow these steps to release the application. **Never create a release branch.** All releases must happen directly on the `master` branch.

## Steps

1. **Summarize Progress (总结进展)**
   - Review what has been done recently.
   - Generate a concise summary of the changes to be included in this release.

2. **Branch Check (确认分支)**
   - Check the current git branch using `git branch --show-current`.
   - If not on `master`, switch to `master` (`git checkout master`).

3. **Commit and Push (提交与推送)**
   - Stage all changes: `git add .`
   - Commit the changes using the summary generated in Step 1: `git commit -m "chore: release - <summary>"`
   - Push the branch to the remote repository: `git push origin master`.

4. **Wait and Fix CI (等待并修复 CI)**
   - Check the CI pipeline status (e.g., using GitHub Actions web API/CLI: `gh run list --branch master`).
   - Monitor the CI status.
   - **Crucial**: If the CI fails, investigate the logs, make necessary code fixes on `master`, commit, and push again.
   - Repeat this process until the CI pipeline passes completely.

5. **Tagging (打 Tag)**
   - Determine the next version number following Semantic Versioning (e.g., `v1.0.1`). You can check existing tags using `git tag --list 'v*' --sort=-v:refname`.
   - Create a git tag on the current `master` commit: `git tag <version_number>` (e.g., `git tag v1.0.1`).
   - Push the tag to remote: `git push origin <version_number>`.

6. **Ensure Release Success (确保版本发布成功)**
   - Verify that the tag push triggers the CD pipeline.
   - Inform the user once the entire release is successfully triggered and pipeline logic is solid.
