/**
 * Live testnet runner for QoreSealedBid:
 * Broadcasts a real /qorechain.pqc.v1.MsgRegisterKEMKey for the wallet's
 * own ML-KEM-1024 key, so the auctioneer's KEM key is registered on-chain.
 *
 * Usage:
 *   QORE_MNEMONIC="word1 word2 ..." npx tsx scripts/run-register-kem.ts
 */
import { createClient, TxClient, deriveUnifiedAccount } from "@qorechain/sdk";
import { DirectSecp256k1HdWallet } from "@cosmjs/proto-signing";
import {
  buildRegisterKemKeyMessage,
  generateSealKeys,
} from "@qorechain/qoreseal";

async function main() {
  const mnemonic = process.env.QORE_MNEMONIC;
  if (!mnemonic) {
    console.error("Set QORE_MNEMONIC in your environment.");
    process.exit(1);
  }

  const sdk = createClient({
    network: "testnet",
    endpoints: {
      rpc: "https://rpc-testnet.qore.host",
      rest: "https://api-testnet.qore.host",
      evmRpc: "https://evm-testnet.qore.host",
    },
  });
  // Wallet has a registered PQC key on-chain, so its txs must be hybrid-signed
  // (secp256k1 + ML-DSA-87). The PQC keypair is derived from the same mnemonic.
  const acc = await deriveUnifiedAccount(mnemonic);
  const wallet = await DirectSecp256k1HdWallet.fromMnemonic(mnemonic, {
    prefix: "qor",
  });
  const client = await TxClient.connect({
    rpcEndpoint: sdk.network.endpoints.rpc,
    signer: wallet,
    pqcKeypair: acc.pqc,
    rest: sdk.network.endpoints.rest,
  });
  const address = client.senderAddress;
  console.log("Auctioneer (wallet) address:", address);
  if (address !== "qor147w6st206ypnr39ggxmduqc62pzn3mq8tzt0c6") {
    console.error(
      "Derived address does not match the expected QoreX wallet; aborting before broadcast.",
    );
    process.exit(1);
  }

  const sealKeys = generateSealKeys();
  const regMsg = buildRegisterKemKeyMessage({
    sender: address,
    mlkemPublicKey: sealKeys.mlkemPublicKey,
  });
  console.log(
    "KEM Registry Msg:",
    regMsg.typeUrl,
    `(${regMsg.value.length} bytes)`,
  );

  const res = await client.signAndBroadcast(
    [regMsg],
    "auto",
    "QoreSealedBid: Register KEM Key (ML-KEM-1024)",
  );
  console.log(
    "MsgRegisterKEMKey txHash:",
    res.transactionHash,
    "code:",
    res.code,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
