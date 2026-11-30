import { useMemo, useState } from "react";
import {
  CHAIN_ID,
  createAuctioneerIdentity,
  revealAndSettleBids,
  submitSealedBid,
  verifyAuctioneerCard,
  type RevealedBid,
  type SealedBidSubmission,
} from "./auction";

const DEFAULT_AUCTION_ID = "AUC-QORE-2026-LOT07";

export default function App() {
  const [identity, setIdentity] = useState(() => createAuctioneerIdentity());
  const verifiedRecipient = useMemo(() => verifyAuctioneerCard(identity), [identity]);

  const [auctionId, setAuctionId] = useState(DEFAULT_AUCTION_ID);
  const [bidderName, setBidderName] = useState("Validator Alpha");
  const [bidderAddress, setBidderAddress] = useState("qor1alpha8x2k9m00000000000000000000000001");
  const [amountQor, setAmountQor] = useState("145.5");
  const [nonce, setNonce] = useState("alpha-salt-707");
  const [memo, setMemo] = useState("Treasury validator slot reserve");

  const [phase, setPhase] = useState<"BIDDING" | "SETTLED" | "TAMPER_BLOCKED">("BIDDING");
  const [submissions, setSubmissions] = useState<SealedBidSubmission[]>([]);
  const [revealed, setRevealed] = useState<RevealedBid[]>([]);
  const [statusLog, setStatusLog] = useState<string>(
    "Auctioneer ML-DSA-87 RecipientCard verified. Ready to accept anonymous ML-KEM-1024 + X25519 sealed bids.",
  );

  async function handleSubmitBid() {
    const parsedAmount = Number(amountQor);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setStatusLog("Invalid bid amount. Enter a positive QOR value.");
      return;
    }
    const sub = await submitSealedBid({
      auctionId,
      bidderName,
      bidderAddress,
      amountQor: parsedAmount,
      nonce,
      memo,
      recipient: verifiedRecipient,
    });
    setSubmissions((prev) => [...prev, sub]);
    setPhase("BIDDING");
    setRevealed([]);
    setStatusLog(
      `Sealed bid ${sub.id} for ${sub.bidderName} (${sub.envelopeBytes} bytes, zeroed recipient hint).`,
    );
  }

  async function handleLoadSampleBids() {
    const presets = [
      {
        bidderName: "Validator Alpha",
        bidderAddress: "qor1alpha8x2k9m00000000000000000000000001",
        amountQor: 120.5,
        nonce: "alpha-0x9f2a",
        memo: "Validator slot batch #07",
      },
      {
        bidderName: "Quant Desk Beta",
        bidderAddress: "qor1beta4p7q2z000000000000000000000000002",
        amountQor: 188.0,
        nonce: "beta-0x4c81",
        memo: "Priority blockspace auction",
      },
      {
        bidderName: "Vault Gamma",
        bidderAddress: "qor1gamma9r3w1000000000000000000000000003",
        amountQor: 149.75,
        nonce: "gamma-0x7e11",
        memo: "Long-term treasury lock",
      },
    ];

    const created = await Promise.all(
      presets.map((p) =>
        submitSealedBid({
          auctionId,
          ...p,
          recipient: verifiedRecipient,
        }),
      ),
    );
    setSubmissions(created);
    setRevealed([]);
    setPhase("BIDDING");
    setStatusLog(
      `Loaded ${created.length} anonymous hybrid envelopes (ML-KEM-1024 + X25519, zero hints, AAD-bound).`,
    );
  }

  async function handleRevealAndSettle() {
    if (submissions.length === 0) {
      setStatusLog("Submit or load sealed bids first before revealing.");
      return;
    }
    const results = await revealAndSettleBids({
      submissions,
      auctioneerKeys: identity.sealKeys,
    });
    setRevealed(results);
    setPhase("SETTLED");
    const winner = results.find((r) => r.isWinner);
    setStatusLog(
      winner
        ? `Auction settled! Winner: ${winner.bidderName} (${winner.amountQor} QOR). All commitments & AAD verified.`
        : "Auction revealed.",
    );
  }

  async function handleSimulateTamper() {
    if (submissions.length === 0) {
      setStatusLog("Load or submit at least one sealed bid to test AAD tamper defense.");
      return;
    }
    try {
      await revealAndSettleBids({
        submissions: [submissions[0]],
        auctioneerKeys: identity.sealKeys,
        overrideAadBidder: "qor1attacker99999999999999999999999999999",
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setPhase("TAMPER_BLOCKED");
      setStatusLog(`TAMPER BLOCKED: QoreSeal AEAD rejected modified bidder AAD (${msg}).`);
    }
  }

  function handleRotateAuctioneer() {
    const next = createAuctioneerIdentity();
    setIdentity(next);
    setSubmissions([]);
    setRevealed([]);
    setPhase("BIDDING");
    setStatusLog(`Rotated Auctioneer SealKeyPair & ML-DSA-87 RecipientCard (${next.address}).`);
  }

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">
          <div className="badge-logo">SB</div>
          <div>
            <h1>QoreSealedBid</h1>
            <p className="subtitle">
              Post-Quantum Sealed-Bid Auction Studio · ML-KEM-1024 + X25519 · ML-DSA-87 RecipientCard
            </p>
          </div>
        </div>
        <div className="pill-row">
          <span className="pill pill-amber">{CHAIN_ID}</span>
          <span className="pill pill-green">HYBRID + ANONYMOUS</span>
          <button className="btn-ghost" onClick={handleRotateAuctioneer}>
            Rotate Auctioneer Keys
          </button>
        </div>
      </header>

      <section
        className={`banner ${
          phase === "SETTLED"
            ? "banner-settled"
            : phase === "TAMPER_BLOCKED"
              ? "banner-tamper"
              : "banner-bidding"
        }`}
      >
        <div>
          <strong>
            AUCTION PHASE:{" "}
            {phase === "BIDDING"
              ? "SEALED BIDDING (BLIND)"
              : phase === "SETTLED"
                ? "REVEALED & SETTLED"
                : "AAD TAMPER ATTACK BLOCKED"}
          </strong>
          <p className="banner-sub">
            Auction ID: <code>{auctionId}</code> · Envelopes: <strong>{submissions.length}</strong> ·
            Msg: <code>{identity.registerKemMsgTypeUrl}</code>
          </p>
        </div>
        <div className="banner-actions">
          <button className="btn-amber" onClick={handleLoadSampleBids}>
            Load 3 Sample Sealed Bids
          </button>
          <button className="btn-green" onClick={handleRevealAndSettle}>
            Reveal All & Settle Winner
          </button>
          <button className="btn-danger" onClick={handleSimulateTamper}>
            Simulate AAD Tamper Attack
          </button>
        </div>
      </section>

      <div className="status-strip">{statusLog}</div>

      <main className="grid">
        <section className="card">
          <h2>1. Auctioneer KEM Card (ML-DSA-87)</h2>
          <p className="muted">
            Binds the auctioneer's ML-KEM-1024 + X25519 public keys to their on-chain QoreChain
            account so bidders verify authenticity before sealing.
          </p>
          <div className="kv-box">
            <div>
              <span className="k">Auctioneer Address</span>
              <code className="v">{identity.address}</code>
            </div>
            <div>
              <span className="k">ML-KEM-1024 SHA3-256</span>
              <code className="v">{identity.card.mlkemKeySha3.slice(0, 32)}...</code>
            </div>
            <div>
              <span className="k">X25519 Public Key</span>
              <code className="v">{identity.card.x25519PublicKey.slice(0, 32)}...</code>
            </div>
            <div>
              <span className="k">KEM Registry Protobuf</span>
              <code className="v">
                {identity.registerKemMsgTypeUrl} ({identity.registerKemMsgBytesLen} B)
              </code>
            </div>
          </div>

          <h2 className="mt">2. Submit Custom Sealed Bid</h2>
          <div className="form-grid">
            <label>
              Auction ID
              <input value={auctionId} onChange={(e) => setAuctionId(e.target.value)} />
            </label>
            <label>
              Bidder Alias
              <input value={bidderName} onChange={(e) => setBidderName(e.target.value)} />
            </label>
            <label>
              Bidder QOR Address (AAD Bound)
              <input value={bidderAddress} onChange={(e) => setBidderAddress(e.target.value)} />
            </label>
            <div className="row-2">
              <label>
                Bid Amount (QOR)
                <input value={amountQor} onChange={(e) => setAmountQor(e.target.value)} />
              </label>
              <label>
                Secret Nonce
                <input value={nonce} onChange={(e) => setNonce(e.target.value)} />
              </label>
            </div>
            <label>
              Memo
              <input value={memo} onChange={(e) => setMemo(e.target.value)} />
            </label>
            <button className="btn-amber full" onClick={handleSubmitBid}>
              Seal & Submit Anonymous Bid
            </button>
          </div>
        </section>

        <section className="card">
          <h2>3. Sealed Envelopes & Reveal Ledger</h2>
          <p className="muted">
            Envelopes use <code>anonymous: true</code> (16-byte zeroed hint) and AAD{" "}
            <code>auctionId|bidderAddress</code>. Amounts remain hidden until reveal.
          </p>

          {submissions.length === 0 ? (
            <div className="empty-box">
              No sealed bids yet. Click <strong>Load 3 Sample Sealed Bids</strong> or submit a
              custom bid.
            </div>
          ) : (
            <div className="list">
              {submissions.map((sub) => (
                <div className="item" key={sub.id}>
                  <div className="item-head">
                    <strong>{sub.bidderName}</strong>
                    <span className="tag-amber">SEALED · {sub.envelopeBytes} B</span>
                  </div>
                  <div className="mono-small">
                    Commit: {sub.commitmentHex.slice(0, 28)}...
                  </div>
                  <div className="mono-small">
                    Envelope: {sub.envelopeText.slice(0, 48)}...
                  </div>
                </div>
              ))}
            </div>
          )}

          {revealed.length > 0 && (
            <div className="reveal-box">
              <h3>Settlement Leaderboard</h3>
              {revealed.map((r) => (
                <div className={`reveal-row ${r.isWinner ? "winner" : ""}`} key={r.id}>
                  <div>
                    <strong>
                      {r.isWinner ? "🏆 WINNER · " : ""}
                      {r.bidderName}
                    </strong>
                    <div className="mono-small">
                      Commit={r.commitmentValid ? "VERIFIED" : "MISMATCH"} · AAD=
                      {r.aadVerified ? "VERIFIED" : "FAIL"} · {r.memo}
                    </div>
                  </div>
                  <div className="amount">{r.amountQor.toFixed(2)} QOR</div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
