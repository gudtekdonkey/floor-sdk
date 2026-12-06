# @floorlaunchpad/sdk-solana

The FLOOR Program on Solana: PDAs, account and event decoders, instruction and transaction builders, over @floorlaunchpad/sdk.

```sh
npm install @floorlaunchpad/sdk-solana
```

```ts
import { solanaInstruction, math } from "@floorlaunchpad/sdk-solana";
```

The root entry re-exports, from `@floorlaunchpad/sdk` at the same version, the namespaces for Solana and the ones both chains
share. Nothing runs at import, so a bundler keeps only what a file reads. Every other module, and every subpath import,
is in `@floorlaunchpad/sdk`; its README has the guides.

Solana namespaces: `solanaInstruction`, `solanaPda`, `solanaTx`, `solanaAlt`, `solanaFloorProgram`, `solanaFloorAccounts`, `solanaFloorInstructions`, `solanaFloorCreate`, `solanaFloorEvents`, `solanaFloorRegistry`, `solanaFloorMetadata`, `v2AgencySolana`, `v2AgencyTx`, `solanaFloorGenesis`, `solanaFloorMint`, `v2Layouts`, `v2Solana`, `v2SolanaSettle`, `v2BurnPreview`, `v2QuoteMint`, `v2Genesis`, `v2Events`, `v2Claims`, `v2RouteAlt`.

Shared namespaces: `math`, `codec`, `quote`, `handle`, `burn`, `scaledUi`, `stockRefresh`, `reprice`, `config`, `errors`, `events`, `abi`, `client`, `generated`, `indexerRead`, `indexerStream`, `v2Route`, `v2Tx`, `v2Press`, `v2ReceiptTx`, `v2Types`, `v2Circulating`, `v2Dead`, `v2OfficeRead`, `v2OfficeTrade`, `v2Agency`, `v2Devbuy`.

Node 22.18 or newer. No other dependency. Licensed under the Apache License, Version 2.0 (`LICENSE`).
