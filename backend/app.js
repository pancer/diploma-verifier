const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");

const Role = require("./models/Role");
const diplomasAPI = require("./api/diplomi");

function toLowerSafe(value) {
  if (typeof value !== "string") {
    return "";
  }

  return value.toLowerCase();
}

function buildHardcodedRoles(adminAddress, studentServiceAddress) {
  const roles = {};

  if (adminAddress) {
    roles[adminAddress] = "ADMIN";
  }

  if (studentServiceAddress) {
    roles[studentServiceAddress] = "STUDENT_SERVICE";
  }

  return roles;
}

function createApp(options = {}) {
  const adminAddress = toLowerSafe(options.adminAddress ?? process.env.ADMIN_ADDRESS);
  const studentServiceAddress = toLowerSafe(options.studentServiceAddress ?? process.env.STUDENT_SERVICE_ADDRESS);

  const hardcodedRoles = buildHardcodedRoles(adminAddress, studentServiceAddress);

  const app = express();
  app.use(cors());
  app.use(express.json());

  app.use((req, res, next) => {
    const timestamp = new Date().toISOString();
    console.log(`[${timestamp}] ${req.method} ${req.path}`, {
      body: req.method !== "GET" ? req.body : undefined,
      params: req.params,
      query: req.query,
      ip: req.ip
    });
    next();
  });

  app.use("/api/diplomas", diplomasAPI);

  app.get("/api/roles/:address", async (req, res) => {
    try {
      const { address } = req.params;
      const lowerAddress = address.toLowerCase();

      console.log("Checking role for:", lowerAddress);
      console.log("Hardcoded match:", hardcodedRoles[lowerAddress]);

      if (hardcodedRoles[lowerAddress]) {
        console.log("Returning hardcoded role:", hardcodedRoles[lowerAddress]);
        return res.json({ role: hardcodedRoles[lowerAddress] });
      }

      const roleDoc = await Role.findOne({ wallet: lowerAddress });
      if (!roleDoc) {
        console.log("No role found, returning STUDENT");
        return res.json({ role: "STUDENT" });
      }

      console.log("Returning DB role:", roleDoc.role);
      return res.json({ role: roleDoc.role });
    } catch (err) {
      console.error("Role fetch error:", err);
      return res.status(500).json({ error: "Failed to fetch role" });
    }
  });

  app.post("/api/roles/assign", async (req, res) => {
    const { address, role } = req.body;
    console.log(`[ASSIGN ROLE] Assigning role ${role} to address: ${address}`);

    try {
      if (!address || !role) {
        console.log("[ASSIGN ROLE] Error: Address and role are required");
        return res.status(400).json({ error: "Address and role are required" });
      }

      const validRoles = ["ADMIN", "STUDENT_SERVICE", "STUDENT"];
      if (!validRoles.includes(role)) {
        console.log(`[ASSIGN ROLE] Error: Invalid role ${role}`);
        return res.status(400).json({ error: "Invalid role" });
      }

      const roleDoc = await Role.findOneAndUpdate(
        { wallet: address.toLowerCase() },
        { wallet: address.toLowerCase(), role },
        { upsert: true, new: true }
      );

      console.log(`[ASSIGN ROLE] Success: Role ${roleDoc.role} assigned to ${address}`);
      return res.json({ success: true, role: roleDoc.role });
    } catch (err) {
      console.error("[ASSIGN ROLE] Error:", err);
      return res.status(500).json({ error: "Failed to assign role" });
    }
  });

  return {
    app,
    adminAddress,
    studentServiceAddress,
    hardcodedRoles
  };
}

async function seedDefaultRoles({ adminAddress, studentServiceAddress }) {
  if (adminAddress) {
    await Role.findOneAndUpdate(
      { wallet: adminAddress },
      { wallet: adminAddress, role: "ADMIN" },
      { upsert: true }
    );
  }

  if (studentServiceAddress) {
    await Role.findOneAndUpdate(
      { wallet: studentServiceAddress },
      { wallet: studentServiceAddress, role: "STUDENT_SERVICE" },
      { upsert: true }
    );
  }
}

async function connectAndSeedRoles({ mongoUri, adminAddress, studentServiceAddress }) {
  await mongoose.connect(mongoUri);
  console.log("MongoDB connected");

  await seedDefaultRoles({ adminAddress, studentServiceAddress });

  console.log("Default roles seeded");
  console.log("Admin address:", adminAddress || "(not set)");
  console.log("Student Service address:", studentServiceAddress || "(not set)");
}

module.exports = {
  createApp,
  seedDefaultRoles,
  connectAndSeedRoles
};
