# Code signing policy

> The Windows files are not signed yet. This page is the policy that applies from the first signed release.

Free code signing provided by [SignPath.io](https://about.signpath.io), certificate by [SignPath Foundation](https://signpath.org).

Windows then shows "SignPath Foundation" as the publisher of the files.

## What is signed

`ghessesaz.exe` and the Windows installers of a [release](https://github.com/yaadestan/ghessesaz/releases). They are
built from a version tag of this repository by [release.yml](../.github/workflows/release.yml) on GitHub's own machines,
and nothing is signed that was built elsewhere. Libraries of other projects inside the package keep their own state,
signed or not. Every signed file has the product name `Ghessesaz` and the version of the release.

## Team

- Committers and reviewers: [Sajjad Servatjoo](https://github.com/TheServat)
- Approvers: [Sajjad Servatjoo](https://github.com/TheServat)

Changes proposed by anyone else are reviewed by a committer before they are merged. Every release is approved by hand
before it is signed. Everyone in the team uses multi-factor authentication for GitHub and SignPath.

## Privacy policy

This program will not transfer any information to other networked systems unless specifically requested by the user or the
person installing or operating it.

Stories, voices, recordings and settings stay on the computer. The program has no accounts, no statistics and no
advertising. It uses the network only for these:

| When | With whom | What is sent |
| --- | --- | --- |
| The speech models are not there yet (never with the offline installer) | [Hugging Face](https://huggingface.co/privacy) and [GitHub](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement) | Only the request for the files |
| You search for sounds on the internet | [Wikimedia Commons](https://foundation.wikimedia.org/wiki/Policy:Privacy_policy), Hugging Face, or [Freesound](https://freesound.org/help/privacy/) with your key | Your search words |
| You enter the key of a writing assistant and use it | The service that you choose: [OpenAI](https://openai.com/policies/privacy-policy/), [Google Gemini](https://policies.google.com/privacy), [OpenRouter](https://openrouter.ai/privacy) or the address that you give | The text of the story and what you ask for |
| You enter the key of a voice service and use it | [ElevenLabs](https://elevenlabs.io/privacy-policy) or [fal.ai](https://fal.ai/legal/privacy-policy) | Descriptions of voices, the text to be read, and a recording if you ask for its voice |
| You let an assistant such as Claude Code work in the program ([mcp.md](mcp.md)) | The service of that assistant | What it reads of the story |

Keys are kept in the browser on the same computer and are sent only to their own service.

## Installing and removing

The installer works for one user and asks for no administrator password. It adds the program, a Start menu entry and, if
wanted, an icon on the desktop. Remove it in Windows under Settings → Apps; it asks before it deletes downloaded models.

## Reporting a problem

Open an [issue](https://github.com/yaadestan/ghessesaz/issues). If you believe that a signed file breaks this policy, you
can also write to support@signpath.io.

## خلاصهٔ فارسی

فایل‌های ویندوز هنوز امضا ندارند. از اولین نسخهٔ امضاشده، SignPath Foundation آن‌ها را رایگان امضا می‌کند و نامش به‌عنوان ناشر دیده می‌شود. فقط فایلی امضا می‌شود که GitHub از کد همین پروژه ساخته و سازنده دستی تأییدش کرده باشد. برنامه چیزی به جایی نمی‌فرستد، مگر کاری که خودت خواسته باشی.
