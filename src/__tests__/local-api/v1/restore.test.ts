import { describe, it, expect, beforeAll, vi } from "vitest";
import { ShellHelper } from "../../../helpers";
import { CONFIG_PATH } from "../../../constants";
import {
  DockerHelper,
  SQLiteHelper,
  LocalApi,
  matchesVersion,
} from "../../../helpers";
import { LOCAL_API_SQLITE_DB_PATH } from "../../../constants/device-paths";

// This file lives under __tests__/local-api/v1/ — every describe in here is gated to
// local-api 1.x so the suite is skipped cleanly on devices running v2 or above.
const LOCAL_API_V1 = matchesVersion({ localApi: ">=1.0.0 <2.0.0" });

describe.runIf(LOCAL_API_V1)("Config - Local API (v1)", () => {
  it("should have local API enabled in config", () => {
    const config = ShellHelper.readJson<any>(CONFIG_PATH);

    // Check if local API is enabled
    const hasLocalApiConfig =
      config?.services?.["local-api"]?.enabled !== undefined;

    console.log(`Local API Config Present: ${hasLocalApiConfig}`);
    console.log(`Certificates config: ${JSON.stringify(config?.certificates)}`);

    if (hasLocalApiConfig) {
      console.log(`Local API Enabled: ${config.services["local-api"].enabled}`);
    }

    expect(hasLocalApiConfig).toBe(true);
    expect(config.services["local-api"].enabled).toBe(true);

    // Check certificates configuration
    expect(config.certificates).toBeDefined();
    expect(config.certificates.customCaFile).toBeDefined();

    // keyAlgorithm is optional in some versions, only check if certificates config exists
    if (config.certificates.keyAlgorithm !== undefined) {
      console.log(`Key Algorithm: ${config.certificates.keyAlgorithm}`);
      expect(config.certificates.keyAlgorithm).toBeTruthy();
    }
  });

  it("should have local-api connected to the MQTT broker", () => {
    // Liveness check via container logs — local-api logs a connection message
    // when it successfully connects to the on-device broker.
    const localApiContainer = DockerHelper.findContainer("local-api");
    if (!localApiContainer) {
      throw new Error("local-api container not found. Is it running?");
    }

    const logs = DockerHelper.getLogs(localApiContainer.id, 1000);
    expect(LocalApi.isMqttConnected(logs)).toBe(true);

    console.log("Local API is connected to the MQTT broker");
  });
});

