import {
  CHAIN_ID,
  createAuctioneerIdentity,
  revealAndSettleBids,
  submitSealedBid,
  verifyAuctioneerCard,
} from "../src/auction.js";

async function main() {
  console.log("=== QoreSealedBid CLI (ML-KEM-1024 + X25519 + ML-DSA-87) ===");
  console.log(`Chain ID: ${CHAIN_ID}`);

  const auctioneer = createAuctioneerIdentity();
  const recipient = verifyAuctioneerCard(auctioneer);
  console.log(`Auctioneer Address: ${auctioneer.address}`);
  console.log(`KEM Registry Msg:   ${auctioneer.registerKemMsgTypeUrl} (${auctioneer.registerKemMsgBytesLen} bytes)`);
  console.log(`ML-DSA-87 Card:     VERIFIED (ML-KEM SHA3: ${auctioneer.card.mlkemKeySha3.slice(0, 24)}...)`);

  const auctionId = "AUC-QORE-MAINNET-LOT-07";
  const bids = await Promise.all([
    submitSealedBid({
      auctionId,
      bidderName: "Validator Alpha",
      bidderAddress: "qor1alpha8x2k9m00000000000000000000000001",
      amountQor: 120.5,
      nonce: "alpha-0x9f2a",
      memo: "Batch #07 reserve",
      recipient,
    }),
    submitSealedBid({
      auctionId,
      bidderName: "Quant Desk Beta",
      bidderAddress: "qor1beta4p7q2z000000000000000000000000002",
      amountQor: 185.0,
      nonce: "beta-0x4c81",
      memo: "Priority settlement",
      recipient,
    }),
    submitSealedBid({
      auctionId,
      bidderName: "Vault Gamma",
      bidderAddress: "qor1gamma9r3w1000000000000000000000000003",
      amountQor: 149.75,
      nonce: "gamma-0x7e11",
      memo: "Long-term lock",
      recipient,
    }),
  ]);

  console.log(`\nSealed ${bids.length} anonymous hybrid envelopes (zeroed hints):`);
  for (const b of bids) {
    console.log(` - ${b.bidderName}: ${b.envelopeBytes} bytes | commit=${b.commitmentHex.slice(0, 16)}...`);
  }

  const settled = await revealAndSettleBids({
    submissions: bids,
    auctioneerKeys: auctioneer.sealKeys,
  });

  console.log("\n=== Reveal & Settlement Leaderboard ===");
  for (const r of settled) {
    console.log(
      `${r.isWinner ? "[WINNER]" : "[BID]   "} ${r.bidderName.padEnd(16)} | ${r.amountQor.toFixed(2)} QOR | Commit=${r.commitmentValid ? "OK" : "FAIL"} | AAD=${r.aadVerified ? "OK" : "FAIL"}`,
    );
  }
}

main().catch((err) => {
  console.error(err);
  throw err;
});
