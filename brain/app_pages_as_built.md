# The app's pages as built (0.0.14.134)

What StablesAgent says about the pages that changed in the page build run. Everything here is true of the app today; the app runs
on test tokens (Winiwa and xWiniwa) with no official value, and no stablecoin is issued yet.

## Choosing the node

Stables is one Android app. It runs its own built-in Minima node, or uses a node app on the same phone (Minima Core, BlackBear,
PandaBear). The choice is in Settings and updates, under Node. Each choice is its own wallet, and switching restarts the app. A node
that hears from one other node or none is shown as out of step, and the Wallet says the balance may not be the network's. From 0.0.14.133 the built-in node is Minima 1.0.49. A phone whose built-in node stayed on the side chain of 2026-11-13 is moved to the main chain by itself after the update, with its wallet and Vault key kept; what was done on the side chain since then is not on the main chain and can be done again.

## Back up the Vault key

The 24-word Vault key is the only way to recover Savings. A new install opens with a welcome that names the steps in order: the
Vault key, its check, then the first Savings from the Faucet. On the built-in node the app shows the words in a protected screen
(no screenshots, no copy); after "I wrote them down" it asks for three of the words, chosen at random by position, and the key
reads "Backed up" only when all three match. A wrong word lets you look at the words again. The words and the answers are never
logged, stored or sent. The Wallet reminder stays until the check matches. On a node app (MinimaCore, BlackBear) the node app holds
the words, so Stables can neither show nor check them: its reminder asks you to back them up there and to say when you have; it
never reads "Backed up". The key restores Savings. Money on the Stables card is held by this phone only and does not come back
with the Vault key, or with Recover a different wallet: Remove it to Savings first.

## Add and Remove (the card)

Add moves money from Savings to the card. Remove moves it back; the approvers approve it and the payout waits about 2 hours.

## Pages

- **Academy**: five topics, each a short lesson and ten questions: Security, Day to day, Your node, The Council and the guardians,
  Stables in general. Pass with 6 of 10 and every mandatory question; retake any time; the best score fills the star. Results stay
  on the phone and are never sent anywhere. My shop is coming soon.
- **Council communications**: the Council's notices, read from https://stablescouncil.org/council-notices.json (a list the founder
  publishes: date, title, text, optional link). With none published it says "No notices from the Council yet"; when the website
  cannot be reached it says so, with Try again. Nothing else in the app depends on it.
- **Exchange**: closed until the first stablecoin is minted. It offers two rows: Mint and burn xWiniwa, and Trade on The Bay (Apps).
- **Mint and burn**: xWiniwa mints and burns at par (1 Winiwa for 1 xWiniwa) while no stablecoin exists. USDw is listed as coming soon.
- **Invest**: your Winiwa and xWiniwa, and a My xWiniwa section (held, worth each in Winiwa, leverage). The Coverage fund opens with
  the first stablecoin.
- **Portfolio simulator**: counts in Winiwa. With no stablecoin issued the vault owes nothing, so a move in Winiwa does not change what
  your xWiniwa is worth in Winiwa.
- **Treasury**: what the vault holds today. No coverage ratio, because nothing is owed.
- **Council**: what the Council is and who holds each role. Voting, budget and decisions are titled sections with one line: who
  votes is the Council's first decision.
- **My shop**: a switch, Get paid (the invoice), a profile of name, category, address and hours, Sales (the payments you released),
  Share my shop (a code another phone saves) and a Coming soon row for promotions.
- **Merchants**: My merchants lists the shops you saved. A shop shares its code from My shop; paste it under Add a shop. Pay opens
  the card's Pay; Send to its address opens Send. A public directory of shops opens later.
- **Ambassadors**: the programme page and the Telegram topic to apply; Become an ambassador is coming soon.
- **On/off ramp**: Stables runs on test tokens, so get Winiwa from the Faucet. Buying Minima is done on exchanges outside Stables.
