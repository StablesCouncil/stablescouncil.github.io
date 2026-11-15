# Stables - Documentation

Stables is an experimental, protocol-focused research project built on Winiwa.
The project explores minting, burning, oracle, and collateralization mechanisms
for a non-custodial, censorship-resistant monetary system.

## What changed in this version (test v0.0.14.104)

One Android app: it uses its built-in node, or a node app on the same phone. The changelog lists each step since v0.0.14.046.

- Stables works with any node app on your phone (Minima Core, BlackBear, PandaBear) or its built-in node, names the one in use, and never switches by itself.
- When your node hears from only one other node, or none, the app says so: the balance may not be the network's, and Send asks you to be sure.
- StablesAgent answers inside the app, and after every answer you can go back to the menu.
- No outside website can reach the app's phone functions or its node, and your 24 words open only in a protected screen.
- The Wallet and the alerts show only what you did; the card's own upkeep appears on Activity when you ask for it.
- Card money uses the card's new vault: if the approvers never decide a withdrawal, five guardians can pay it themselves.
- Stables asks Minima Core much less, and no screen keeps animating, so the phone stays cool.
- The built-in node catches up with one download, without running out of memory.
- In an amount, a comma or a dot is always the decimal mark.
- Private messages: the Chat page opens Parlons! today; messages inside Stables are coming.
- The Stables card is an experiment awaiting an independent security review, and the app says so.

## Status

Stables is in an early public testing phase. Test assets may have no market value, unfinished
features remain clearly unavailable, and this build must not be treated as production banking
software.

All materials published here are non-binding and informational only.

## Purpose of this repository

This repository serves as a public documentation reference for Stables.

It is intended to:
- provide transparency on the project's direction and methodology,
- preserve a Stables reference for published materials,
- support future review and discussion.

This repository is **not** a product release, launch announcement,
or investment offering.

## Documents

Public-facing, non-binding documents will be published progressively
under the `docs/public/` directory.

## Important notice

Nothing in this repository constitutes:
- a guarantee,
- a promise of outcome,
- an offer of investment,
- or a commitment to deploy or continue the project.
