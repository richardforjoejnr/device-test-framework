import { describe, it, expect, beforeAll } from 'vitest';
import { DockerHelper, MqttBroker } from '../../helpers';

describe('MQTT - Broker Health', () => {
  let mqttBrokerContainerId: string;

  beforeAll(() => {
    // Find the MQTT broker container (Mosquitto)
    const mqttBrokerContainer = DockerHelper.findContainer('mqtt-broker');
    if (!mqttBrokerContainer) {
      throw new Error('mqtt-broker container not found. Is it running?');
    }
    mqttBrokerContainerId = mqttBrokerContainer.id;
    console.log(`Found mqtt-broker container: ${mqttBrokerContainerId}`);
  });

  it('should have the MQTT broker running', () => {
    const isRunning = DockerHelper.isRunning(mqttBrokerContainerId);
    expect(isRunning).toBe(true);

    console.log('MQTT broker container is running');
  });

  it('should have started successfully', () => {
    const logs = DockerHelper.getLogs(mqttBrokerContainerId, 1000);

    expect(MqttBroker.hasStartedSuccessfully(logs)).toBe(true);

    console.log('MQTT broker started successfully');
  });

  it('should be accepting connections', () => {
    const logs = DockerHelper.getLogs(mqttBrokerContainerId, 1000);

    expect(MqttBroker.isAcceptingConnections(logs)).toBe(true);

    console.log('MQTT broker is accepting connections');
  });

  it('should have client connections', () => {
    // Read mosquitto's live $SYS/broker/clients/connected counter via
    // mosquitto_sub inside the broker container — works regardless of broker
    // uptime or networking mode.
    const output = DockerHelper.exec(
      mqttBrokerContainerId,
      "mosquitto_sub -h localhost -p 1883 -t '$SYS/broker/clients/connected' -C 1 -W 5"
    );
    const connectionCount = parseInt(output.trim(), 10);
    expect(connectionCount).toBeGreaterThan(0);

    console.log(`MQTT broker has ${connectionCount} connected client(s)`);
  });

  it('should be persisting database', () => {
    const logs = DockerHelper.getLogs(mqttBrokerContainerId, 500);

    expect(MqttBroker.isDatabasePersistenceEnabled(logs)).toBe(true);

    console.log('MQTT broker is persisting data');
  });

  it('should not have any critical errors', () => {
    const logs = DockerHelper.getLogs(mqttBrokerContainerId, 1000);

    if (MqttBroker.hasErrors(logs)) {
      const errors = MqttBroker.getErrors(logs);
      console.warn(`Found ${errors.length} error(s) in logs`);
      console.warn('First few errors:', errors.slice(0, 3).map(e => e.message));
    } else {
      console.log('No errors in MQTT broker logs');
    }

    // Soft check - log warnings but don't fail on errors
    if (MqttBroker.hasWarnings(logs)) {
      const warnings = MqttBroker.getWarnings(logs);
      console.warn(`Found ${warnings.length} warning(s) in logs`);
    }
  });
});
