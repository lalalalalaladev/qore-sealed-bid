/**
 * Live testnet runner for QoreSealedBid:
 * Broadcasts a real /qorechain.pqc.v1.MsgRegisterKEMKey for the wallet's
 * own ML-KEM-1024 key, so the auctioneer's KEM key is registered on-chain.
 *
 * Usage:
 *   QORE_MNEMONIC="word1 word2 ..." npx tsx scripts/run-register-kem.ts
 */
import {
  createClient,
  EthNativeSigner,
  deriveUnifiedAccount,
  getJson,
} from "@qorechain/sdk";
import { StargateClient } from "@cosmjs/stargate";
import { generateSealKeys } from "@qorechain/qoreseal";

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
  // The QoreX wallet is a unified eth-native account (60' path, keccak address):
  // cosmjs's standard signer derives the wrong (118'/ripemd160) address, so use
  // the SDK's EthNativeSigner, which signs eth_secp256k1 + hybrid (ML-DSA-87).
  const acc = await deriveUnifiedAccount(mnemonic);
  const address = acc.cosmos;
  const transport = await StargateClient.connect(sdk.network.endpoints.rpc);
  const chainId = await transport.getChainId();
  const auth = (await getJson(
    `https://api-testnet.qore.host/cosmos/auth/v1beta1/accounts/${address}`,
  )) as { account: { account_number: string; sequence: string } };
  const accountNumber = BigInt(auth.account.account_number);
  const sequence = BigInt(auth.account.sequence);
  const signer = new EthNativeSigner(acc, {
    rest: "https://api-testnet.qore.host",
  });
  const fee = { amount: [{ denom: "uqor", amount: "45000" }], gas: "300000" };
  console.log("Auctioneer (wallet) address:", address);
  if (address !== "qor147w6st206ypnr39ggxmduqc62pzn3mq8tzt0c6") {
    console.error(
      "Derived address does not match the expected QoreX wallet; aborting before broadcast.",
    );
    process.exit(1);
  }

  const sealKeys = generateSealKeys();
  // NOTE: buildRegisterKemKeyMessage returns RAW protobuf bytes; the registry
  // re-encodes via fromPartial, which drops raw bytes and yields an empty
  // sender ("empty address string is not allowed"). Pass the message as a
  // plain object so the registry encodes it correctly.
  const regMsg = {
    typeUrl: "/qorechain.pqc.v1.MsgRegisterKEMKey",
    value: {
      sender: address,
      algorithmId: 2,
      publicKey: sealKeys.mlkemPublicKey,
    },
  };
  console.log(
    "KEM Registry Msg:",
    regMsg.typeUrl,
    `(key ${sealKeys.mlkemPublicKey.length} bytes)`,
  );

  const res = await signer.signAndBroadcast(transport, {
    accountNumber,
    sequence,
    chainId,
    messages: [regMsg],
    fee,
    memo: "QoreSealedBid: Register KEM Key (ML-KEM-1024)",
  });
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
