# The software factory

One small change goes in as a ticket. A tested draft pull request comes out, with a report on what to read closely. A person always decides what gets merged.

```
ticket -> front door -> build -> judge and test -> second reader -> draft pull request -> you
```

## Why it's built this way

The idea comes from a short video by Simon Maple of The AI Native Dev. On an open source repository, anyone who comments on a pull request can steer a software factory's agents, and GitHub doesn't yet have the controls to stop that. Most of the repositories this runs in are public, so the controls are built in here:

| Risk | What the factory does |
| --- | --- |
| A stranger writes an issue or comment that tells the agent what to do | It starts only when someone who can push code adds the `factory` label to an issue that someone who can push code wrote. It never reads comments. |
| The ticket is edited after it was approved | It uses the text from the moment the label was added. |
| The agent is talked into leaking a key | The agent has file tools only: no shell, no web. Its code runs only on machines that hold no Claude sign-in, and those machines save no cache for later runs. The one job that can write to the repository has no sign-in and runs none of the changed code. |
| The agent changes its own rules | A change to `.github/`, `.claude/`, `factory/` or a secrets file stops the job, and the rules always come from the target branch. |
| A risky change looks harmless | Payments, sign-in, the database, messages to people, packages, hosting and the checks themselves are named in the report, so you read those parts closely. On Supabase, so is any file that uses the service role key, because that key skips row level security. |
| A broken change gets through | Tests and types run again on a clean copy, and a second reader checks each "Done when" line. |

What's left: a file already in the repository could still mislead the agent, which is why nothing merges by itself.

## Use it

**From a Claude Code session, with no setup.** Open a session on this repository and say what you want: "Factory: customers should see delivery fees before they order." It follows `.claude/skills/factory`.

**From GitHub, by itself.** Open an issue with the *Factory ticket* form and add the `factory` label. To turn this on:

1. Merge this folder into the main branch, and create a label called `factory`.
2. In Settings > Secrets and variables > Actions, add the secret `CLAUDE_CODE_OAUTH_TOKEN` (run `claude setup-token` on your computer; it uses your Claude plan) or `ANTHROPIC_API_KEY` (billed per use).
3. On the same page, under Variables, set `FACTORY_ENABLED` to `true`. Delete it to switch the factory off.
4. In Settings > Actions > General, turn on *Allow GitHub Actions to create and approve pull requests*. Without it, the factory leaves a branch for you to open.

Each agent run stops at the `budgetUsd` in `factory/config.json`. A ticket uses two or three runs: build, one repair if a check fails, and the second reader.

**Factory gate** runs on every pull request, from anyone. It uses no AI and no secrets.

## Put it in another project

From this repository: `node factory/cli.mjs init ../other-project`

It reads the project's packages, recognises Convex, Clerk, Supabase, Next.js, Expo, Tailwind with shadcn/ui and Resend, and writes a starting `factory/config.json`. Edit that file to add checks, sensitive files and standards.

## Test the factory itself

`node --test "factory/test/*.test.mjs"` needs Node 22 and nothing installed.
