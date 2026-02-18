const mongoose = require("mongoose");
const readline = require("readline");
const { loadEnv } = require("../config/env");

loadEnv();

function ask(question) {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  });

  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer);
    });
  });
}

async function deleteDatabase() {
  try {
    if (!process.env.MONGO_URI) {
      throw new Error("MONGO_URI is not set");
    }

    const force = process.argv.includes("--force");
    if (!force) {
      const answer = await ask("Delete the entire MongoDB database? (yes/no): ");
      if (answer.trim().toLowerCase() !== "yes") {
        console.log("Cancelled.");
        process.exit(0);
      }
    }

    await mongoose.connect(process.env.MONGO_URI);
    const dbName = mongoose.connection.db.databaseName;

    await mongoose.connection.db.dropDatabase();
    console.log(`Database "${dbName}" deleted successfully.`);

    await mongoose.disconnect();
    process.exit(0);
  } catch (error) {
    console.error("Failed to delete database:", error.message);
    await mongoose.disconnect();
    process.exit(1);
  }
}

deleteDatabase();
