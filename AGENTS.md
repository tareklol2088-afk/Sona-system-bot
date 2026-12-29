# Rules for this repository

A Discord bot skeleton: TypeScript, discord.js 14, PostgreSQL with Drizzle. Two modules are to be built here, described in `ROADMAP.md`. They will later be copied into a larger bot that has the same core, so **staying inside the allowed files matters as much as working code**.

## Files you may change

- `src/modules/colors/**`, `src/modules/welcome/**`: new
- `test/integration/colors.test.ts`, `test/integration/welcome.test.ts`: new
- `src/modules/index.ts`: one import and one line per module
- `src/worker/tasks.ts`: one import and one line per picture
- `src/locales/ar.json`, `src/locales/en.json`: add keys only, always in both
- `drizzle/**`: only through `npm run db:generate`

Do not change `src/core`, `src/discord`, `src/ui`, `src/app.ts`, the other modules or the config files, and do not add packages. If a feature seems impossible without that, stop and write down what is needed and why.

## Commands

- `npm run check`: types, lint, formatting and all tests. Must pass before you say that something is done.
- `npm test -- colors`: only the tests whose file name contains `colors`.
- `npm run format`, `npm run db:generate`
- `npm run dev` needs a bot token. Never print, commit or ask for the token.

The tests start their own database and a fake Discord, `test/support/fake-discord.ts`.

## How it works

A slash command, a text alias or a button goes to `src/discord/router.ts`, then through the access check, then to the module. A command never sends a message itself: it returns a `View`, and the router sends it.

Copy the patterns of `src/modules/example`. It has settings, a settings page with a modal, a table, a command, a button and a picture. `src/discord/module.ts` documents everything a module can declare.

- **Settings:** Zod schema, `defaults` and `fields`. The `/settings` page is built from `fields`. The kinds are `channels`, `roles`, `choice`, `integer` and `lines`. For anything else, such as a long text, make a page like `example/title-page.ts`. An on/off setting is a `choice`.
- **Texts:** every text that people see is a key in both locale files. Arabic is the main language. Use simple standard Arabic.
- **Module name:** needs `module.<name>.name` and `module.<name>.description` in both locale files.
- **Errors that the user can fix:** `throw new UserError('key')`. Let every other error reach the router. Never swallow one.
- **Buttons:** `customId(module, action, id)`. The id holds only a row number or a revision. The state is in the database.
- **Roles:** only through `src/modules/roles/module.ts`. To make, order and delete roles use `rolesLeft`, `createPublicRole`, `placeBelowBot` and `deletePublicRole`. In tests, `bots.discord.roles` holds every role of the server. A member who picks a role gets it with `publicRoleProblem`, then `requireFree`, then `changeRoles`.
- **Pictures:** drawn in the worker thread through `src/worker/tasks.ts`, with `Drawing` from `src/ui/drawing.ts`. The input and output are plain data.
- **Long or timed work:** keep its state in a table and continue it from `sweep`, which runs every 5 seconds and must be safe to repeat. Start slow Discord work with `Background` from `src/core/background.ts`, so that `sweep` returns at once. No `setTimeout`.
- **Discord events:** `events` in the module definition. Each handler checks by itself that the module is on.
- **Several clicks at the same moment:** use a unique constraint, or `UPDATE ... WHERE status = ...`. Never read and then write.

## Always

- Every table row belongs to a `guild_id`, with `onDelete: 'cascade'` through `guildId()`. No Discord IDs in the code.
- Limits are checked in Zod and in the database, not only in the interface.
- Every message uses Components V2, without an accent colour. No embeds.
- `repository.ts` and `service.ts` files do not import discord.js.
- Mentions do not ping unless the message opts in for exactly one member.
- Files stay under 300 lines.
- Every behaviour in `ROADMAP.md`, and every hard case, has a test.

## Design

- Colors come from `theme` only. Never write a color code in a card, except the member colors.
- Use an aligned grid, equal margins and one accent color. Avoid emoji, decorations without a purpose and childish styling.
- After changing a picture, render it with real data and inspect it at full size and at 350 px wide. Check long Arabic names, few items and many items. Fix visual issues before sharing it.
- In Arabic text, put at most one command on each line, at the end.

## Work

- Before finishing, review the diff for double clicks, interrupted jobs, missing permissions, deleted roles, very large servers and needless requests.
- Every fixed bug gets a test that fails without the fix.
- Keep unused code, duplicate helpers and comments that repeat the code out of the diff.
- Work on a branch and open a pull request. Never push to `main`. Done means that `npm run check` passes and CI is green.
