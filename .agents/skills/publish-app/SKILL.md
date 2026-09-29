---
name: publish-app
description: >-
  Use this skill when the user asks to "发版" (publish / release) the app. This skill automates the release process including branching, committing, pushing, ensuring CI passes, merging, and tagging.
---

# Publish App Workflow (发版流程)

When the user triggers the "发版" (Release) keyword, strictly follow these steps to release the application.

## Steps

1. **Summarize Progress (总结进展)**
   - Review what has been done recently.
   - Generate a concise summary of the changes to be included in this release.

2. **Branching (切换分支)**
   - Check the current git branch using `git branch --show-current`.
   - If the current branch is `main` or `master`, create and switch to a new release branch (e.g., `git checkout -b release/vX.Y.Z` or a suitable feature branch name based on the context).
   - If you are already on a non-main/master branch, you can stay on it.

3. **Commit and Push (提交与推送)**
   - Stage all changes: `git add .`
   - Commit the changes using the summary generated in Step 1: `git commit -m "chore: release - <summary>"`
   - Push the branch to the remote repository: `git push -u origin HEAD` (or the specific branch name).

4. **Wait and Fix CI (等待并修复 CI)**
   - Check the CI pipeline status (e.g., using `gh pr checks` or via GitHub Actions web API/CLI). If GitHub CLI (`gh`) is available, create a Pull Request: `gh pr create --fill`.
   - Monitor the CI status.
   - **Crucial**: If the CI fails, investigate the logs, make necessary code fixes, commit, and push again.
   - Repeat this process until the CI pipeline passes completely.

5. **Merge MR/PR (合并 MR/PR)**
   - Once CI is green, merge the Pull Request into `main`/`master`.
   - Command: `gh pr merge --merge --delete-branch` (or merge it manually via git commands if MR process is strictly manual, e.g., `git checkout master && git merge <branch> && git push`).

6. **Tagging (打 Tag)**
   - Checkout the updated `main`/`master` branch and pull latest changes (`git pull`).
   - Determine the next version number following Semantic Versioning (e.g., `v1.0.1`). You can check existing tags using `git tag --list 'v*' --sort=-v:refname`.
   - Create a git tag: `git tag <version_number>` (e.g., `git tag v1.0.1`).
   - Push the tag: `git push origin <version_number>`.

7. **Ensure Release Success (确保版本发布成功)**
   - Verify that the tag push triggers the CD pipeline (e.g., the Expo release workflow `.github/workflows/expo-release.yml` we configured).
   - Monitor this CD pipeline to ensure the build and release process completes successfully.
   - Inform the user once the entire release is successfully completed and deployed.
