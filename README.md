# University Diploma System

Blockchain-backed diploma issuance and verification platform with:
- `backend` (Express + MongoDB + IPFS + optional on-chain minting)
- `hardhat` (local deterministic blockchain + deployment scripts)
- `nft-diploma-frontend` (React + Vite + Tailwind)

## Project Structure

```text
.
├── backend/
├── hardhat/
└── nft-diploma-frontend/
```

## Prerequisites

- Node.js 18+ (Hardhat currently warns on Node 18; Node 20+ is recommended)
- npm
- MongoDB

## Installation

Install dependencies per project:

```bash
cd backend && npm install
cd ../hardhat && npm install
cd ../nft-diploma-frontend && npm install
```

## Environment Configuration

### Backend

Create `backend/.env` (recommended) with:

```bash
PORT=5000
MONGO_URI=mongodb://127.0.0.1:27017/diploma_db
FRONTEND_URL=http://localhost:5173

# Roles
ADMIN_ADDRESS=0x...
STUDENT_SERVICE_ADDRESS=0x...

# Pinata / IPFS
PINATA_API_KEY=...
PINATA_API_SECRET=...

# Optional blockchain integration
BLOCKCHAIN_ENABLED=false
RPC_URL=http://127.0.0.1:8545
PRIVATE_KEY=0x...
CONTRACT_ADDRESS=0x...
# Optional override (otherwise backend auto-detects ABI copied to backend/artifacts/abi/)
# CONTRACT_ARTIFACT_PATH=/absolute/path/to/UniversityDiplomaSystem.json
```

Notes:
- Backend env loader checks `backend/.env` first, then falls back to root `.env`.
- Set `BLOCKCHAIN_ENABLED=true` only when RPC, private key, and contract address are configured.

### Frontend

Create `nft-diploma-frontend/.env`:

```bash
VITE_API_BASE_URL=http://localhost:5000
```

## Development Commands

### Local Blockchain (`hardhat`)

```bash
npm run compile
npm test
npm run node
npm run deploy:local
```

`npm run compile` also syncs `UniversityDiplomaSystem` ABI into `backend/artifacts/abi/`.

### Backend (`backend`)

```bash
npm start
npm test
```

Available maintenance scripts:

```bash
npm run verify-schema
npm run fix-schema
npm run delete-db
```

### Frontend (`nft-diploma-frontend`)

```bash
npm run dev
npm run build
```

## Hardhat Local Testing Environment

Use this setup when you want a predictable local blockchain with known accounts and role assignment.

1. Install dependencies:

```bash
cd hardhat
npm install
```

Optional quick ABI sync (without tests/deploy):

```bash
npm run compile
```

2. Start the local node (terminal A):

```bash
npm run node
```

3. Deploy the contract with predefined roles (terminal B):

```bash
cd hardhat
npm run deploy:local
```

The deploy script uses:
- Signer `#0` as `admin`: `0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266`
- Signer `#1` as `student service`: `0x70997970C51812dc3A010C7d01b50e0d17dc79C8`

4. If you want backend on-chain mode with this node, set `backend/.env`:

```bash
BLOCKCHAIN_ENABLED=true
RPC_URL=http://127.0.0.1:8545
PRIVATE_KEY=0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80
ADMIN_ADDRESS=0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266
STUDENT_SERVICE_ADDRESS=0x70997970C51812dc3A010C7d01b50e0d17dc79C8
CONTRACT_ADDRESS=<paste deployed contract address from step 3>
# Optional only if you need manual override:
# CONTRACT_ARTIFACT_PATH=<absolute-path>/hardhat/artifacts/contracts/UniversityDiplomaSystem.sol/UniversityDiplomaSystem.json
```

Notes:
- Keep `npm run node` running while backend or frontend interacts with blockchain.
- Contract addresses reset whenever the local node is restarted.
- Backend will automatically use ABI from `backend/artifacts/abi/UniversityDiplomaSystem.json` if present.
- Node `20+` is recommended for Hardhat, although Node `18` may still run with warnings.

## Local Test Workflow

Use this when you want a clear local verification sequence.

1. Install dependencies (once):

```bash
cd backend && npm install
cd ../contract && npm install
cd ../nft-diploma-frontend && npm install
```

2. Prepare environment files:

```bash
cp backend/.env.example backend/.env
cp nft-diploma-frontend/.env.example nft-diploma-frontend/.env
```

3. Run contract unit tests:

```bash
cd contract
npm test
```

4. Run backend tests (API + blockchain integration):

```bash
cd ../backend
npm test
```

5. Run frontend production build check:

```bash
cd ../nft-diploma-frontend
npm run build
```

If all commands pass, the repo is locally healthy across contract, backend, and frontend.

## Testing

- Backend unit/API and backend<->blockchain integration tests: `backend/tests`
- Contract tests: `contract/test`