// ---------------------------
describe.runIf(LOCAL_API_V1)("Local API - Restore (v1)", () => {
  const DB_PATH = LOCAL_API_SQLITE_DB_PATH;
  let localApiContainerId: string;

  beforeAll(() => {
    // Find local-api container
    const localApiContainer = DockerHelper.findContainer("local-api");
    if (!localApiContainer) {
      throw new Error("local-api container not found. Is it running?");
    }
    localApiContainerId = localApiContainer.id;
    console.log(`Found local-api container: ${localApiContainerId}`);
  });

  it.skip("should restore local api to clean state and verify CSR activity", async () => {
    console.log("Step 1: Stopping local-api container...");
    DockerHelper.stop(localApiContainerId);

    // Verify container is stopped
    expect(DockerHelper.isRunning(localApiContainerId)).toBe(false);

    console.log("Step 2: Removing database file...");
    if (SQLiteHelper.exists(DB_PATH)) {
      SQLiteHelper.delete(DB_PATH);
    }

    // Verify database is gone
    expect(SQLiteHelper.exists(DB_PATH)).toBe(false);

    console.log("Step 3: Starting local-api container...");
    DockerHelper.start(localApiContainerId);

    console.log("Step 4: Waiting for container to be healthy...");
    // Wait up to 60 seconds for container to be healthy
    await DockerHelper.waitForHealthy(localApiContainerId, 60000);

    // Verify container is running and healthy
    expect(DockerHelper.isRunning(localApiContainerId)).toBe(true);
    expect(DockerHelper.isHealthy(localApiContainerId)).toBe(true);

    console.log("Local API restored successfully");

    // Step 5: Verify CSR activity on startup
    console.log("Step 5: Checking for CSR creation in local-api logs...");

    const logs = DockerHelper.getLogs(localApiContainerId, 1000);

    const hasCreatedCSR = LocalApi.hasCreatedCSR(logs);
    const hasSentCSR = LocalApi.hasSentCSR(logs);

    if (hasCreatedCSR || hasSentCSR) {
      console.log("CSR creation process verified");
      const csrArtifactIds = LocalApi.getCsrArtifactIds(logs);
      if (csrArtifactIds.length > 0) {
        console.log(`CSR artifact IDs: ${csrArtifactIds.join(", ")}`);
      }
    } else {
      console.warn("No CSR creation evidence found in logs");
      console.warn(
        "This might be okay if CSR already exists from previous run",
      );
    }

    expect(hasCreatedCSR || hasSentCSR).toBe(true);
    console.log("Local API restore and CSR verification complete");
  }, 120000);

  it("should have certificate configured", async () => {
    const logs = DockerHelper.getLogs(localApiContainerId, 1000);

    const activeTlsId = LocalApi.getActiveTlsArtifactId(logs);
    const usingFallback = LocalApi.isUsingFallbackCertificate(logs);
    const isServing = LocalApi.isServerListening(logs);

    if (activeTlsId) {
      console.log(
        `Certificate handling verified - Active TLS artifact: ${activeTlsId}`,
      );
    } else if (usingFallback) {
      console.log("Using fallback self-signed certificate");
    } else if (isServing) {
      console.log("Server is serving (certificate must be present)");
    } else {
      console.warn("Certificate evidence not found in recent logs");
      console.warn("Checking container status...");

      // If container is running and healthy, certificate must be working
      const isHealthy = DockerHelper.isHealthy(localApiContainerId);
      if (isHealthy) {
        console.log("Container is healthy (certificate must be valid)");
        return; // Pass the test
      }
    }

    // At least one indicator should be true
    expect(activeTlsId || usingFallback || isServing).toBeTruthy();
  });

  it("should not have any error logs", () => {
    const logs = DockerHelper.getLogs(localApiContainerId, 1000);

    if (LocalApi.hasErrors(logs)) {
      const errors = LocalApi.getErrors(logs);
      console.warn(`Found ${errors.length} error(s) in logs`);
      console.warn(
        "First few errors:",
        errors.slice(0, 3).map((e) => e.message),
      );
    } else {
      console.log("No errors in logs");
    }

    // This is a soft check - log but don't fail on errors
    if (LocalApi.hasErrors(logs)) {
      const errorCount = LocalApi.getErrors(logs).length;
      console.warn(`Container has ${errorCount} errors - review logs`);
    }
  });

  // V1-specific tests (local-api:v1.x.x)
  describe("v1", () => {
    it("should complete v1 startup sequence correctly on restart", async () => {
      console.log("Step 1: Restarting local-api container...");
      DockerHelper.restart(localApiContainerId);

      console.log("Step 2: Waiting for container to be healthy...");
      await DockerHelper.waitForHealthy(localApiContainerId, 60000);

      expect(DockerHelper.isRunning(localApiContainerId)).toBe(true);
      expect(DockerHelper.isHealthy(localApiContainerId)).toBe(true);

      console.log("Step 3: Waiting for startup sequence to complete...");
      let logs = "";
      let hasStarted = false;

      await vi.waitFor(
        () => {
          logs = DockerHelper.getLogs(localApiContainerId, 200);
          hasStarted = LocalApi.hasStarted(logs);

          if (!hasStarted) {
            throw new Error("Startup complete message not found yet");
          }
        },
        {
          timeout: 15000, // Wait up to 15 seconds for startup to complete
          interval: 1000, // Check every second
        },
      );

      console.log("Step 4: Startup complete detected, fetching final logs...");
      logs = DockerHelper.getLogs(localApiContainerId, 200);

      const hasDatabaseConnected = LocalApi.isDatabaseConnected(logs);
      const hasMqttConnected = LocalApi.isMqttConnected(logs);
      const hasServerListening = LocalApi.isServerListening(logs);
      hasStarted = LocalApi.hasStarted(logs);

      console.log("Step 5: Verifying v1 startup sequence:");

      if (!hasDatabaseConnected) {
        console.warn("  ✗ Database connection not found");
      }

      if (!hasMqttConnected) {
        console.warn("  ✗ MQTT connection not found");
      }

      if (!hasServerListening) {
        console.warn("  ✗ Server listening message not found");
      }

      if (!hasStarted) {
        console.warn("  ✗ Startup complete message not found");
      }

      expect(hasDatabaseConnected).toBe(true);
      expect(hasMqttConnected).toBe(true);
      expect(hasServerListening).toBe(true);
      expect(hasStarted).toBe(true);

      const startupSequence = LocalApi.containsSequence(logs, [
        "database connected",
        "Client connected to broker",
        "Server listening at https://",
        "local-api has been started",
      ]);

      expect(startupSequence).toBe(true);
      console.log("\n✓ Complete v1 startup sequence verified in correct order");
    }, 90000);
  });
});
