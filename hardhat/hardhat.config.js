require("@nomiclabs/hardhat-ethers");

const HARDHAT_MNEMONIC = "test test test test test test test test test test test junk";
const LOCAL_TEST_ACCOUNTS = {
  mnemonic: HARDHAT_MNEMONIC,
  path: "m/44'/60'/0'/0",
  initialIndex: 0,
  count: 20,
  accountsBalance: "10000000000000000000000"
};

module.exports = {
  solidity: {
    version: "0.8.20",
    settings: {
      optimizer: {
        enabled: true,
        runs: 200
      },
      viaIR: true
    }
  },
  networks: {
    hardhat: {
      chainId: 31337,
      accounts: LOCAL_TEST_ACCOUNTS
    },
    localhost: {
      url: "http://127.0.0.1:8545"
    }
  },
  paths: {
    sources: "./contracts",
    tests: "./test",
    cache: "./cache",
    artifacts: "./artifacts"
  },
  mocha: {
    timeout: 60000
  }
};
