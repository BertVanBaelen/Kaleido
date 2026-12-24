# Ask page: questions about your own days

**Goal:** a signed-in person asks something like "why was it hard to get my workout done?" and gets an answer based on their own journal. Kaleido reads, counts and judges; a model in Home AI chooses what to look up and words the answer.

**Approved by the owner on 2026-12-23:** build it, smallest version first. Kaleido is the MCP server, as in Home AI's `docs/superpowers/specs/2026-12-23-app-mcp-design.md`. The wire is Home AI's `docs/mcp-for-apps.md`. Home AI is not edited here. This replaces an earlier draft that sent all data ahead in one message.

## One question

1. The person asks on the Ask tab. The app first syncs, so that what was just logged counts.
2. Kaleido makes a random token, keeps only its hash in memory with the person, and calls `POST http://<ai_host>:8099/v2/chat` with the project secret, the function `chatbot`, the language and the date in `instructions`, the question in `message` (no journal data in either) and the token. The rules for the answer are the system prompt of that function in Home AI, so the administrator can change them; `kaleido/DOCS.md` has the text to start with.
3. Home AI asks Kaleido's MCP server, with that token, for its tools, and lets the model use them.
4. Home AI returns the answer. Kaleido withdraws the token, also after an error or when the person stops.

Home AI waits 50 seconds, Kaleido 55, the app 60. A question takes up to 5 model calls of the project's daily limit.

## Turning it on

Two add-on options: `ai_host` (a host name, no scheme or port) and `ai_secret`. Both or neither; with one the add-on does not start. Without them there is no Ask tab, no MCP server and nothing is sent. The MCP server is a second server on port 8098, not listed under `ports`, so only the internal network reaches it. Its address is in the log at start and is entered in Home AI at the project.

Needs a Home AI version after 0.2.4, the first that knows `instructions` and has a system prompt per function.

**Who:** everyone who can sign in, each about their own journal only. They share the project's daily limit and the owner pays.

## Tools

Read-only, and the person comes from the token only. Names and statuses are the person's own; the fixed words are in the app's language.

| Tool            | Arguments                     | Gives                                                                                                                                                                                                                                |
| --------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `journal_days`  | `from`, `to`, at most 31 days | Up to 7 days: per day the status of every category, with "nacht ervoor" and "nacht erna" written out, and the notes. Longer: per category the number of days per status and its 7 most recent bad days, then the notes, newest first |
| `journal_links` | `category`, optional          | The links of the Insights page (for one category: in both directions), or none, or too little data                                                                                                                                   |

A status is **good** (score under 40), **fair** (40 up to 60) or **bad** (60 and higher). Notes are cut to 150 characters. A result stays under 15,000 bytes; what does not fit is left out from the old end and said so.

**Links** use the rules of `2026-12-23-insights-design.md`, from the same code, so the answer cannot claim a link the Insights page does not show.

**Nights.** A `yesterday` category stored on D is the night that starts on D, so the night before day D is stored on D−1.

## The page

The smallest version: a line on where the data goes, one input of at most 300 characters, a button, a stop button while waiting, the answer as plain text and a line for every failure. When the model looked nothing up, the page says that the answer is not based on the journal. Questions and answers are not saved; a reload, signing out or another person clears the screen.

The line: "Je vraag en de gegevens die nodig zijn voor het antwoord gaan naar Home AI. Gebruikt Home AI een cloudmodel, dan verlaten ze je huis. Wie Home Assistant beheert, kan je vragen mogelijk lezen."

## Privacy and safety

- Only the rows of the person behind the token are read; no tool takes a user.
- The token is in no log or stored file. Kaleido logs the tool name and whether it worked, never questions, arguments, results or answers, and stores none of them.
- The MCP server refuses every request without a valid token, and every request with an `Origin` header.
- The model's arguments are untrusted and checked. The model can only read and write text.
- The documentation tells the owner what the tools can give.

## Later, from the mockup

<https://claude.ai/code/artifact/bda26529-0350-4de0-b3ee-f546a72e2a93>: starter buttons made from the owner's own categories, a chart and note cards drawn from what the model looked up, a day sheet, follow-up buttons, the drooping tulip for "not in your journal". Watch there: the mockup pairs a day with the night after it; the right one is the night before. It also promises "there was a reason in your notes", which cannot be promised.

## Testing

Automated: the tools (which night goes with which day, size limit, arguments), the MCP rules (tokens, two people at once, the website's port does not serve `/mcp`) and the route with a fake Home AI. By hand on the server: two people each get their own answer; port 8098 does not answer from the home network or the public address; the real model uses the tools within the time, also on an iPhone.
