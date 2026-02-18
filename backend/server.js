const { loadEnv } = require("./config/env");
const envPath = loadEnv();
console.log("[DEBUG] Loaded env file:", envPath || "default dotenv resolution");

console.log('[DEBUG] BLOCKCHAIN_ENABLED =', JSON.stringify(process.env.BLOCKCHAIN_ENABLED));
console.log('[DEBUG] CONTRACT_ADDRESS =', process.env.CONTRACT_ADDRESS);
console.log('[DEBUG] RPC_URL =', process.env.RPC_URL ? 'SET' : 'NOT SET');
console.log('[DEBUG] PRIVATE_KEY =', process.env.PRIVATE_KEY ? 'SET' : 'NOT SET');

const { createApp, connectAndSeedRoles } = require("./app");

const {
  app,
  adminAddress,
  studentServiceAddress,
  hardcodedRoles
} = createApp();

connectAndSeedRoles({
  mongoUri: process.env.MONGO_URI,
  adminAddress,
  studentServiceAddress
}).catch((err) => {
  console.error(err);
});

console.log("Roles loaded from environment:", hardcodedRoles);

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
