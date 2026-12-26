import {
  createUserKeyring,
  createUserKeyringFromPasskey,
  extractUserPublicKeys,
  encodePayAddress,
  decodePayAddress,
  isValidPayAddress,
} from "@anomaorg/anoma-app-sdk";

const $ = (id) => document.getElementById(id);

/* ---------------------------------------------------------------- BNB Chain */

const RPCS = [
  "https://bsc-dataseed.binance.org",
  "https://bsc-rpc.publicnode.com",
  "https://binance.llamarpc.com",
];

async function rpc(method, params = []) {
  let lastErr;
  for (const url of RPCS) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = await res.json();
      if (body.error) throw new Error(body.error.message || "rpc error");
      return body.result;
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error("all RPC endpoints failed");
}

// BEP-20 tokens worth showing on BNB Chain. Addresses are the canonical contracts.
const TOKENS = [
  { symbol: "USDT", address: "0x55d398326f99059fF775485246999027B3197955", decimals: 18 },
  { symbol: "USDC", address: "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d", decimals: 18 },
  { symbol: "BUSD", address: "0xe9e7CEA3DedcA5984780Bafc599bD69ADd087D56", decimals: 18 },
  { symbol: "WBNB", address: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", decimals: 18 },
  { symbol: "CAKE", address: "0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82", decimals: 18 },
];

const pad = (hex) => hex.replace(/^0x/, "").padStart(64, "0");

async function tokenBalance(token, holder) {
  const data = "0x70a08231" + pad(holder);
  const hex = await rpc("eth_call", [{ to: token.address, data }, "latest"]);
  if (!hex || hex === "0x") return 0n;
  return BigInt(hex);
}

function fmt(raw, decimals, maxFrac = 4) {
  const base = 10n ** BigInt(decimals);
  const whole = raw / base;
  const frac = raw % base;
  if (frac === 0n) return whole.toString();
  const fracStr = frac.toString().padStart(decimals, "0").slice(0, maxFrac).replace(/0+$/, "");
  return fracStr ? `${whole}.${fracStr}` : whole.toString();
}

function fmtBnb(wei) {
  const s = fmt(wei, 18, 4);
  return Number(s).toLocaleString(undefined, { maximumFractionDigits: 4 });
}

const isAddress = (a) => /^0x[0-9a-fA-F]{40}$/.test(a || "");

// A long-lived, heavily used BNB Chain address so the demo always has data.
const DEMO_ADDRESS = "0x8894E0a0c962CB723c1976a4421c95949bE2D4E3";

async function scan(address) {
  const status = $("scanStatus");
  const out = $("scanOut");
  if (!isAddress(address)) {
    status.textContent = "That is not a 20-byte BNB Chain address (0x + 40 hex characters).";
    out.hidden = true;
    return;
  }
  status.textContent = "reading BNB Chain...";
  $("scanBtn").disabled = true;
  try {
    const [balanceHex, nonceHex, blockHex] = await Promise.all([
      rpc("eth_getBalance", [address, "latest"]),
      rpc("eth_getTransactionCount", [address, "latest"]),
      rpc("eth_blockNumber", []),
    ]);
    const balances = await Promise.all(
      TOKENS.map(async (t) => {
        try {
          return { ...t, raw: await tokenBalance(t, address) };
        } catch {
          return { ...t, raw: null };
        }
      })
    );

    $("sBnb").textContent = fmtBnb(BigInt(balanceHex));
    $("sNonce").textContent = Number(BigInt(nonceHex)).toLocaleString();
    $("sBlock").textContent = Number(BigInt(blockHex)).toLocaleString();

    const rows = balances.map((b) => {
      const value = b.raw === null ? "unavailable" : fmt(b.raw, b.decimals);
      return `<tr><td><b>${b.symbol}</b></td><td><code>${b.address.slice(0, 10)}...${b.address.slice(-6)}</code></td><td class="r">${value}</td></tr>`;
    });
    $("tokBody").innerHTML = rows.join("");

    const held = balances.filter((b) => b.raw !== null && b.raw > 0n);
    const hasBnb = BigInt(balanceHex) > 0n;
    const facts = [];
    if (hasBnb) facts.push("BNB balance");
    held.forEach((b) => facts.push(`${b.symbol} balance`));
    const n = Number(BigInt(nonceHex));
    const verdict = $("verdict");
    if (facts.length === 0 && n === 0) {
      verdict.innerHTML =
        "This address looks unused: no BNB, none of the five tokens we check, and no outgoing transactions. An unused address exposes nothing yet - and it is the right time to start shielded.";
    } else {
      verdict.innerHTML =
        `A stranger can already see <b>${facts.length ? facts.join(", ") : "the BNB balance"}</b> and <b>${n.toLocaleString()} outgoing transactions</b> from this address. ` +
        "Every one of those payments has a public sender, receiver, amount and timestamp. That history is what a shielded pool stops adding to.";
    }
    out.hidden = false;
    status.textContent = `read at block ${Number(BigInt(blockHex)).toLocaleString()}`;
  } catch (e) {
    status.textContent = `BNB Chain read failed: ${e.message}`;
    out.hidden = true;
  } finally {
    $("scanBtn").disabled = false;
  }
}

/* ------------------------------------------------------------- pay address */

let keyring = null;

function showPay(key, mode) {
  const address = encodePayAddress(extractUserPublicKeys(key));
  $("payAddr").textContent = address;
  const keys = decodePayAddress(address);
  $("payKeys").textContent = Object.entries(keys)
    .map(([k, v]) => `${k}: ${typeof v === "string" ? v : JSON.stringify(v)}`)
    .join("\n");
  $("payMode").textContent = mode;
  $("payOut").hidden = false;
  keyring = key;
}

async function makeWithPasskey() {
  const mode = $("payMode");
  mode.textContent = "asking the browser for a passkey...";
  try {
    if (!window.PublicKeyCredential || !navigator.credentials) {
      throw new Error("this browser has no WebAuthn support");
    }
    const credential = await navigator.credentials.create({
      publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        rp: { name: "ShieldLab" },
        user: {
          id: crypto.getRandomValues(new Uint8Array(16)),
          name: "shieldlab-user",
          displayName: "ShieldLab user",
        },
        pubKeyCredParams: [
          { alg: -7, type: "public-key" },
          { alg: -257, type: "public-key" },
        ],
        authenticatorSelection: { userVerification: "required" },
        timeout: 60000,
        extensions: { prf: { eval: { first: new TextEncoder().encode("anoma-pay:keyring-seed") } } },
      },
    });
    if (!credential) throw new Error("no credential returned");
    const key = await createUserKeyringFromPasskey(credential);
    showPay(key, "created from a device passkey - the key never leaves this browser");
  } catch (e) {
    mode.textContent = `passkey unavailable here (${e.message}). Use the in-memory option, or open this page in a browser with passkeys.`;
  }
}

