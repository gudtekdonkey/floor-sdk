

export { PROGRAM_IDS } from "../generated/interface.gen.js";

export const CHAIN_ROWS = [
  {
    "name": "solana",
    "label": "Solana",
    "family": "solana",
    "v2DayOne": true,
    "cluster": "mainnet-beta",
    "native": "SOL",
    "nativeName": "Solana",
    "rpcEnv": "FLOOR_RPC_SOLANA",
    "soak": {
      "cluster": "devnet",
      "rpcEnv": "FLOOR_RPC_SOLANA_DEVNET"
    },
    "explorer": {
      "name": "Solscan",
      "url": "https://solscan.io",
      "address": "/account/",
      "tx": "/tx/",
      "soak": {
        "url": "https://solscan.io",
        "query": "?cluster=devnet"
      }
    },
    "quotes": [
      {
        "symbol": "SOL",
        "name": "Solana",
        "address": "So11111111111111111111111111111111111111112",
        "decimals": 9,
        "kind": "native",
        "tokenProgram": "spl"
      },
      {
        "symbol": "USDC",
        "name": "USD Coin",
        "address": "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
        "decimals": 6,
        "kind": "stable",
        "tokenProgram": "spl"
      },
      {
        "symbol": "USDT",
        "name": "Tether USD",
        "address": "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
        "decimals": 6,
        "kind": "stable",
        "tokenProgram": "spl"
      },
      {
        "symbol": "USD1",
        "name": "World Liberty USD",
        "address": "USD1ttGY1N17NEEHLmELoaybftRBUSErhqYiQzvEmuB",
        "decimals": 6,
        "kind": "stable",
        "tokenProgram": "spl"
      },
      {
        "symbol": "PYUSD",
        "name": "PayPal USD",
        "address": "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo",
        "decimals": 6,
        "kind": "stable",
        "tokenProgram": "token-2022"
      },
      {
        "symbol": "USDG",
        "name": "Global Dollar",
        "address": "2u1tszSeqZ3qBWF3uNGPFc8TzMk2tdiwknnRMWGWjGWH",
        "decimals": 6,
        "kind": "stable",
        "tokenProgram": "token-2022"
      },
      {
        "symbol": "NEET",
        "name": "NEET",
        "address": "Ce2gx9KGXJ6C9Mp5b5x1sn9Mg87JwEbrQby4Zqo3pump",
        "decimals": 6,
        "kind": "meme",
        "tokenProgram": "spl"
      },
      {
        "symbol": "GIGA",
        "name": "GIGA",
        "address": "63LfDmNb3MQ8mw9MtZ2To9bEA2M71kZUUGq5tiJxcqj9",
        "decimals": 5,
        "kind": "meme",
        "tokenProgram": "spl"
      },
      {
        "symbol": "WIF",
        "name": "dogwifhat",
        "address": "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm",
        "decimals": 6,
        "kind": "meme",
        "tokenProgram": "spl"
      },
      {
        "symbol": "BONK",
        "name": "Bonk",
        "address": "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
        "decimals": 5,
        "kind": "meme",
        "tokenProgram": "spl"
      },
      {
        "symbol": "FARTCOIN",
        "name": "Fartcoin",
        "address": "9BB6NFEcjBCtnNLFko2FqVQBq8HHM13kCyYcdQbgpump",
        "decimals": 6,
        "kind": "meme",
        "tokenProgram": "spl"
      },
      {
        "symbol": "cbBTC",
        "name": "Coinbase Wrapped BTC",
        "address": "cbbtcf3aa214zXHbiAZQwf4122FBYbraNdFqgw4iMij",
        "decimals": 8,
        "kind": "crypto",
        "tokenProgram": "spl"
      },
      {
        "symbol": "WBTC",
        "name": "Wrapped BTC (Wormhole)",
        "address": "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh",
        "decimals": 8,
        "kind": "crypto",
        "tokenProgram": "spl"
      },
      {
        "symbol": "WETH",
        "name": "Wrapped Ether (Wormhole)",
        "address": "7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs",
        "decimals": 8,
        "kind": "crypto",
        "tokenProgram": "spl"
      },
      {
        "symbol": "AAPLx",
        "name": "Apple xStock",
        "address": "XsbEhLAtcf6HdfpFZ5xEMdqW8nfAvcsP5bdudRLJzJp",
        "decimals": 8,
        "kind": "stock",
        "tokenProgram": "token-2022"
      },
      {
        "symbol": "AMZNx",
        "name": "Amazon.com xStock",
        "address": "Xs3eBt7uRfJX8QUs4suhyU8p2M6DoUDrJyWBa8LLZsg",
        "decimals": 8,
        "kind": "stock",
        "tokenProgram": "token-2022"
      },
      {
        "symbol": "AVGOx",
        "name": "Broadcom xStock",
        "address": "XsgSaSvNSqLTtFuyWPBhK9196Xb9Bbdyjj4fH3cPJGo",
        "decimals": 8,
        "kind": "stock",
        "tokenProgram": "token-2022"
      },
      {
        "symbol": "BRK.Bx",
        "name": "Berkshire Hathaway xStock",
        "address": "Xs6B6zawENwAbWVi7w92rjazLuAr5Az59qgWKcNb45x",
        "decimals": 8,
        "kind": "stock",
        "tokenProgram": "token-2022"
      },
      {
        "symbol": "COINx",
        "name": "Coinbase xStock",
        "address": "Xs7ZdzSHLU9ftNJsii5fCeJhoRWSC32SQGzGQtePxNu",
        "decimals": 8,
        "kind": "stock",
        "tokenProgram": "token-2022"
      },
      {
        "symbol": "CRCLx",
        "name": "Circle xStock",
        "address": "XsueG8BtpquVJX9LVLLEGuViXUungE6WmK5YZ3p3bd1",
        "decimals": 8,
        "kind": "stock",
        "tokenProgram": "token-2022"
      },
      {
        "symbol": "DFDVx",
        "name": "DFDV xStock",
        "address": "Xs2yquAgsHByNzx68WJC55WHjHBvG9JsMB7CWjTLyPy",
        "decimals": 8,
        "kind": "stock",
        "tokenProgram": "token-2022"
      },
      {
        "symbol": "GLDx",
        "name": "Gold xStock",
        "address": "Xsv9hRk1z5ystj9MhnA7Lq4vjSsLwzL2nxrwmwtD3re",
        "decimals": 8,
        "kind": "stock",
        "tokenProgram": "token-2022"
      },
      {
        "symbol": "GMEx",
        "name": "Gamestop xStock",
        "address": "Xsf9mBktVB9BSU5kf4nHxPq5hCBJ2j2ui3ecFGxPRGc",
        "decimals": 8,
        "kind": "stock",
        "tokenProgram": "token-2022"
      },
      {
        "symbol": "GOOGLx",
        "name": "Alphabet xStock",
        "address": "XsCPL9dNWBMvFtTmwcCA5v3xWPSMEBCszbQdiLLq6aN",
        "decimals": 8,
        "kind": "stock",
        "tokenProgram": "token-2022"
      },
      {
        "symbol": "HOODx",
        "name": "Robinhood xStock",
        "address": "XsvNBAYkrDRNhA7wPHQfX3ZUXZyZLdnCQDfHZ56bzpg",
        "decimals": 8,
        "kind": "stock",
        "tokenProgram": "token-2022"
      },
      {
        "symbol": "INTCx",
        "name": "Intel xStock",
        "address": "XshPgPdXFRWB8tP1j82rebb2Q9rPgGX37RuqzohmArM",
        "decimals": 8,
        "kind": "stock",
        "tokenProgram": "token-2022"
      },
      {
        "symbol": "KOx",
        "name": "Coca-Cola xStock",
        "address": "XsaBXg8dU5cPM6ehmVctMkVqoiRG2ZjMo1cyBJ3AykQ",
        "decimals": 8,
        "kind": "stock",
        "tokenProgram": "token-2022"
      },
      {
        "symbol": "MCDx",
        "name": "McDonald's xStock",
        "address": "XsqE9cRRpzxcGKDXj1BJ7Xmg4GRhZoyY1KpmGSxAWT2",
        "decimals": 8,
        "kind": "stock",
        "tokenProgram": "token-2022"
      },
      {
        "symbol": "METAx",
        "name": "Meta xStock",
        "address": "Xsa62P5mvPszXL1krVUnU5ar38bBSVcWAB6fmPCo5Zu",
        "decimals": 8,
        "kind": "stock",
        "tokenProgram": "token-2022"
      },
      {
        "symbol": "MSFTx",
        "name": "Microsoft xStock",
        "address": "XspzcW1PRtgf6Wj92HCiZdjzKCyFekVD8P5Ueh3dRMX",
        "decimals": 8,
        "kind": "stock",
        "tokenProgram": "token-2022"
      },
      {
        "symbol": "MSTRx",
        "name": "MicroStrategy xStock",
        "address": "XsP7xzNPvEHS1m6qfanPUGjNmdnmsLKEoNAnHjdxxyZ",
        "decimals": 8,
        "kind": "stock",
        "tokenProgram": "token-2022"
      },
      {
        "symbol": "NVDAx",
        "name": "NVIDIA xStock",
        "address": "Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh",
        "decimals": 8,
        "kind": "stock",
        "tokenProgram": "token-2022"
      },
      {
        "symbol": "PEPx",
        "name": "PepsiCo xStock",
        "address": "Xsv99frTRUeornyvCfvhnDesQDWuvns1M852Pez91vF",
        "decimals": 8,
        "kind": "stock",
        "tokenProgram": "token-2022"
      },
      {
        "symbol": "PLTRx",
        "name": "Palantir xStock",
        "address": "XsoBhf2ufR8fTyNSjqfU71DYGaE6Z3SUGAidpzriAA4",
        "decimals": 8,
        "kind": "stock",
        "tokenProgram": "token-2022"
      },
      {
        "symbol": "QQQx",
        "name": "Nasdaq xStock",
        "address": "Xs8S1uUs1zvS2p7iwtsG3b6fkhpvmwz4GYU3gWAmWHZ",
        "decimals": 8,
        "kind": "stock",
        "tokenProgram": "token-2022"
      },
      {
        "symbol": "SLVx",
        "name": "iShares Silver Trust xStock",
        "address": "XsxAd6okt8y1RRK6gNg7iJaqiWNiq5Md5EDf3ZrF2dm",
        "decimals": 8,
        "kind": "stock",
        "tokenProgram": "token-2022"
      },
      {
        "symbol": "SPCXx",
        "name": "SpaceX xStock",
        "address": "Xs3oZwbHvqis4NYcf4YKWmEia2eC84wSiVrcYcTqpH8",
        "decimals": 8,
        "kind": "stock",
        "tokenProgram": "token-2022"
      },
      {
        "symbol": "SPYx",
        "name": "SP500 xStock",
        "address": "XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W",
        "decimals": 8,
        "kind": "stock",
        "tokenProgram": "token-2022"
      },
      {
        "symbol": "STRCx",
        "name": "Strategy PP Variable xStock",
        "address": "Xs78JED6PFZxWc2wCEPspZW9kL3Se5J7L5TChKgsidH",
        "decimals": 8,
        "kind": "stock",
        "tokenProgram": "token-2022"
      },
      {
        "symbol": "TQQQx",
        "name": "TQQQ xStock",
        "address": "XsjQP3iMAaQ3kQScQKthQpx9ALRbjKAjQtHg6TFomoc",
        "decimals": 8,
        "kind": "stock",
        "tokenProgram": "token-2022"
      },
      {
        "symbol": "TSLAx",
        "name": "Tesla xStock",
        "address": "XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB",
        "decimals": 8,
        "kind": "stock",
        "tokenProgram": "token-2022"
      },
      {
        "symbol": "WMTx",
        "name": "Walmart xStock",
        "address": "Xs151QeqTCiuKtinzfRATnUESM2xTU6V9Wy8Vy538ci",
        "decimals": 8,
        "kind": "stock",
        "tokenProgram": "token-2022"
      }
    ]
  },
  {
    "name": "ethereum",
    "label": "Ethereum",
    "family": "evm",
    "v2DayOne": true,
    "chainId": 1,
    "native": "ETH",
    "nativeName": "Ether",
    "floorAmmAddress": null,
    "rpcEnv": "FLOOR_RPC_ETHEREUM",
    "soak": {
      "name": "sepolia",
      "chainId": 11155111,
      "rpcEnv": "FLOOR_RPC_SEPOLIA"
    },
    "explorer": {
      "name": "Etherscan",
      "url": "https://etherscan.io",
      "soak": {
        "url": "https://sepolia.etherscan.io"
      },
      "alt": [
        {
          "name": "Blockscout",
          "url": "https://eth.blockscout.com"
        }
      ]
    },
    "quotes": [
      {
        "symbol": "ETH",
        "name": "Ether",
        "address": "0x0000000000000000000000000000000000000000",
        "decimals": 18,
        "kind": "native"
      },
      {
        "symbol": "USDC",
        "name": "USD Coin",
        "address": "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
        "decimals": 6,
        "kind": "stable"
      },
      {
        "symbol": "USDT",
        "name": "Tether USD",
        "address": "0xdAC17F958D2ee523a2206206994597C13D831ec7",
        "decimals": 6,
        "kind": "stable"
      },
      {
        "symbol": "USDS",
        "name": "USDS",
        "address": "0xdC035D45d973E3EC169d2276DDab16f1e407384F",
        "decimals": 18,
        "kind": "stable"
      },
      {
        "symbol": "DAI",
        "name": "Dai",
        "address": "0x6B175474E89094C44Da98b954EedeAC495271d0F",
        "decimals": 18,
        "kind": "stable"
      },
      {
        "symbol": "PYUSD",
        "name": "PayPal USD",
        "address": "0x6c3ea9036406852006290770BEdFcAbA0e23A0e8",
        "decimals": 6,
        "kind": "stable"
      },
      {
        "symbol": "USD1",
        "name": "World Liberty USD",
        "address": "0x8d0D000Ee44948FC98c9B98A4FA4921476f08B0d",
        "decimals": 18,
        "kind": "stable"
      },
      {
        "symbol": "RLUSD",
        "name": "Ripple USD",
        "address": "0x8292Bb45bf1Ee4d140127049757C2E0fF06317eD",
        "decimals": 18,
        "kind": "stable"
      },
      {
        "symbol": "USDG",
        "name": "Global Dollar",
        "address": "0xe343167631d89B6Ffc58B88d6b7fB0228795491D",
        "decimals": 6,
        "kind": "stable"
      },
      {
        "symbol": "PEPE",
        "name": "Pepe",
        "address": "0x6982508145454Ce325dDbE47a25d4ec3d2311933",
        "decimals": 18,
        "kind": "meme",
        "deferred": true
      },
      {
        "symbol": "SHIB",
        "name": "SHIBA INU",
        "address": "0x95aD61b0a150d79219dCF64E1E6Cc01f0B64C4cE",
        "decimals": 18,
        "kind": "meme",
        "deferred": true
      },
      {
        "symbol": "WBTC",
        "name": "Wrapped BTC",
        "address": "0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599",
        "decimals": 8,
        "kind": "crypto"
      },
      {
        "symbol": "CRCLon",
        "name": "Circle Internet Group (Ondo Tokenized)",
        "address": "0x3632dea96a953c11dac2f00b4a05a32cd1063fae",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "MSTRon",
        "name": "MicroStrategy (Ondo Tokenized)",
        "address": "0xcabd955322dfbf94c084929ac5e9eca3feb5556f",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "MUon",
        "name": "Micron Technology (Ondo Tokenized)",
        "address": "0x050362ab1072cb2ce74d74770e22a3203ad04ee5",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "NVDAon",
        "name": "NVIDIA (Ondo Tokenized)",
        "address": "0x2d1f7226bd1f780af6b9a49dcc0ae00e8df4bdee",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "INTCon",
        "name": "Intel (Ondo Tokenized)",
        "address": "0xfda09936dbd717368de0835ba441d9e62069d36f",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "MRVLon",
        "name": "Marvell Technology (Ondo Tokenized)",
        "address": "0xf404e5f887dbd5508e16a1198fcdd5de1a4296b8",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "TSLAon",
        "name": "Tesla (Ondo Tokenized)",
        "address": "0xf6b1117ec07684d3958cad8beb1b302bfd21103f",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "GOOGLon",
        "name": "Alphabet Class A (Ondo Tokenized)",
        "address": "0xba47214edd2bb43099611b208f75e4b42fdcfedc",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "COINon",
        "name": "Coinbase (Ondo Tokenized)",
        "address": "0xf042cfa86cf1d598a75bdb55c3507a1f39f9493b",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "BMNRon",
        "name": "BitMine Immersion Technologies (Ondo Tokenized)",
        "address": "0x33483a58079b4225b10e57958ca28ad7b9cdbaf7",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "QQQon",
        "name": "Invesco QQQ (Ondo Tokenized)",
        "address": "0x0e397938c1aa0680954093495b70a9f5e2249aba",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "HOODon",
        "name": "Robinhood Markets (Ondo Tokenized)",
        "address": "0x998f02a9e343ef6e3e6f28700d5a20f839fd74e6",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "SNDKon",
        "name": "SanDisk (Ondo Tokenized)",
        "address": "0x71e2400cf1cb83204f33794ed326636a71a9aafc",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "TSMon",
        "name": "Taiwan Semiconductor Manufacturing (Ondo Tokenized)",
        "address": "0x3cafdbfe682aec17d5ace2f97a2f3ab3dcf6a4a9",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "SPYon",
        "name": "SPDR S&P 500 ETF (Ondo Tokenized)",
        "address": "0xfedc5f4a6c38211c1338aa411018dfaf26612c08",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "SLVon",
        "name": "iShares Silver Trust (Ondo Tokenized)",
        "address": "0xf3e4872e6a4cf365888d93b6146a2baa7348f1a4",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "ORCLon",
        "name": "Oracle (Ondo Tokenized)",
        "address": "0x8a23c6baadb88512b30475c83df6a63881e33e1e",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "AAPLon",
        "name": "Apple (Ondo Tokenized)",
        "address": "0x14c3abf95cb9c93a8b82c1cdcb76d72cb87b2d4c",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "SPCXon",
        "name": "SpaceX (Ondo Tokenized)",
        "address": "0xc9eef266834730340a55b6cc24621b31baf55581",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "MSFTon",
        "name": "Microsoft (Ondo Tokenized)",
        "address": "0xb812837b81a3a6b81d7cd74cfb19a7f2784555e5",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "AVGOon",
        "name": "Broadcom (Ondo Tokenized)",
        "address": "0x0d54d4279b9e8c54cd8547c2c75a8ee81a0bcae8",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "AMZNon",
        "name": "Amazon (Ondo Tokenized)",
        "address": "0xbb8774fb97436d23d74c1b882e8e9a69322cfd31",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "ARMon",
        "name": "Arm Holdings plc (Ondo Tokenized)",
        "address": "0x5bf1b2a808598c0ef4af1673a5457d86fe6d7b3d",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "AMDon",
        "name": "AMD (Ondo Tokenized)",
        "address": "0x0c1f3412a44ff99e40bf14e06e5ea321ae7b3938",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "PLTRon",
        "name": "Palantir Technologies (Ondo Tokenized)",
        "address": "0x0c666485b02f7a87d21add7aeb9f5e64975aa490",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "METAon",
        "name": "Meta Platforms (Ondo Tokenized)",
        "address": "0x59644165402b611b350645555b50afb581c71eb2",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "SGOVon",
        "name": "iShares 0-3 Month Treasury Bond ETF (Ondo Tokenized)",
        "address": "0x8de5d49725550f7b318b2fa0f1b1f118e98e8d0f",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "SKHYon",
        "name": "SK Hynix (Ondo Tokenized)",
        "address": "0xc0fe36f4ffbdf1b38e192215073590a68f9a2af7",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "IBMon",
        "name": "IBM (Ondo Tokenized)",
        "address": "0x25d3f236b2d61656eebdea86ac6d42168e340011",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "HIMSon",
        "name": "Hims & Hers Health (Ondo Tokenized)",
        "address": "0xca468554e5c0423ee858fe3942c9568c51fcaa79",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "STRCon",
        "name": "Strategy Stretch Preferred (Ondo Tokenized)",
        "address": "0xecabe1ff8a9e1dc55899cf58dac8497ece5ae84c",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "SOFIon",
        "name": "SoFi Technologies (Ondo Tokenized)",
        "address": "0x9f2e3eb0160117c56b07652fe66a08a48b5bd7b5",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "NVOon",
        "name": "Novo Nordisk (Ondo Tokenized)",
        "address": "0x28151f5888833d3d767c4d6945a0ee50d1b193e3",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "MCDon",
        "name": "McDonald's (Ondo Tokenized)",
        "address": "0x4c82c8cd9a218612dce60b156b73a36705645e3b",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "MRNAon",
        "name": "Moderna (Ondo Tokenized)",
        "address": "0xa2c1c0b4683a871187d4565eb63abf9aef5947ee",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "RIOTon",
        "name": "Riot Platforms (Ondo Tokenized)",
        "address": "0x21deafd91116fce9fe87c8f15bde03f99a309b72",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "PEPon",
        "name": "PepsiCo (Ondo Tokenized)",
        "address": "0x3ce219d498d807317f840f4cb0f03fa27dd65046",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "ABNBon",
        "name": "Airbnb (Ondo Tokenized)",
        "address": "0xb035c3d5083bdc80074f380aebc9fcb68aba0a28",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "SBUXon",
        "name": "Starbucks (Ondo Tokenized)",
        "address": "0xf15fbc1349ab99abad63db3f9a510bf413be3bef",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "EQIXon",
        "name": "Equinix (Ondo Tokenized)",
        "address": "0x73d2ccee12c120e7da265a2de9d9f952a0101b4f",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "BABAon",
        "name": "Alibaba (Ondo Tokenized)",
        "address": "0x41765f0fcddc276309195166c7a62ae522fa09ef",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "DRAMon",
        "name": "Roundhill Memory ETF (Ondo Tokenized)",
        "address": "0xdb5a8f5b4c17f2ee2e7192a150687e48eb3c415d",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "QYLDon",
        "name": "Global X NASDAQ 100 Covered Call ETF (Ondo Tokenized)",
        "address": "0xa7776b3d801a6626807e0db357c7ee2a8962903b",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "BIDUon",
        "name": "Baidu (Ondo Tokenized)",
        "address": "0x9d4c6ad12b55e4645b585209f90cc26614061e91",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "USOon",
        "name": "United States Oil Fund (Ondo Tokenized)",
        "address": "0x1f5fc5c3c8b0f15c7e21af623936ff2b210b6415",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "ETHAon",
        "name": "iShares Ethereum Trust ETF (Ondo Tokenized)",
        "address": "0x98284fbc11edd7540e29b896a49817bbe52ddcbd",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "CBRSon",
        "name": "Cerebras Systems (Ondo Tokenized)",
        "address": "0x61882bb63af8e6a39531175cdfde1fcd98346503",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "MELIon",
        "name": "MercadoLibre (Ondo Tokenized)",
        "address": "0x2816169a49953c548bfeb3948dcf05c4a0e4657d",
        "decimals": 18,
        "kind": "stock"
      }
    ]
  },
  {
    "name": "base",
    "label": "Base",
    "family": "evm",
    "v2DayOne": true,
    "chainId": 8453,
    "native": "ETH",
    "nativeName": "Ether",
    "floorAmmAddress": null,
    "rpcEnv": "FLOOR_RPC_BASE",
    "soak": {
      "name": "base-sepolia",
      "chainId": 84532,
      "rpcEnv": "FLOOR_RPC_BASE_SEPOLIA"
    },
    "explorer": {
      "name": "BaseScan",
      "url": "https://basescan.org",
      "soak": {
        "url": "https://sepolia.basescan.org"
      },
      "alt": [
        {
          "name": "Blockscout",
          "url": "https://base.blockscout.com"
        }
      ]
    },
    "quotes": [
      {
        "symbol": "ETH",
        "name": "Ether",
        "address": "0x0000000000000000000000000000000000000000",
        "decimals": 18,
        "kind": "native"
      },
      {
        "symbol": "USDC",
        "name": "USD Coin",
        "address": "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
        "decimals": 6,
        "kind": "stable"
      },
      {
        "symbol": "USDT",
        "name": "Tether USD",
        "address": "0xfde4C96c8593536E31F229EA8f37b2ADa2699bb2",
        "decimals": 6,
        "kind": "stable"
      },
      {
        "symbol": "cbBTC",
        "name": "Coinbase Wrapped BTC",
        "address": "0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf",
        "decimals": 8,
        "kind": "crypto"
      },
      {
        "symbol": "AAPLc",
        "name": "Apple Inc.",
        "address": "0xb200000000000000000000c2e324d24d7eecd1fb",
        "decimals": 8,
        "kind": "stock"
      },
      {
        "symbol": "AMZNc",
        "name": "Amazon.com Inc.",
        "address": "0xb200000000000000000000d9192b6b456483c2e8",
        "decimals": 8,
        "kind": "stock"
      },
      {
        "symbol": "ANTc",
        "name": "ANTc",
        "address": "0xb20000000000000000000016e38fd364d271ba28",
        "decimals": 8,
        "kind": "stock"
      },
      {
        "symbol": "GOOGLc",
        "name": "Alphabet Inc.",
        "address": "0xb2000000000000000000002d0ba3164cc74f58b7",
        "decimals": 8,
        "kind": "stock"
      },
      {
        "symbol": "METAc",
        "name": "Meta Platforms Inc.",
        "address": "0xb2000000000000000000008bc8786b856e61707c",
        "decimals": 8,
        "kind": "stock"
      },
      {
        "symbol": "MSFTc",
        "name": "Microsoft Corporation",
        "address": "0xb200000000000000000000ab99cfa739e253872b",
        "decimals": 8,
        "kind": "stock"
      },
      {
        "symbol": "MSTRc",
        "name": "Strategy Inc.",
        "address": "0xb2000000000000000000004884b426556b92883d",
        "decimals": 8,
        "kind": "stock"
      },
      {
        "symbol": "NVDAc",
        "name": "NVIDIA Corporation",
        "address": "0xb20000000000000000000078ee7ce2fe4908108c",
        "decimals": 8,
        "kind": "stock"
      },
      {
        "symbol": "SNDKc",
        "name": "Sandisk Corporation",
        "address": "0xb200000000000000000000397293cb8cda9a10c5",
        "decimals": 8,
        "kind": "stock"
      },
      {
        "symbol": "SPCXc",
        "name": "Space Exploration Technologies Corp.",
        "address": "0xb2000000000000000000007b9fcbd005511acbd5",
        "decimals": 8,
        "kind": "stock"
      },
      {
        "symbol": "TSLAc",
        "name": "Tesla Inc.",
        "address": "0xb2000000000000000000001e800a7f5189430cd0",
        "decimals": 8,
        "kind": "stock"
      }
    ]
  },
  {
    "name": "bsc",
    "label": "BNB Chain",
    "family": "evm",
    "v2DayOne": true,
    "chainId": 56,
    "native": "BNB",
    "nativeName": "BNB",
    "floorAmmAddress": null,
    "rpcEnv": "FLOOR_RPC_BSC",
    "soak": {
      "name": "bsc-testnet",
      "chainId": 97,
      "rpcEnv": "FLOOR_RPC_BSC_TESTNET"
    },
    "explorer": {
      "name": "BscScan",
      "url": "https://bscscan.com",
      "soak": {
        "url": "https://testnet.bscscan.com"
      }
    },
    "quotes": [
      {
        "symbol": "BNB",
        "name": "BNB",
        "address": "0x0000000000000000000000000000000000000000",
        "decimals": 18,
        "kind": "native"
      },
      {
        "symbol": "USDC",
        "name": "USD Coin",
        "address": "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d",
        "decimals": 18,
        "kind": "stable"
      },
      {
        "symbol": "USDT",
        "name": "Tether USD",
        "address": "0x55d398326f99059fF775485246999027B3197955",
        "decimals": 18,
        "kind": "stable"
      },
      {
        "symbol": "USD1",
        "name": "World Liberty USD",
        "address": "0x8d0D000Ee44948FC98c9B98A4FA4921476f08B0d",
        "decimals": 18,
        "kind": "stable"
      },
      {
        "symbol": "BTCB",
        "name": "BTCB Token",
        "address": "0x7130d2A12B9BCbFAe4f2634d864A1Ee1Ce3Ead9c",
        "decimals": 18,
        "kind": "crypto"
      },
      {
        "symbol": "CRCLon",
        "name": "Circle Internet Group (Ondo Tokenized)",
        "address": "0x992879cd8ce0c312d98648875b5a8d6d042cbf34",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "MSTRon",
        "name": "MicroStrategy (Ondo Tokenized)",
        "address": "0x7313ea16493b2f55054df0131a3a14b043ec8992",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "MUon",
        "name": "Micron Technology (Ondo Tokenized)",
        "address": "0x8b6acf6041a81567f012ff6a4c6d96d5818d74bf",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "NVDAon",
        "name": "NVIDIA (Ondo Tokenized)",
        "address": "0xa9ee28c80f960b889dfbd1902055218cba016f75",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "INTCon",
        "name": "Intel (Ondo Tokenized)",
        "address": "0xa528caaa2f96090e379d43f90834c75df54d6e74",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "TSLAon",
        "name": "Tesla (Ondo Tokenized)",
        "address": "0x2494b603319d4d9f9715c9f4496d9e0364b59d93",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "GOOGLon",
        "name": "Alphabet Class A (Ondo Tokenized)",
        "address": "0x091fc7778e6932d4009b087b191d1ee3bac5729a",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "QQQon",
        "name": "Invesco QQQ (Ondo Tokenized)",
        "address": "0x0cde6936d305d5b34667fc46425e852efd73559a",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "SPCXon",
        "name": "SpaceX (Ondo Tokenized)",
        "address": "0xd0a58bc9d88d3ff48c0294cb7e45937d0e41a928",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "MSFTon",
        "name": "Microsoft (Ondo Tokenized)",
        "address": "0x6bfe75d1ad432050ea973c3a3dcd88f02e2444c3",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "AVGOon",
        "name": "Broadcom (Ondo Tokenized)",
        "address": "0x0ed2e3180edf393e6bf8db124bd15ddd54de150a",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "AMDon",
        "name": "AMD (Ondo Tokenized)",
        "address": "0x9f16e46c73b43bdb70861247d537bee4ea18f639",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "METAon",
        "name": "Meta Platforms (Ondo Tokenized)",
        "address": "0xd7df5863a3e742f0c767768cdfcb63f09e0422f6",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "CRWVon",
        "name": "CoreWeave (Ondo Tokenized)",
        "address": "0x76e39171cb665a35981e744e2ceb7012f76caeac",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "SGOVon",
        "name": "iShares 0-3 Month Treasury Bond ETF (Ondo Tokenized)",
        "address": "0xc008c5f579ec1450f20099c39f587547e27c7523",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "MCDon",
        "name": "McDonald's (Ondo Tokenized)",
        "address": "0x995add4ba29a628a57930a8a185c62ca044ec090",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "GMEon",
        "name": "GameStop (Ondo Tokenized)",
        "address": "0xdabb9aff4cf02f26d2014e4ca9f94ac6fe6572a3",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "JPMon",
        "name": "JPMorgan Chase (Ondo Tokenized)",
        "address": "0x317bf42b43a394860718266dec445dcc9fd9da49",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "PDDon",
        "name": "PDD Holdings (Ondo Tokenized)",
        "address": "0xf3e82ea164cb344b2b11bad4c24b0ea4f7ba4714",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "FXIon",
        "name": "iShares China Large-Cap ETF (Ondo Tokenized)",
        "address": "0x9b8e987e6fec8cf1380c4dca7071e2c7853aeea1",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "BILIon",
        "name": "Bilibili (Ondo Tokenized)",
        "address": "0x91fc7371d6de682a1e8cfcb4eb7da693312a03a4",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "JDon",
        "name": "JD.com (Ondo Tokenized)",
        "address": "0xe92be960ae64f6a914ca77014cac9e56de7f36c1",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "SQQQon",
        "name": "ProShares UltraPro Short QQQ (Ondo Tokenized)",
        "address": "0x17515b68378d86c38f394c666e79907da05dcba9",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "TLTon",
        "name": "iShares 20+ Year Treasury Bond ETF (Ondo Tokenized)",
        "address": "0xf69e40069ac227c11459e3f4e8a446b3401616b6",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "BIDUon",
        "name": "Baidu (Ondo Tokenized)",
        "address": "0x467e59ce5d5fe01686d4a80dd1e1dae13549aa6c",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "USOon",
        "name": "United States Oil Fund (Ondo Tokenized)",
        "address": "0x94174e3d1335db402dd03a092f7aa7ac2cb32be4",
        "decimals": 18,
        "kind": "stock"
      }
    ]
  },
  {
    "name": "arbitrum",
    "label": "Arbitrum",
    "family": "evm",
    "v2DayOne": true,
    "chainId": 42161,
    "native": "ETH",
    "nativeName": "Ether",
    "floorAmmAddress": null,
    "rpcEnv": "FLOOR_RPC_ARBITRUM",
    "soak": {
      "name": "arbitrum-sepolia",
      "chainId": 421614,
      "rpcEnv": "FLOOR_RPC_ARBITRUM_SEPOLIA"
    },
    "explorer": {
      "name": "Arbiscan",
      "url": "https://arbiscan.io",
      "soak": {
        "url": "https://sepolia.arbiscan.io"
      },
      "alt": [
        {
          "name": "Blockscout",
          "url": "https://arbitrum.blockscout.com"
        }
      ]
    },
    "quotes": [
      {
        "symbol": "ETH",
        "name": "Ether",
        "address": "0x0000000000000000000000000000000000000000",
        "decimals": 18,
        "kind": "native"
      },
      {
        "symbol": "USDC",
        "name": "USD Coin",
        "address": "0xaf88d065e77c8cC2239327C5EDb3A432268e5831",
        "decimals": 6,
        "kind": "stable"
      },
      {
        "symbol": "USDT0",
        "name": "USDT0",
        "address": "0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9",
        "decimals": 6,
        "kind": "stable"
      },
      {
        "symbol": "WBTC",
        "name": "Wrapped BTC",
        "address": "0x2f2a2543B76A4166549F7aaB2e75Bef0aefC5B0f",
        "decimals": 8,
        "kind": "crypto"
      }
    ]
  },
  {
    "name": "arc",
    "label": "Arc",
    "family": "evm",
    "v2DayOne": true,
    "chainId": 5042,
    "native": "USDC",
    "nativeName": "USD Coin",
    "floorAmmAddress": null,
    "rpcEnv": "FLOOR_RPC_ARC",
    "soak": {
      "name": "arc-testnet",
      "chainId": 5042002,
      "rpcEnv": "FLOOR_RPC_ARC_TESTNET"
    },
    "explorer": {
      "name": "Arc Etherscan",
      "url": "https://arc.etherscan.io",
      "soak": {
        "url": "https://explorer.testnet.arc.io"
      },
      "alt": [
        {
          "name": "Blockscout",
          "url": "https://explorer.arc.io"
        }
      ]
    },
    "quotes": [
      {
        "symbol": "USDC",
        "name": "USD Coin",
        "address": "0x0000000000000000000000000000000000000000",
        "decimals": 18,
        "kind": "native"
      },
      {
        "symbol": "cirBTC",
        "name": "Circle Wrapped Bitcoin",
        "address": "0x171A4217b86A807A64eB94757Db6849fb4bDbAA0",
        "decimals": 8,
        "kind": "crypto"
      }
    ]
  },
  {
    "name": "robinhood",
    "label": "Robinhood Chain",
    "family": "evm",
    "v2DayOne": true,
    "chainId": 4663,
    "native": "ETH",
    "nativeName": "Ether",
    "floorAmmAddress": null,
    "rpcEnv": "FLOOR_RPC_ROBINHOOD",
    "soak": {
      "name": "robinhood-testnet",
      "chainId": 46630,
      "rpcEnv": "FLOOR_RPC_ROBINHOOD_TESTNET"
    },
    "explorer": {
      "name": "Robinhood Chain Etherscan",
      "url": "https://robin.etherscan.io",
      "soak": {
        "url": "https://explorer.testnet.chain.robinhood.com"
      },
      "alt": [
        {
          "name": "Blockscout",
          "url": "https://robinhoodchain.blockscout.com"
        }
      ]
    },
    "quotes": [
      {
        "symbol": "ETH",
        "name": "Ether",
        "address": "0x0000000000000000000000000000000000000000",
        "decimals": 18,
        "kind": "native"
      },
      {
        "symbol": "USDG",
        "name": "Global Dollar",
        "address": "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168",
        "decimals": 6,
        "kind": "stable"
      },
      {
        "symbol": "WOJAK",
        "name": "Wojak",
        "address": "0x806ba27b5e1c4c2e989a3757a8def9fe1145ed10",
        "decimals": 18,
        "kind": "meme",
        "deferred": true
      },
      {
        "symbol": "AI",
        "name": "Artificial Inu",
        "address": "0x2E8c31162b855A2ffa90F6F8634643Ad6F111e18",
        "decimals": 18,
        "kind": "meme",
        "deferred": true
      },
      {
        "symbol": "PONS",
        "name": "Pons",
        "address": "0x39dBED3a2bd333467115dE45665cC57F813C4571",
        "decimals": 18,
        "kind": "meme",
        "deferred": true
      },
      {
        "symbol": "AAPL",
        "name": "Apple",
        "address": "0xaf3d76f1834a1d425780943c99ea8a608f8a93f9",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "AMC",
        "name": "AMC Entertainment",
        "address": "0x05a3d1cd21d0c88145e82600e62e7e496e0f222b",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "AMD",
        "name": "AMD",
        "address": "0x86923f96303d656e4aa86d9d42d1e57ad2023fdc",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "AMZN",
        "name": "Amazon",
        "address": "0x12f190a9f9d7d37a250758b26824b97ce941bf54",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "AVGO",
        "name": "Broadcom",
        "address": "0x156e175dd063a8ce274c50654ef40e0032b3fbcf",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "BE",
        "name": "Bloom Energy",
        "address": "0x822cc93ffd030293e9842c30bbd678f530701867",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "BMNR",
        "name": "BitMine Immersion Technologies",
        "address": "0x9a7842eded60b0fe1e03eec342c82a397c821ed0",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "CBRS",
        "name": "Cerebras Systems",
        "address": "0x5c90450bbb4273d7b2f17cf6917aeb237a569679",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "COIN",
        "name": "Coinbase",
        "address": "0x6330d8c3178a418788df01a47479c0ce7ccf450b",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "COST",
        "name": "Costco",
        "address": "0x4ea005168d7f09a7a0ba9d1def21a479950e44c2",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "CRCL",
        "name": "Circle Internet Group",
        "address": "0xdf0992e440dd0be65bd8439b609d6d4366bf1cb5",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "CRWV",
        "name": "CoreWeave",
        "address": "0x5f10a1c971b69e47e059e1dc91901b59b3fb49c3",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "DELL",
        "name": "Dell",
        "address": "0x941ae714ec6d8130c7b75d67160ca08f1e7d11dd",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "DJT",
        "name": "Trump Media & Technology Group",
        "address": "0x1d11f0496982706c5e14a514d4e79f2e6bde4516",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "GLD",
        "name": "SPDR Gold Trust",
        "address": "0xc9a981fee1f9dec688bb123ccdecc63d0debfc4e",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "GLXY",
        "name": "Galaxy Digital Inc.",
        "address": "0x2d427692e928fa156ec22acfabafa0447c5805b7",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "GME",
        "name": "GameStop",
        "address": "0x1b0e319c6a659f002271b69db8a7df2f911c153e",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "GOOGL",
        "name": "Alphabet Class A",
        "address": "0x2e0847e8910a9732eb3fb1bb4b70a580adad4fe3",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "HIMS",
        "name": "Hims & Hers Health",
        "address": "0xccee82fe024c36fa15e1005ede3e9e4787e23d09",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "INTC",
        "name": "Intel",
        "address": "0xc72b96e0e48ecd4dc75e1e45396e26300bc39681",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "LLY",
        "name": "Eli Lilly",
        "address": "0x8005d266423c7ea827372c9c864491e5786600ea",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "META",
        "name": "Meta Platforms",
        "address": "0xc0d6457c16cc70d6790dd43521c899c87ce02f35",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "MRNA",
        "name": "Moderna",
        "address": "0x43b07d15ce533bec5476d70c22a78a1b2b662155",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "MSFT",
        "name": "Microsoft",
        "address": "0xe93237c50d904957cf27e7b1133b510c669c2e74",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "MSTR",
        "name": "Strategy Inc.",
        "address": "0xec262a75e413fafd0df80480274532c79d42da09",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "MU",
        "name": "Micron Technology",
        "address": "0xff080c8ce2e5feadaca0da81314ae59d232d4afd",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "NBIS",
        "name": "Nebius Group",
        "address": "0x9d9c6684f596f66a64c030b93a886d51fd4d7931",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "NFLX",
        "name": "Netflix",
        "address": "0xe0444ef8bf4ed74f74fd73686e2ddf4c1c5591e8",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "NVDA",
        "name": "NVIDIA",
        "address": "0xd0601ce157db5bdc3162bbac2a2c8af5320d9eec",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "ORCL",
        "name": "Oracle",
        "address": "0xb0992820e760d836549ba69bc7598b4af75dee03",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "PLTR",
        "name": "Palantir Technologies",
        "address": "0x894e1ec2d74ffe5aef8dc8a9e84686accb964f2a",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "QQQ",
        "name": "Invesco QQQ",
        "address": "0xd5f3879160bc7c32ebb4dc785f8a4f505888de68",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "RBLX",
        "name": "Roblox",
        "address": "0xf0c4bf4c582cb3836e98394b1d4e7b7281101be8",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "RDDT",
        "name": "Reddit",
        "address": "0x05b37fb53a299a1b874a619e1c4c404d52c36f4c",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "SGOV",
        "name": "iShares 0-3 Month Treasury Bond",
        "address": "0x92fd66527192e3e61d4ddd13322aa222de86f9b5",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "SLV",
        "name": "iShares Silver Trust",
        "address": "0x411efb0e7f985935daec3d4c3ebaea0d0ad7d89f",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "SNDK",
        "name": "Sandisk Corporation",
        "address": "0xb90a19ff0af67f7779aff50a882a9cff42446400",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "SPCX",
        "name": "Space Exploration Technologies Corp. Class A Common Stock",
        "address": "0x4a0e65a3eccec6dbe60ae065f2e7bb85fae35eea",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "SPY",
        "name": "SPDR S&P 500 ETF Trust",
        "address": "0x117cc2133c37b721f49de2a7a74833232b3b4c0c",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "TSLA",
        "name": "Tesla",
        "address": "0x322f0929c4625ed5bad873c95208d54e1c003b2d",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "TSM",
        "name": "Taiwan Semiconductor Manufacturing",
        "address": "0x58ffe4a942d3885baa22d7520691f611ef09e7aa",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "TTWO",
        "name": "Take-Two Interactive Software",
        "address": "0x5e81213613b6b86eab4c6c50d718d34359459786",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "USO",
        "name": "United States Oil Fund",
        "address": "0xa30fa36db767ad9ed3f7a60fc79526fb4d56d344",
        "decimals": 18,
        "kind": "stock"
      }
    ]
  },
  {
    "name": "hyperevm",
    "label": "HyperEVM",
    "family": "evm",
    "v2DayOne": true,
    "chainId": 999,
    "native": "HYPE",
    "nativeName": "Hype",
    "floorAmmAddress": null,
    "rpcEnv": "FLOOR_RPC_HYPEREVM",
    "soak": {
      "name": "hyperevm-testnet",
      "chainId": 998,
      "rpcEnv": "FLOOR_RPC_HYPEREVM_TESTNET"
    },
    "explorer": {
      "name": "HyperEVMScan",
      "url": "https://hyperevmscan.io",
      "soak": {
        "url": "https://app.hyperliquid-testnet.xyz/explorer"
      }
    },
    "quotes": [
      {
        "symbol": "HYPE",
        "name": "Hype",
        "address": "0x0000000000000000000000000000000000000000",
        "decimals": 18,
        "kind": "native"
      },
      {
        "symbol": "USDC",
        "name": "USD Coin",
        "address": "0xb88339CB7199b77E23DB6E890353E22632Ba630f",
        "decimals": 6,
        "kind": "stable"
      },
      {
        "symbol": "USDT0",
        "name": "USDT0",
        "address": "0xB8CE59FC3717ada4C02eaDF9682A9e934F625ebb",
        "decimals": 6,
        "kind": "stable"
      },
      {
        "symbol": "USDH",
        "name": "Hyperliquid USDH",
        "address": "0x111111a1a0667d36bD57c0A9f569b98057111111",
        "decimals": 6,
        "kind": "stable"
      },
      {
        "symbol": "UBTC",
        "name": "Unit Bitcoin",
        "address": "0x9FDBdA0A5e284c32744D2f17Ee5c74B284993463",
        "decimals": 8,
        "kind": "crypto"
      },
      {
        "symbol": "wNVDAx",
        "name": "NVIDIA xStock",
        "address": "0xa8ddb5cd96b5222afe198316e9a57caa642850d5",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "wSPYx",
        "name": "SP500 xStock",
        "address": "0xe7e553cd128f0011777323a0b44a7b96ea1cb540",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "wQQQx",
        "name": "Nasdaq xStock",
        "address": "0x4c1ae29c159838fc1b224636e28e086eb69101f7",
        "decimals": 18,
        "kind": "stock"
      },
      {
        "symbol": "EQNVDA",
        "name": "EQX Tokenized NVDA",
        "address": "0xA23aFe6Bd466BdB806a83AfDDA76F644FC4347CF",
        "decimals": 8,
        "kind": "stock"
      },
      {
        "symbol": "EQSPCX",
        "name": "EQX Tokenized SPCX",
        "address": "0xF115FF708A795cD0E06531Dec57ed716138bE8BD",
        "decimals": 8,
        "kind": "stock"
      }
    ]
  },
  {
    "name": "elysium",
    "label": "Elysium",
    "family": "evm",
    "v2DayOne": true,
    "chainId": 99901,
    "native": "HYPE",
    "nativeName": "Hype",
    "floorAmmAddress": null,
    "rpcEnv": "FLOOR_RPC_ELYSIUM",
    "soak": {
      "name": "elysium-testnet",
      "chainId": 99801,
      "rpcEnv": "FLOOR_RPC_ELYSIUM_TESTNET"
    },
    "explorer": {
      "name": "Elysium Explorer",
      "url": "https://elysium.kinetiq.xyz/explorer",
      "soak": {
        "url": "https://explorer-elysium-testnet.t.conduit.xyz"
      }
    },
    "quotes": [
      {
        "symbol": "HYPE",
        "name": "Hype",
        "address": "0x0000000000000000000000000000000000000000",
        "decimals": 18,
        "kind": "native"
      }
    ]
  },
  {
    "name": "ton",
    "label": "TON",
    "family": "ton",
    "v2DayOne": false,
    "network": "mainnet",
    "globalId": -239,
    "native": "GRAM",
    "nativeName": "Gram",
    "nativeDecimals": 9,
    "tonFactoryAddress": null,
    "rpcEnv": "FLOOR_RPC_TON",
    "soak": {
      "network": "testnet",
      "globalId": -3,
      "rpcEnv": "FLOOR_RPC_TON_TESTNET"
    },
    "explorer": {
      "name": "Tonviewer",
      "_est": "Tonviewer addresses (tonviewer.com and testnet.tonviewer.com, paths /<address> and /transaction/<hash>) are not confirmed against the live site: confirm before use.",
      "url": "https://tonviewer.com",
      "address": "/",
      "tx": "/transaction/",
      "soak": {
        "url": "https://testnet.tonviewer.com"
      }
    },
    "quotes": [
      {
        "symbol": "GRAM",
        "name": "Gram",
        "address": "native",
        "decimals": 9,
        "kind": "native"
      }
    ]
  }
]         ;
