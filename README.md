# ShieldLab

**See what BNB Chain already knows about you, then step behind the shield.**

ShieldLab is a small, self-contained web app for the step people skip when they start using a privacy payment system: understanding what they are exposed to today, and what a shielded transfer does and does not fix.

Live app: https://misterram143s.github.io/shieldlab/
Demo video (61s, narrated): https://misterram143s.github.io/shieldlab/video/demo.mp4

Built for the **BNB Chain Privacy Hackathon**, AnomaPay track ("Onchain Privacy Made Easy").

---

## What it does

**1. Exposure scan.** Paste any BNB Chain address and ShieldLab reads it live from a public BSC node: BNB balance, transaction count, and balances for five canonical BEP-20 tokens (USDT, USDC, BUSD, WBNB, CAKE). It then says, in plain words, what a stranger can already derive from that address. This is the view anyone gets from a block explorer, shown before the user decides to keep adding to it.

**2. A real AnomaPay pay address.** An AnomaPay identity is four key pairs; the shareable half is a pay address, a 184-character Base64URL string that encodes the four public keys. ShieldLab creates a keyring in the browser with the official `@anomaorg/anoma-app-sdk`:

- *With a passkey*: a WebAuthn credential with the PRF extension seeds the keyring, so the private material is bound to a device biometric and never touches a server.
- *Without a passkey*: an in-memory keyring for browsers that do not expose PRF, clearly labelled as ephemeral.

It also validates and decodes any pay address a user pastes, so a sender can check an address before money moves.

**3. What a shielded payment hides.** A three-step walkthrough (deposit, private transfer, withdraw) that puts the public view and the private view side by side for each step, then names where the flow still leaks: deposit funding, amount matching, timing, and withdrawal destination. Nothing moves: this section is a simulation and says so.

**4. Pre-flight check.** Seven checks a user should pass before a real deposit, with a copyable "privacy card" summarising what they ticked.

---

## What is real, and what is not

Being precise about this matters more in a privacy tool than in most software.

| Part | Status |
| --- | --- |
| Balances, token contracts, block number | **Real.** Live `eth_getBalance`, `eth_call` (BEP-20 `balanceOf`) and `eth_blockNumber` against public BSC RPC endpoints, with failover. |
| Pay address creation and validation | **Real.** Produced by `@anomaorg/anoma-app-sdk` (WASM crypto) in the browser. |
| Deposit / transfer / withdraw walkthrough | **Simulated.** It teaches the flow; it moves no funds. |
| Connection to the AnomaPay backend, indexer and Envio endpoints | **Not implemented.** Those require credentials issued by the AnomaPay team, and a real deposit needs funded assets. ShieldLab deliberately does not fake them. |

ShieldLab never asks for a private key, never connects a wallet, and holds no funds. Deposits and transfers happen in the official AnomaPay app at https://anomapay.app.

---

## How it uses the BNB stack

- **BNB Smart Chain** for every read: chain id 56, public RPC, canonical BEP-20 contracts.
- **AnomaPay on BNB Smart Chain** is the product the app onboards people into; BSC is one of AnomaPay's live networks.
- The exposure model is BSC-specific: BNB for gas, the five tokens that dominate BSC payments, and the deposit-then-withdraw pattern that leaks on any transparent EVM chain.

---

## Run it

```bash
cd app
npm install
npm run dev      # local dev server
npm run build    # writes app/dist
```

The repository root holds the built site (`index.html` + `assets/`), which is what GitHub Pages serves. Rebuild and copy:

```bash
cd app && npm run build && cp -r dist/. ../
```

No environment variables, no keys, no backend.

---

## How it works

- `app/src/main.js` - all logic: RPC failover client, BEP-20 balance reads, pay address creation and validation via the AnomaPay SDK, the walkthrough data, the checklist.
- `app/src/style.css` - the entire visual design, no framework.
- `app/index.html` - the four sections plus an honesty panel that repeats the table above inside the product, not just in this README.
- `vite` builds to a static bundle; the AnomaPay SDK's WASM crypto layer is emitted as an asset and loaded by the browser.

The RPC client tries three public endpoints in order (`bsc-dataseed.binance.org`, `bsc-rpc.publicnode.com`, `binance.llamarpc.com`) and surfaces the real error rather than a spinner if all three fail.

---

## Privacy of the tool itself

No accounts, no analytics, no cookies, no fonts or scripts from third parties. The only network requests are the BSC RPC reads you trigger by pressing Scan. The keyring and pay address stay in the tab; the in-memory option keeps nothing at all after the tab closes.

---

## Limitations and next steps

- The walkthrough is static content; a next version would animate it against a local AnomaPay test deployment.
- The exposure scan reads current balances, not history. A full history view needs an indexer; BscScan's API is the honest way to do that and is not wired in.
- The passkey path depends on the browser exposing the WebAuthn PRF extension; Safari and Chrome on current desktop builds do, many embedded browsers do not.
- Adding a real "deposit intent" handoff (a deep link into anomapay.app with the pay address prefilled) is the obvious next feature.

---

## Provenance

ShieldLab was built by an AI agent working under the entrant's direction: the agent wrote the code, the entrant set the goal, the constraints (no funds, no backend credentials, no faked functionality) and reviewed the result. This is stated here and in the app itself.

## Licence

MIT. See `LICENSE`.