function makeInMemory() {
  const key = createUserKeyring();
  showPay(key, "in-memory keyring - copy the pay address now, it is gone when this tab closes");
}

function validatePay() {
  const raw = $("checkAddr").value.trim();
  const out = $("checkOut");
  if (!raw) {
    out.textContent = "Paste a pay address first.";
    return;
  }
  if (!isValidPayAddress(raw)) {
    out.innerHTML = `<span style="color:var(--red)">Not a valid AnomaPay pay address.</span> A valid one is Base64URL and ${"184"} characters long, with four decodable public keys.`;
    return;
  }
  const keys = decodePayAddress(raw);
  out.innerHTML = `<span style="color:var(--green)">Valid pay address.</span> Decoded ${Object.keys(keys).length} public keys: ${Object.keys(keys).join(", ")}. Sending to it reveals nothing about the receiver's balance.`;
}

/* ------------------------------------------------------------- simulation */

const FLOW = [
  {
    label: "Deposit",
    pub: [
      "Sender address, AnomaPay adapter contract, token contract",
      "Amount: 250 USDT",
      "Timestamp and block number",
      "Deposit event linking that wallet to the shielded pool",
    ],
    priv: [
      "Which shielded note the deposit became",
      "The nullifier key that will later spend it",
      "Nothing yet about the receiver",
    ],
    leak: "The deposit still ties your public wallet to the pool. Fund that wallet from an exchange and the exchange knows the wallet, so the first link in the chain is public. Shield from an address that is not already tied to your identity.",
  },
  {
    label: "Private transfer",
    pub: [
      "A shielded transfer happened somewhere in the pool",
      "Gas paid by the AnomaPay infrastructure, not by you",
      "No sender, no receiver, no amount",
    ],
    priv: [
      "Sender and receiver pay addresses",
      "Amount: 250 USDT, minus the fee you chose",
      "The new note that belongs to the receiver",
      "Your change note",
    ],
    leak: "The pool publishes a global total, so anyone can see the shielded pool grew or shrank. What they cannot see is which note moved to whom. Timing still correlates: a transfer submitted seconds after a unique deposit is a weak signal, which is why a busy pool is better than a quiet one.",
  },
  {
    label: "Withdraw",
    pub: [
      "Withdrawal to a fresh BNB Chain address",
      "Amount: 249.6 USDT",
      "Timestamp and block number",
    ],
    priv: [
      "Which shielded note was burned",
      "That the receiving address belongs to you",
    ],
    leak: "Withdrawing the exact amount you deposited, minutes later, into an address that then pays your rent, re-links everything. Withdraw a different amount, at a different time, to an address that has no other history with you.",
  },
];

