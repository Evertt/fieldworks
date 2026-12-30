# Independent review of Fieldworks on develop

Please review the structure and readability of the whole local `develop` branch, including code that hasn't changed recently. Record the commit you review. Leave my working tree and branch untouched and return the review in chat. Follow the repository's instructions, including its guidance on CodeGraph.

Use Opus 5.6 subagents in parallel if available. Give each a distinct area below and the same product context. As lead reviewer, check their most consequential claims against the source, resolve disagreements and give me one coherent recommendation. Tell me what you actually covered. Please form your conclusions before reading previous reviews or their file inventories. I'd like an independent second opinion.

## Product context

I'm the only person with the mobile app installed. It's pre-release and hasn't been distributed through an app store. I can replace my build alongside a server update. Distinguish the work required today from compatibility obligations once other people have the app.

I want the engineer, customer and planner portals to look and behave like the same app. I'd expect the links in the bottom bar to vary by role. Screens, data and permissions obviously vary too. If you recommend a different navigation pattern or presentation for one audience, explain the user need. A difference in today's code or an exception in a guard spec tells us what exists. Look for evidence of why it exists and say when intent is unknown.

## Review areas

1. **Portals and navigation.** Should `(field)` become `(engineer)`? Compare a shared `src/routes/(mobile)/+layout.svelte`, a shared shell component composed by role layouts, and combining the two. Sketch your preferred tree and show how one page supplies a title, Back destination and action, and how a role supplies its tabs. Trace opening a detail from a notification versus a direct link. Check web and Tauri behavior, scrolling, printing, the office screens reached through More, module routes, generated links and mobile remote IDs. What would actually break or become simpler? Keep authorization and tenant boundaries explicit.

2. **Where code belongs.** I originally expected at most three companion Svelte components per route directory. Measure what's actually there. Compare keeping them local, organizing them by feature and moving all non-framework components out of `src/routes`. Use actual importers and files that change together. Give me a placement rule I can apply to the next component. Look beyond routes at core domains, optional modules, shared UI, server code, scripts and tests. Where would a newcomer look in the wrong place?

3. **File size and responsibility.** I prefer components under about 200 lines and TypeScript files even shorter. Pick and explain a TS screening threshold. Quantify the distribution, separating generated code and tests. Prioritize files that are hard to change. For each important candidate, name the pieces you'd extract, their inputs and outputs, and what stays together. Include a large file you'd leave alone and explain why.

4. **Reading the code as a newcomer.** Follow several real workflows from entry point to outcome, including a write and a cross-module feature. Where do you have to hold too much in your head? I'd like larger functions to read like recipes. Show concrete before-and-after TypeScript from this repo. Consider descriptive English names, one-line helpers that express a domain decision, and short comments that explain surprising constraints. Show where a wrapper would make reading harder, too.

These two Swift examples illustrate the call-site readability I enjoy. Borrow the idea where it works idiomatically in TypeScript.

- [Gate policy checks](https://github.com/Evertt/gate/blob/master/README.md#checking-policies)
- [Domain commands](https://raw.githubusercontent.com/Evertt/pakdatdomein/refs/heads/master/Sources/Model/Domain/Domain%2BCommand.swift)

## What I'd like back

Start with direct answers to my questions. Rank findings by how much they would help someone understand or change the code. Cite file paths and line numbers. For major recommendations, show a concrete cost of today's design, the proposed change, its downside and the strongest reason to keep things as they are. Flag assumptions separately from facts.

End with a short, ordered plan of independently reviewable changes. Identify what can happen in parallel, which tests or guards should change, and how to verify behavior. If you consult earlier reviews afterward, call out any material disagreements and the evidence that decided them.