function renderStep(i) {
  document.querySelectorAll(".stepbtn").forEach((b) => b.classList.toggle("on", Number(b.dataset.step) === i));
  const step = FLOW[i];
  $("pubView").innerHTML = step.pub.map((t) => `<li class="leak-fact">${t}</li>`).join("");
  $("privView").innerHTML = step.priv.map((t) => `<li class="hidden-fact">${t}</li>`).join("");
  $("leakNote").innerHTML = `<b>Where it still leaks:</b> ${step.leak}`;
}

/* -------------------------------------------------------------- checklist */

const CHECKS = [
  ["Fund from a clean wallet", "Move the tokens to a fresh address that no exchange, employer or ENS name has ever seen. The deposit is public forever."],
  ["Shield more than you withdraw", "Withdraw a different amount than you deposited. Identical amounts are the easiest link to make."],
  ["Wait, then withdraw", "Let time pass between deposit and withdrawal. Same-block or same-minute pairs are obvious."],
  ["Withdraw to a fresh address", "Do not withdraw to the wallet you deposited from, and do not send the withdrawal straight to a bill."],
  ["Keep your pay address separate", "Your pay address is public by design. Your spending wallet does not need to be."],
  ["Check the fee before you send", "AnomaPay lets you pay gas in the token you are sending. Read the fee line before you confirm."],
  ["Use the official app", "anomapay.app is the only place to deposit, transfer and withdraw. ShieldLab never asks for a key."],
];

function renderChecks() {
  $("checks").innerHTML = CHECKS.map(
    ([title, body], i) => `<li><input type="checkbox" id="chk${i}" data-i="${i}" /><label for="chk${i}"><b>${title}.</b> ${body}</label></li>`
  ).join("");
  $("checks").addEventListener("change", updateCard);
  updateCard();
}

function updateCard() {
  const done = CHECKS.map((_, i) => $(`chk${i}`).checked);
  const count = done.filter(Boolean).length;
  const lines = [
    "ShieldLab privacy card",
    `BNB Chain / AnomaPay - ${count} of ${CHECKS.length} checks passed`,
    "",
    ...CHECKS.map(([t], i) => `${done[i] ? "[x]" : "[ ]"} ${t}`),
    "",
    "Shielded transfers hide sender, receiver and amount inside the pool.",
    "Deposits, withdrawals, timing and amounts at the edges are still public.",
  ];
  $("cardOut").textContent = lines.join("\n");
}

/* ----------------------------------------------------------------- wiring */

$("scanBtn").addEventListener("click", () => scan($("addr").value.trim()));
$("addr").addEventListener("keydown", (e) => {
  if (e.key === "Enter") scan($("addr").value.trim());
});
$("demoAddr").addEventListener("click", () => {
  $("addr").value = DEMO_ADDRESS;
  scan(DEMO_ADDRESS);
});
$("mkPasskey").addEventListener("click", makeWithPasskey);
$("mkRandom").addEventListener("click", makeInMemory);
$("copyPay").addEventListener("click", async () => {
  await navigator.clipboard.writeText($("payAddr").textContent);
  $("payMode").textContent = "copied";
});
$("checkBtn").addEventListener("click", validatePay);
document.querySelectorAll(".stepbtn").forEach((b) =>
  b.addEventListener("click", () => renderStep(Number(b.dataset.step)))
);
$("copyCard").addEventListener("click", async () => {
  await navigator.clipboard.writeText($("cardOut").textContent);
  $("cardStatus").textContent = "copied";
});

renderStep(0);
renderChecks();
